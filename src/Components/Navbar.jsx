import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useFeedback } from './Feedback/useFeedback';
import { ativarPushAgencia, navegadorSuportaPush, obterStatusPushAgencia } from '../Services/agenciaPushNotifications';
import { useAgenciaComunicacao } from '../Services/tipoAgencia';
import { apiFetch, encerrarSessaoLocal, mensagemDeErro, tokenAgencia } from '../Services/api';
import { guardarPlano, usePlano } from '../Services/plano';
import { useRadio } from '../Services/radioContext';
import { useWhatsApp } from '../Services/whatsappContext';
import { BotaoIcone, Dialogo, Disponibilidade, Icone, Item, Marca, Vazio } from '../wr/ui';
import { dataApi, hora } from '../wr/formatos';

const ABAS = [
  ['/monitoramento', 'map', 'Monitorar'],
  ['/painel', 'list', 'Operar'],
  ['/motoristas', 'bike', 'Frota'],
  ['/financeiro', 'chart', 'Financeiro'],
];
const LIMITE_RESPOSTA = 300;

// Cabeçalho do painel: navegação, fila de solicitações de rádio, suporte dos motoristas e perfil da agência.
// As três ações ficam acessíveis nas quatro abas, sem tirar o operador da tela em que está.
export default function Navbar({ nomeAgencia }) {
  const comunicacao = useAgenciaComunicacao();
  const navegar = useNavigate();
  const { pathname } = useLocation();
  const { erro: mostrarErro, sucesso, aviso } = useFeedback();
  const { chamar, dispensarRetorno, retornos } = useRadio();
  const { plano } = usePlano();
  const { disponivel: comWhatsApp, naoLidas: novasNoWhatsApp } = useWhatsApp();
  const [aberto, setAberto] = useState(null); // 'fila' | 'suporte' | 'perfil'
  const [chamados, setChamados] = useState([]);
  const [frota, setFrota] = useState([]);
  const [respondendo, setRespondendo] = useState(null);
  const [resposta, setResposta] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [perfil, setPerfil] = useState(null);
  const [push, setPush] = useState('indisponivel');
  const nome = nomeAgencia || localStorage.getItem('nomeAgencia') || 'Agência';

  const buscarChamados = useCallback(async () => {
    if (!tokenAgencia()) return;
    try {
      const r = await apiFetch('/api/Suporte/notificacoes');
      if (r.ok) { const dados = await r.json(); setChamados(Array.isArray(dados) ? dados : []); }
    } catch { /* sem conexão: a próxima consulta atualiza */ }
  }, []);
  // Plano, cidade e situação da assinatura: a troca de plano feita no Controle chega sem novo login.
  const buscarPerfil = useCallback(async () => {
    if (!tokenAgencia()) return;
    try {
      const r = await apiFetch('/api/Agencia/perfil');
      if (!r.ok) return;
      const dados = await r.json();
      setPerfil(dados); guardarPlano(dados.planoAssinatura);
    } catch { /* mantém o plano guardado no login */ }
  }, []);
  const buscarFrota = useCallback(async () => {
    try {
      const r = await apiFetch('/api/Monitoramento/motoristas');
      if (r.ok) { const dados = await r.json(); setFrota(Array.isArray(dados.motoristas) ? dados.motoristas : []); }
    } catch { /* a fila continua com o nome e a hora do pedido */ }
  }, []);

  useEffect(() => {
    buscarChamados(); buscarPerfil();
    const suporte = setInterval(buscarChamados, 15000), conta = setInterval(buscarPerfil, 300000);
    return () => { clearInterval(suporte); clearInterval(conta); };
  }, [buscarChamados, buscarPerfil]);
  useEffect(() => {
    if (!navegadorSuportaPush()) return undefined;
    let ativo = true;
    obterStatusPushAgencia().then((s) => { if (ativo) setPush(s); }).catch(() => { if (ativo) setPush('pendente'); });
    return () => { ativo = false; };
  }, []);
  // Fila aberta: placa e disponibilidade de quem pediu, atualizadas enquanto o operador olha.
  useEffect(() => {
    if (aberto !== 'fila') return undefined;
    buscarFrota();
    const relogio = setInterval(buscarFrota, 15000);
    return () => clearInterval(relogio);
  }, [aberto, buscarFrota]);

  const sair = () => { encerrarSessaoLocal(); navegar('/login'); };
  const ativarPush = async () => {
    try { await ativarPushAgencia(tokenAgencia()); setPush('ativo'); sucesso('Notificações ativadas neste aparelho.'); }
    catch (e) {
      if (e.message?.includes('Permissao')) { setPush('bloqueado'); aviso('O navegador não permitiu as notificações.'); }
      else mostrarErro(e.message || 'Não foi possível ativar as notificações.');
    }
  };
  const responder = async (evento) => {
    evento.preventDefault();
    const texto = resposta.trim();
    if (!texto || texto.length > LIMITE_RESPOSTA || !respondendo) return;
    setEnviando(true);
    try {
      const r = await apiFetch(`/api/Suporte/responder/${respondendo.id}`, { method: 'POST', body: JSON.stringify({ resposta: texto }) });
      if (!r.ok) { mostrarErro(await mensagemDeErro(r, 'Não foi possível responder.')); return; }
      setChamados((lista) => lista.filter((c) => c.id !== respondendo.id));
      setRespondendo(null); setResposta(''); sucesso('Resposta enviada ao motorista.');
    } catch { mostrarErro('Erro de conexão ao responder.'); }
    finally { setEnviando(false); }
  };
  const retornar = (id) => { setAberto(null); chamar('Motorista', id); };
  const dispensar = async (id) => { try { await dispensarRetorno(id); } catch (e) { mostrarErro(e.message); } };
  const daFrota = (id) => frota.find((m) => String(m.id ?? m.motoristaId) === String(id));

  return (
    <>
      <header className="head">
        <div className="wide">
          <button type="button" className="logo cursor-interaction" onClick={() => navegar(comunicacao ? '/motoristas' : '/monitoramento')} aria-label="Início"><Marca papel="Agência" /></button>
          <nav aria-label="Áreas do painel">
            {(comunicacao ? [['/motoristas', 'bike', 'Membros']] : comWhatsApp ? [...ABAS, ['/whatsapp', 'chat', 'WhatsApp']] : ABAS).map(([rota, icone, texto]) => (
              <button key={rota} type="button" className={`cursor-interaction ${pathname.startsWith(rota) ? 'on' : ''}`} aria-current={pathname.startsWith(rota) ? 'page' : undefined} onClick={() => navegar(rota)}>
                <Icone nome={icone} tam={18} />{texto}
                {rota === '/whatsapp' && <b id="waCount" className="tabCount" hidden={!novasNoWhatsApp} aria-label={`${novasNoWhatsApp} mensagens novas`}>{novasNoWhatsApp}</b>}
              </button>
            ))}
          </nav>
          <div className="user">
            <button type="button" className={`radioQueue cursor-interaction ${retornos.length ? 'pending' : ''}`} aria-label={`Solicitações de rádio · ${retornos.length}`} onClick={() => setAberto('fila')}>
              <Icone nome="radio" tam={18} /><span className="queueLabel">Solicitações</span><b id="countRadio">{retornos.length}</b>
            </button>
            <BotaoIcone icone="bell" rotulo={`Suporte dos motoristas · ${chamados.length}`} classe={chamados.length ? 'unread' : ''} onClick={() => { setAberto('suporte'); buscarChamados(); }} />
            <BotaoIcone icone="user" rotulo="Minha agência" onClick={() => setAberto('perfil')} />
          </div>
        </div>
      </header>

      {aberto === 'fila' && (
        <Dialogo titulo="Solicitações de rádio" classe="queue" onFechar={() => setAberto(null)}>
          <div id="requests">
            {retornos.length === 0 ? <Vazio>Nenhum motorista aguardando retorno.</Vazio> : retornos.map((r) => {
              const m = daFrota(r.motoristaId);
              const espera = Math.max(0, Math.floor((Date.now() - Date.parse(r.em)) / 60000));
              return (
                <article className="queueRow" key={r.motoristaId}>
                  <strong>{r.nome} {m && <Disponibilidade online={m.statusMapa !== 'offline'} emCorrida={m.emCorrida} suspenso={m.suspenso} />}</strong>
                  <small>{m?.placaMoto ? `${m.placaMoto} · ` : ''}{hora(r.em)} · {espera ? `${espera} min de espera` : 'Agora'}</small>
                  <div className="actions">
                    <button type="button" className="wrbtn cursor-interaction" onClick={() => dispensar(r.motoristaId)}>Dispensar</button>
                    <button type="button" className="wrbtn black cursor-interaction" onClick={() => retornar(r.motoristaId)}><Icone nome="radio" tam={17} />Retornar</button>
                  </div>
                </article>
              );
            })}
          </div>
        </Dialogo>
      )}

      {aberto === 'suporte' && !respondendo && (
        <Dialogo titulo="Suporte aos motoristas" onFechar={() => setAberto(null)}>
          <div className="inbox">
            {chamados.length === 0 ? <Vazio>Nenhuma solicitação.</Vazio> : chamados.map((c) => (
              <article key={c.id}>
                <h3>{c.motorista || 'Motorista'}</h3>
                <small>{[c.placaMoto, c.telefone, dataApi(c.dataEnvio).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })].filter(Boolean).join(' · ')}</small>
                <p>{[c.tipoProblema, c.descricao].filter(Boolean).join(' — ')}</p>
                <button type="button" className="wrbtn cursor-interaction" onClick={() => { setRespondendo(c); setResposta(''); }}>Responder</button>
              </article>
            ))}
          </div>
          {push !== 'indisponivel' && push !== 'ativo' && <button type="button" className="link cursor-interaction" disabled={push === 'bloqueado'} onClick={ativarPush}>Ativar notificações neste aparelho</button>}
        </Dialogo>
      )}

      {respondendo && (
        <Dialogo titulo="Resposta da agência" onFechar={() => setRespondendo(null)}>
          <p>{[respondendo.tipoProblema, respondendo.descricao].filter(Boolean).join(' — ')}</p>
          <form id="supportForm" onSubmit={responder}>
            <label className="input">Resposta para {respondendo.motorista || 'o motorista'}
              <textarea name="text" rows={5} maxLength={LIMITE_RESPOSTA} required value={resposta} onChange={(e) => setResposta(e.target.value)} />
            </label>
            <small id="counter" aria-live="polite">{resposta.length}/{LIMITE_RESPOSTA}</small>
            <button className="wrbtn black cursor-interaction" type="submit" disabled={enviando}>{enviando ? 'Enviando…' : 'Enviar ao motorista'}</button>
          </form>
        </Dialogo>
      )}

      {aberto === 'perfil' && (
        <Dialogo titulo={nome} onFechar={() => setAberto(null)}>
          <p>{[perfil?.cidadeBase && `${perfil.cidadeBase}, ${perfil.estadoBase}`, comunicacao ? 'Somente comunicação' : `Plano ${plano.rotulo}`].filter(Boolean).join(' • ')}</p>
          <Item icone="bike" onClick={() => { setAberto(null); navegar('/motoristas'); }}>{comunicacao ? 'Membros' : 'Frota'}</Item>
          <Item icone="exit" onClick={sair}>Sair da agência</Item>
        </Dialogo>
      )}
    </>
  );
}
