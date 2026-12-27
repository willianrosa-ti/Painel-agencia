import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Navbar from '../../Components/Navbar';
import { useFeedback } from '../../Components/Feedback/useFeedback';
import { useAgenciaComunicacao } from '../../Services/tipoAgencia';
import { useRadio } from '../../Services/radioContext';
import { apiFetch, mensagemDeErro, tokenAgencia } from '../../Services/api';
import { BotaoIcone, Campo, Dialogo, Disponibilidade, Icone, Item, Segmentos } from '../../wr/ui';
import { moeda } from '../../wr/formatos';

const FILTROS = ['Todos', 'Livres', 'Em corrida', 'Sem sinal'];
const VAZIO = { nome: '', telefone: '', placa: '', diaria: '20,00', senha: '', inicio: '', fim: '' };
const paraNumero = (texto) => { const t = String(texto).trim(); return t ? Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t) : NaN; };

// Frota completa nos três planos: busca, filtros de disponibilidade, cadastro, edição, rádio individual, suspensão e exclusão.
export default function Motoristas() {
  const { sucesso, erro: mostrarErro, aviso, confirmar } = useFeedback();
  // Conta só de comunicação: os "motoristas" são membros (sem diária nem horário de corridas).
  const comunicacao = useAgenciaComunicacao();
  const { chamar } = useRadio();
  const navegar = useNavigate();
  const [frota, setFrota] = useState([]);
  const [situacao, setSituacao] = useState(new Map());
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState('Todos');
  const [editando, setEditando] = useState(null); // null | { id?, ...campos }
  const [gerenciando, setGerenciando] = useState(null);
  const [salvando, setSalvando] = useState(false);

  const buscarFrota = useCallback(async () => {
    if (!tokenAgencia()) { navegar('/login'); return; }
    try {
      const [rFrota, rMapa] = await Promise.all([apiFetch('/api/Motorista/listar'), comunicacao ? null : apiFetch('/api/Monitoramento/motoristas')]);
      if (rFrota.ok) setFrota(await rFrota.json());
      if (rMapa?.ok) { const dados = await rMapa.json(); setSituacao(new Map((dados.motoristas || []).map((m) => [String(m.id ?? m.motoristaId), m]))); }
    } catch { /* sem conexão: a próxima consulta atualiza */ }
  }, [comunicacao, navegar]);
  useEffect(() => {
    buscarFrota();
    const intervalo = setInterval(() => { if (document.visibilityState === 'visible') buscarFrota(); }, 15000);
    return () => clearInterval(intervalo);
  }, [buscarFrota]);

  const linhas = useMemo(() => frota.map((m) => {
    const vivo = situacao.get(String(m.id));
    const online = vivo ? vivo.statusMapa !== 'offline' : Boolean(m.online);
    return { ...m, online: online && !m.suspenso, emCorrida: Boolean(vivo?.emCorrida) };
  }), [frota, situacao]);
  const termo = busca.trim().toLowerCase();
  const visiveis = linhas.filter((m) => `${m.nome} ${m.placaMoto || ''}`.toLowerCase().includes(termo)
    && (filtro === 'Todos' || (filtro === 'Sem sinal' ? !m.online : m.online && (filtro === 'Livres' ? !m.emCorrida : m.emCorrida))));

  const abrirEdicao = (m) => setEditando(m ? { id: m.id, nome: m.nome || '', telefone: m.telefone || '', placa: m.placaMoto || '',
    diaria: Number(m.valorDiaria ?? 20).toFixed(2).replace('.', ','), senha: '', inicio: m.horarioInicio || '', fim: m.horarioFim || '' } : { ...VAZIO });
  const campo = (nome) => (e) => setEditando((atual) => ({ ...atual, [nome]: e.target.value }));

  const salvar = async (evento) => {
    evento.preventDefault();
    const f = editando, novo = !f.id;
    if (novo && !f.senha.trim()) { aviso('Informe uma senha para o app do motorista.'); return; }
    const diaria = comunicacao ? 0 : paraNumero(f.diaria);
    if (!comunicacao && (!Number.isFinite(diaria) || diaria < 0)) { aviso('Informe uma diária válida.'); return; }
    if (Boolean(f.inicio) !== Boolean(f.fim) || (f.inicio && f.inicio === f.fim)) { aviso('Informe início e fim diferentes, ou deixe os dois em branco para horário livre.'); return; }
    setSalvando(true);
    try {
      const resposta = await apiFetch(novo ? '/api/Motorista/cadastrar' : `/api/Motorista/editar/${f.id}`, { method: novo ? 'POST' : 'PUT',
        body: JSON.stringify({ nome: f.nome.trim(), telefone: f.telefone.trim(), placaMoto: f.placa.trim().toUpperCase(), valorDiaria: diaria, senha: f.senha.trim() || null, horarioInicio: f.inicio || null, horarioFim: f.fim || null }) });
      if (!resposta.ok) { mostrarErro(await mensagemDeErro(resposta)); return; }
      sucesso(novo ? 'Motorista cadastrado.' : 'Cadastro atualizado.');
      setEditando(null); setFiltro('Todos'); buscarFrota();
    } catch { mostrarErro('Erro de conexão ao salvar o motorista.'); }
    finally { setSalvando(false); }
  };

  const suspender = async (m) => {
    setGerenciando(null);
    if (m.emCorrida) { aviso('O motorista está em corrida.'); return; }
    const suspendendo = !m.suspenso;
    if (!await confirmar({ titulo: suspendendo ? 'Suspender motorista?' : 'Reativar motorista?', mensagem: suspendendo ? `${m.nome} não entra no app nem recebe chamadas enquanto estiver suspenso.` : `${m.nome} volta a usar o app.`,
      textoConfirmar: 'Confirmar', textoCancelar: 'Voltar', tipo: suspendendo ? 'perigo' : 'padrao' })) return;
    try {
      const resposta = await apiFetch(`/api/Motorista/suspender/${m.id}`, { method: 'POST', body: JSON.stringify(suspendendo) });
      if (!resposta.ok) { mostrarErro(await mensagemDeErro(resposta)); return; }
      sucesso(suspendendo ? 'Motorista suspenso.' : 'Motorista reativado.'); buscarFrota();
    } catch { mostrarErro('Erro de conexão ao alterar o motorista.'); }
  };
  const excluir = async (m) => {
    setGerenciando(null);
    if (m.emCorrida) { aviso('O motorista está em corrida.'); return; }
    if (!await confirmar({ titulo: 'Excluir cadastro?', mensagem: `${m.nome} sai da frota e perde o acesso ao app. O histórico de corridas e o financeiro são preservados.`,
      textoConfirmar: 'Excluir', textoCancelar: 'Voltar', tipo: 'perigo' })) return;
    try {
      const resposta = await apiFetch(`/api/Motorista/excluir/${m.id}`, { method: 'DELETE' });
      if (!resposta.ok) { mostrarErro(await mensagemDeErro(resposta)); return; }
      sucesso('Cadastro excluído.'); buscarFrota();
    } catch { mostrarErro('Erro de conexão ao excluir o motorista.'); }
  };

  const colunas = comunicacao ? ['Membro', 'Apelido ou placa', 'Telefone', 'Situação', 'Ações'] : ['Motorista', 'Placa', 'Telefone', 'Diária', 'Horário', 'Disponibilidade', 'Ações'];
  return (
    <>
      <Navbar />
      <main className="wide general">
        <div className="between title">
          <h1>{comunicacao ? 'Membros' : 'Frota'}</h1>
          <button type="button" className="wrbtn black cursor-interaction" onClick={() => abrirEdicao(null)}><Icone nome="plus" tam={18} />{comunicacao ? 'Novo membro' : 'Novo motorista'}</button>
        </div>
        <div className="between sub">
          <label className="searcher"><Icone nome="search" /><input name="findName" type="search" placeholder="Nome ou placa" aria-label="Buscar por nome ou placa" value={busca} onChange={(e) => setBusca(e.target.value)} /></label>
          {!comunicacao && <Segmentos rotulo="Disponibilidade" valor={filtro} onChange={setFiltro} opcoes={FILTROS.map((f) => [f, f])} />}
        </div>
        <table className="drivers">
          <thead><tr>{colunas.map((c) => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>
            {visiveis.map((m) => (
              <tr key={m.id} className={m.suspenso ? 'suspenso' : ''}>
                <td><b>{m.nome}</b></td>
                <td>{m.placaMoto}</td>
                <td>{m.telefone}</td>
                {!comunicacao && <td>{moeda(m.valorDiaria ?? 0)}</td>}
                {!comunicacao && <td>{m.horarioInicio ? `${m.horarioInicio} – ${m.horarioFim}` : 'Livre'}</td>}
                <td><Disponibilidade online={m.online} emCorrida={m.emCorrida} suspenso={m.suspenso} /></td>
                <td>
                  {comunicacao
                    ? <button type="button" className="link cursor-interaction" onClick={() => window.dispatchEvent(new CustomEvent('abrir-chat-motorista', { detail: { motoristaId: m.id } }))}>Mensagem</button>
                    : <BotaoIcone icone="radio" rotulo={`Rádio com ${m.nome}`} disabled={!m.online} onClick={() => chamar('Motorista', m.id)} />}
                  <BotaoIcone icone="edit" rotulo={`Editar ${m.nome}`} onClick={() => abrirEdicao(m)} />
                  <BotaoIcone icone="tune" rotulo={`Gerenciar ${m.nome}`} onClick={() => setGerenciando(m)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="empty" id="nothing" hidden={visiveis.length > 0}>{frota.length ? 'Nenhum motorista encontrado.' : 'Cadastre o primeiro motorista.'}</p>
      </main>

      {editando && (
        <Dialogo titulo={editando.id ? 'Editar motorista' : comunicacao ? 'Novo membro' : 'Novo motorista'} onFechar={() => setEditando(null)}>
          <form id="edit" onSubmit={salvar}>
            <Campo rotulo="Nome" name="name" required maxLength={45} value={editando.nome} onChange={campo('nome')} />
            <Campo rotulo="Telefone" name="phone" type="tel" inputMode="tel" required maxLength={17} value={editando.telefone} onChange={campo('telefone')} />
            <div className="two">
              <Campo rotulo={comunicacao ? 'Apelido ou placa' : 'Placa da moto'} name="plate" required maxLength={8} value={editando.placa} onChange={(e) => setEditando((a) => ({ ...a, placa: e.target.value.toUpperCase() }))} />
              {!comunicacao && <Campo rotulo="Diária (R$)" name="daily" inputMode="decimal" required value={editando.diaria} onChange={(e) => setEditando((a) => ({ ...a, diaria: e.target.value.replace(/[^\d,.]/g, '') }))} />}
            </div>
            <Campo rotulo={editando.id ? 'Nova senha do app (opcional)' : 'Senha do app'} name="password" type="password" autoComplete="new-password" required={!editando.id} value={editando.senha} onChange={campo('senha')} />
            {!comunicacao && (
              <>
                <div className="two">
                  <Campo rotulo="Início" name="start" type="time" value={editando.inicio} onChange={campo('inicio')} />
                  <Campo rotulo="Fim" name="end" type="time" value={editando.fim} onChange={campo('fim')} />
                </div>
                <small>Deixe os horários em branco para indicar horário livre. O turno pode passar da meia-noite.</small>
              </>
            )}
            <button className="wrbtn black cursor-interaction" type="submit" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar motorista'}</button>
          </form>
        </Dialogo>
      )}
      {gerenciando && (
        <Dialogo titulo={gerenciando.nome} onFechar={() => setGerenciando(null)}>
          <Item icone="lock" onClick={() => suspender(gerenciando)}>{gerenciando.suspenso ? 'Reativar' : 'Suspender'}</Item>
          <Item icone="close" onClick={() => excluir(gerenciando)}>Excluir cadastro</Item>
        </Dialogo>
      )}
    </>
  );
}
