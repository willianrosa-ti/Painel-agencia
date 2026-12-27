import { useCallback, useEffect, useMemo, useState } from 'react';
import { useFeedback } from '../../Components/Feedback/useFeedback';
import { apiFetch, mensagemDeErro, tokenAgencia } from '../../Services/api';
import { Campo, Icone, Segmentos } from '../../wr/ui';
import { dataApi, hora } from '../../wr/formatos';
import { useRadio } from '../../Services/radioContext';

const LIMITE_TEXTO = 1000;
const VALIDADE_MS = 24 * 60 * 60 * 1000;

// Notificação coletiva, para todos ou para os escolhidos, por rádio ou por texto.
// Rádio: a agência segura o botão e fala; os motoristas online escutam na hora e não respondem por ali.
// Texto: aparece sobre a tela do app do motorista e fica nos avisos dele por 24 horas. O painel mostra quantos já
// leram o último aviso e a hora em que ele expira.
export default function NotificarMotoristas({ frota }) {
  const { sucesso, erro: mostrarErro, aviso } = useFeedback();
  const radio = useRadio();
  const [modo, setModo] = useState('radio');
  const [texto, setTexto] = useState('');
  const [todos, setTodos] = useState(true);
  const [selecionados, setSelecionados] = useState(() => new Set());
  const [busca, setBusca] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [enviados, setEnviados] = useState([]);

  const motoristas = useMemo(() => [...frota].filter((m) => !m.suspenso).sort((a, b) => String(a.nome).localeCompare(String(b.nome))), [frota]);
  // O rádio só alcança quem está online agora; o texto vai para a frota toda.
  const noRadio = modo === 'radio';
  const alcance = noRadio ? motoristas.filter((m) => m.online) : motoristas;
  const visiveis = alcance.filter((m) => `${m.nome} ${m.placaMoto || ''}`.toLowerCase().includes(busca.trim().toLowerCase()));
  // Quem saiu da frota (ou, no rádio, ficou offline) deixa de estar escolhido.
  const escolhidos = [...selecionados].filter((id) => alcance.some((m) => m.id === id));
  const destinatarios = todos ? alcance.length : escolhidos.length;

  const carregarEnviados = useCallback(async () => {
    if (!tokenAgencia()) return;
    try {
      const resposta = await apiFetch('/api/Avisos/enviados');
      if (resposta.ok) setEnviados(await resposta.json());
    } catch { /* sem conexão: a próxima consulta atualiza */ }
  }, []);
  useEffect(() => {
    carregarEnviados();
    const intervalo = setInterval(() => { if (document.visibilityState === 'visible') carregarEnviados(); }, 30000);
    return () => clearInterval(intervalo);
  }, [carregarEnviados]);

  const alternar = (id) => setSelecionados((atual) => { const novo = new Set(atual); if (novo.has(id)) novo.delete(id); else novo.add(id); return novo; });

  function falar(evento) {
    evento.preventDefault();
    if (destinatarios === 0) { aviso(todos ? 'Nenhum motorista online agora.' : 'Selecione motoristas online.'); return; }
    radio.falarComTodos(todos ? null : escolhidos, `${destinatarios} motorista${destinatarios === 1 ? '' : 's'} online`);
  }

  async function enviar(evento) {
    evento.preventDefault();
    const conteudo = texto.trim();
    if (!conteudo) { aviso('Escreva um aviso.'); return; }
    if (destinatarios === 0) { aviso(todos ? 'Cadastre motoristas na Frota para enviar avisos.' : 'Escolha pelo menos um motorista.'); return; }
    setEnviando(true);
    try {
      const resposta = await apiFetch('/api/Avisos', { method: 'POST', body: JSON.stringify({ texto: conteudo, todos, motoristaIds: todos ? null : escolhidos }) });
      if (!resposta.ok) { mostrarErro(await mensagemDeErro(resposta, 'Não foi possível enviar o aviso.')); return; }
      const dados = await resposta.json().catch(() => ({}));
      const total = dados.enviados ?? destinatarios;
      sucesso(total === 1 ? 'Aviso enviado para 1 motorista.' : `Aviso enviado para ${total} motoristas.`);
      setTexto(''); setSelecionados(new Set()); carregarEnviados();
    } catch { mostrarErro('Erro de conexão ao enviar o aviso.'); }
    finally { setEnviando(false); }
  }

  const ultimo = enviados.find((lote) => Date.now() - dataApi(lote.criadoEm).getTime() < VALIDADE_MS);
  return (
    <aside className="avisos">
      <h2>Notificar motoristas</h2>
      <form id="avisar" onSubmit={noRadio ? falar : enviar}>
        <Segmentos rotulo="Como notificar" valor={modo} onChange={setModo}
          opcoes={[['radio', <><Icone nome="radio" tam={17} />Rádio</>], ['texto', <><Icone nome="edit" tam={17} />Texto</>]]} />
        {noRadio ? <p>Transmissão para os motoristas online.</p> : (
          <>
            <label className="input">Aviso
              <textarea name="memo" required maxLength={LIMITE_TEXTO} rows={4} placeholder="Escreva para a equipe…" value={texto} onChange={(e) => setTexto(e.target.value)} />
            </label>
            <small id="len" aria-live="polite">{texto.length}/{LIMITE_TEXTO} • Expira em 24 h</small>
          </>
        )}
        <Segmentos rotulo={noRadio ? 'Quem escuta' : 'Quem recebe o aviso'} valor={todos ? 'todos' : 'escolher'} onChange={(v) => setTodos(v === 'todos')} opcoes={[['todos', `Todos (${alcance.length})`], ['escolher', 'Escolher']]} />
        {!todos && (
          <div className="choices">
            <Campo rotulo="Buscar motorista ou placa" name="findName" type="search" value={busca} onChange={(e) => setBusca(e.target.value)} />
            <div className="between">
              <button type="button" className="link cursor-interaction" onClick={() => setSelecionados(new Set([...selecionados, ...visiveis.map((m) => m.id)]))}>Marcar visíveis</button>
              <button type="button" className="link cursor-interaction" onClick={() => setSelecionados(new Set())}>Limpar</button>
            </div>
            <div className="names">
              {visiveis.map((m) => (
                <label key={m.id}><input type="checkbox" name="dest" checked={selecionados.has(m.id)} onChange={() => alternar(m.id)} />{m.nome} <small>{[m.placaMoto, noRadio ? null : m.online ? 'online' : 'offline'].filter(Boolean).join(' · ')}</small></label>
              ))}
              {visiveis.length === 0 && <small>{noRadio && alcance.length === 0 ? 'Nenhum motorista online agora.' : 'Nenhum motorista encontrado.'}</small>}
            </div>
          </div>
        )}
        {!noRadio && <small>{destinatarios === 1 ? '1 motorista vai receber.' : `${destinatarios} motoristas vão receber.`}</small>}
        {noRadio
          ? <button type="submit" className="wrbtn black cursor-interaction"><Icone nome="radio" tam={20} />{todos ? 'Falar com todos' : 'Falar com selecionados'}</button>
          : <button type="submit" className="wrbtn black cursor-interaction" disabled={enviando || destinatarios === 0}><Icone nome="send" tam={18} />{enviando ? 'Enviando…' : 'Enviar aviso'}</button>}
      </form>
      {ultimo && (
        <>
          <h3>Último aviso</h3>
          <p className="bubble">{ultimo.texto}</p>
          <small>Lido por {ultimo.vistos} de {ultimo.total} • Expira às {hora(dataApi(ultimo.criadoEm).getTime() + VALIDADE_MS)}</small>
        </>
      )}
    </aside>
  );
}
