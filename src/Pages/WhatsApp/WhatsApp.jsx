import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Navbar from '../../Components/Navbar';
import { useFeedback } from '../../Components/Feedback/useFeedback';
import { apiFetch, mensagemDeErro } from '../../Services/api';
import { useWhatsApp } from '../../Services/whatsappContext';
import {
  ajudaDaMensagem, avisoDoPreparo, comSeparadores, formatado, iniciais, linhaDoMotorista, ondaDoAudio, previaDaLista, quilometros, telefoneLegivel, tempoDoAudio, valorDigitado,
} from '../../Services/whatsapp';
import { BotaoIcone, Campo, Dialogo, Disponibilidade, Icone, Segmentos, Vazio } from '../../wr/ui';
import { dataApi, hora, moeda } from '../../wr/formatos';

const LIMITE_TEXTO = 1000;
// Um áudio por vez: começar outro pausa o que estava tocando.
const tocador = { atual: null };

// Os dois "vistos" azuis das mensagens enviadas, como no WhatsApp.
const Visto = () => (
  <svg className="waTick" aria-hidden="true" width="17" height="11" viewBox="0 0 17 11" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="m1 6 3.2 3.4L11 1.6M6.6 9.4 13.4 1.6M8.3 7.9l1.3 1.5" />
  </svg>
);

// Áudio do cliente (fica 24 horas guardado): botão de ouvir, onda que enche e o tempo que falta.
function AudioDaMensagem({ m }) {
  const audio = useRef(null);
  const [src, setSrc] = useState('');
  const [falhou, setFalhou] = useState(false);
  const [tocando, setTocando] = useState(false);
  const [progresso, setProgresso] = useState(0);
  const [total, setTotal] = useState(NaN);
  const onda = useMemo(() => ondaDoAudio(m.id), [m.id]);

  useEffect(() => {
    let vivo = true, endereco = '';
    (async () => {
      try {
        const r = await apiFetch(`/api/WhatsAppPainel/audios/${m.audio}`);
        if (!r.ok) throw new Error('sem áudio');
        endereco = URL.createObjectURL(await r.blob());
        if (vivo) setSrc(endereco); else URL.revokeObjectURL(endereco);
      } catch { if (vivo) setFalhou(true); }
    })();
    return () => { vivo = false; if (endereco) URL.revokeObjectURL(endereco); };
  }, [m.audio]);

  const alternar = () => {
    const a = audio.current;
    if (!a) return;
    if (!a.paused) { a.pause(); return; }
    if (tocador.atual && tocador.atual !== a) tocador.atual.pause();
    tocador.atual = a;
    a.play().catch(() => setFalhou(true));
  };
  const duracao = (a) => (Number.isFinite(a.duration) && a.duration > 0 ? a.duration : NaN);

  if (falhou) return <div className="waAudio semSom"><Icone nome="sound" tam={20} /><span>Não foi possível tocar este áudio neste aparelho</span></div>;
  return (
    <div className="waAudio">
      <audio ref={audio} src={src || undefined} preload="metadata"
        onLoadedMetadata={(e) => setTotal(duracao(e.currentTarget))} onDurationChange={(e) => setTotal(duracao(e.currentTarget))}
        onTimeUpdate={(e) => { const d = duracao(e.currentTarget); if (d) setProgresso(e.currentTarget.currentTime / d); }}
        onPlay={() => setTocando(true)} onPause={() => setTocando(false)} onEnded={() => { setTocando(false); setProgresso(0); }}
        onError={() => { if (src) setFalhou(true); }} />
      <button type="button" className="cursor-interaction waPlayBtn" aria-label={`${tocando ? 'Pausar' : 'Ouvir'} o áudio`} disabled={!src} onClick={alternar}>
        <Icone nome={tocando ? 'pause' : 'play'} tam={22} />
      </button>
      <div className="waWave">{onda.map((altura, n) => <i key={n} className={n / onda.length < progresso ? 'played' : ''} style={{ height: altura }} />)}</div>
      <span className="waLen">{tempoDoAudio(Number.isFinite(total) ? total * (1 - progresso) : NaN)}</span>
    </div>
  );
}

function CorpoDaMensagem({ m }) {
  if (m.tipo === 'audio') {
    return (
      <>
        {m.audio ? <AudioDaMensagem m={m} />
          : <div className="waAudio gone"><Icone nome="sound" tam={20} /><span>{m.audioApagado ? 'Áudio apagado depois de 24 horas' : 'O som deste áudio não chegou ao painel'}</span></div>}
        {m.texto && <p className="waTranscript"><b>Transcrição</b> {m.texto}</p>}
      </>
    );
  }
  if (m.tipo === 'localizacao') {
    return (
      <a className="waLoc" href={`https://www.google.com/maps?q=${m.latitude},${m.longitude}`} target="_blank" rel="noreferrer" aria-label="Abrir a localização no mapa">
        <div className="waMap" aria-hidden="true"><i /><i /><i /><Icone nome="pin" tam={30} /></div>
        <div className="waPlace"><b>Localização</b><small>{m.lugar || 'Ponto enviado pelo cliente'}</small></div>
      </a>
    );
  }
  return <p>{formatado(m.texto).map((p, n) => (p.negrito ? <b key={n}>{p.texto}</b> : p.italico ? <i key={n}>{p.texto}</i> : p.texto))}</p>;
}

// Diálogo de despacho aberto a partir das mensagens: confere os dados, escolhe o valor e envia.
function Despacho({ conversa, despacho, onMudar, onFechar, onConfirmar }) {
  const { modo, preparo, form, valorEscolhido, valorOutro, motoristaId, enviando } = despacho;
  const motoristas = preparo.motoristas || [];
  const valor = valorEscolhido === 'outro' ? valorDigitado(valorOutro) : valorEscolhido;
  // Com o embarque alterado à mão, quem está mais perto só é sabido na hora de enviar.
  const embarqueMexido = form.embarque.trim() !== (preparo.embarque || '').trim();
  const maisProxima = embarqueMexido ? null : motoristas.find((m) => m.id === preparo.maisProxima);
  const escolhido = motoristas.find((m) => m.id === motoristaId) || motoristas[0];
  const alvo = modo === 'perto' ? maisProxima : escolhido;
  const linha = (m, escolher) => (
    <button key={m.id} type="button" className={`cursor-interaction waDriver${m.id === alvo?.id ? ' on' : ''}`} disabled={!escolher} onClick={() => onMudar({ motoristaId: m.id })}>
      <span><b>{m.nome}</b><Disponibilidade online emCorrida={m.emCorrida} /></span>
      <small>{linhaDoMotorista(m)}</small>
    </button>
  );
  const depois = maisProxima ? motoristas.filter((m) => m.id !== maisProxima.id && m.km != null).slice(0, 2) : [];
  return (
    <Dialogo titulo={modo === 'perto' ? 'Enviar para o motorista mais próximo' : 'Direcionar para um motorista'} classe="waDlg" onFechar={onFechar}>
      <form id="waRide" onSubmit={onConfirmar}>
        <p className="waFrom"><Icone nome="ia" tam={16} /> {avisoDoPreparo(preparo.falta, conversa.nome)}</p>
        <div className="two">
          <Campo rotulo="Passageiro" name="p" required maxLength={50} value={form.passageiro} onChange={(e) => onMudar({ form: { ...form, passageiro: e.target.value } })} />
          <Campo rotulo="Telefone" name="t" type="tel" inputMode="tel" required maxLength={20} value={form.telefone} onChange={(e) => onMudar({ form: { ...form, telefone: e.target.value } })} />
        </div>
        <div className="addr">
          <Campo rotulo="Embarque" name="b" required maxLength={250} value={form.embarque} onChange={(e) => onMudar({ form: { ...form, embarque: e.target.value } })} />
          <Campo rotulo="Destino" name="d" required maxLength={250} value={form.destino} onChange={(e) => onMudar({ form: { ...form, destino: e.target.value } })} />
        </div>
        {preparo.localizacao && <small className="waPinNote"><Icone nome="location" tam={14} /> O cliente mandou a localização: o motorista navega até o ponto exato.</small>}
        <div className="price">
          <span>Valor da corrida</span>
          <Segmentos rotulo="Valor da corrida" valor={valorEscolhido} onChange={(v) => onMudar({ valorEscolhido: v })} opcoes={[[7, moeda(7)], [12, moeda(12)], ['outro', 'Outro']]} />
          {valorEscolhido === 'outro' && (
            <Campo rotulo="Valor em reais" name="v" inputMode="decimal" required maxLength={8} placeholder="0,00" autoFocus value={valorOutro}
              onChange={(e) => onMudar({ valorOutro: e.target.value.replace(/[^\d,.]/g, '') })} />
          )}
        </div>
        <div className="waDrivers">
          <h3>{modo === 'perto' ? 'Moto mais próxima do embarque' : 'Escolha o motorista'}</h3>
          {modo === 'perto' ? (
            <>
              {maisProxima ? linha(maisProxima, false) : <small className="waNext">{embarqueMexido ? 'Embarque alterado: a moto mais próxima é escolhida na hora de enviar.' : 'A moto mais próxima é escolhida quando o embarque é achado no mapa. Se preferir, direcione para um motorista.'}</small>}
              {depois.length > 0 && <small className="waNext">Depois dele: {depois.map((m) => `${m.nome} (${quilometros(m.km)})`).join(' e ')}.</small>}
            </>
          ) : <div className="waDriverList">{motoristas.map((m) => linha(m, true))}</div>}
        </div>
        <button className="wrbtn cursor-interaction black submit" type="submit" disabled={enviando}>
          <Icone nome="send" tam={18} />
          <span>{enviando ? 'Despachando…' : `Despachar para ${alvo ? alvo.nome : 'a moto mais próxima'}`}</span>
          <strong>{valor ? moeda(valor) : '—'}</strong>
        </button>
      </form>
    </Dialogo>
  );
}

// Aba WhatsApp: as mensagens que chegam no WhatsApp da agência, no layout do WhatsApp.
// Avançado: a ajuda fica só no endereço; quem responde e despacha é a pessoa do painel.
// Pro: a IA atende sozinha; a pessoa só entra se quiser assumir a conversa.
export default function WhatsApp() {
  const navegar = useNavigate();
  const [parametros, setParametros] = useSearchParams();
  const { erro: mostrarErro } = useFeedback();
  const { disponivel, plano, conversas, naoLidas, novidade, recarregar, acompanhar, aplicar } = useWhatsApp();
  const pro = plano === 'pro';
  const abertaId = Number(parametros.get('c')) || null;

  const [conversa, setConversa] = useState(null);
  const [mensagens, setMensagens] = useState([]);
  const [filtro, setFiltro] = useState('');
  const [rascunhos, setRascunhos] = useState({});
  const [selecionando, setSelecionando] = useState(false);
  const [selecionadas, setSelecionadas] = useState(() => new Set());
  const [enviando, setEnviando] = useState(false);
  const [preparando, setPreparando] = useState(false);
  const [despacho, setDespacho] = useState(null);
  const [resultado, setResultado] = useState(null);
  const fio = useRef(null), campo = useRef(null), ultimaVista = useRef(0);

  const resumo = conversas.find((c) => c.id === abertaId) || null;
  // Conversa da tela: o que a API devolveu por último, ou o resumo da lista enquanto as mensagens chegam.
  const atual = conversa?.id === abertaId ? conversa : resumo;
  const automatico = pro && atual ? !atual.assumida : false;

  const abrir = useCallback((id) => {
    setSelecionando(false); setSelecionadas(new Set());
    setParametros(id ? { c: String(id) } : {}, { replace: !id });
  }, [setParametros]);

  const carregar = useCallback(async (id) => {
    try {
      const r = await apiFetch(`/api/WhatsAppPainel/conversas/${id}/mensagens`);
      if (r.status === 404) { setParametros({}, { replace: true }); return; }
      if (!r.ok) return;
      const dados = await r.json();
      setConversa(dados.conversa);
      setMensagens(Array.isArray(dados.mensagens) ? dados.mensagens : []);
      // Quem está com a conversa na tela já leu o que chegou.
      if (dados.conversa?.naoLidas > 0 && !document.hidden) {
        aplicar({ ...dados.conversa, naoLidas: 0 });
        apiFetch(`/api/WhatsAppPainel/conversas/${id}/lidas`, { method: 'POST' }).catch(() => {});
      }
    } catch { /* sem conexão: a próxima atualização traz */ }
  }, [aplicar, setParametros]);

  // Abre a conversa escolhida e acompanha o que chega nela (ao vivo, e de tempos em tempos por garantia).
  useEffect(() => {
    if (!disponivel || !abertaId) return undefined;
    carregar(abertaId);
    const relogio = setInterval(() => carregar(abertaId), 15000);
    return () => clearInterval(relogio);
  }, [disponivel, abertaId, novidade, carregar]);

  // O aviso de mensagem nova não aparece para a conversa que está sendo lida.
  useEffect(() => {
    acompanhar({ naAba: true, conversaAberta: abertaId });
    return () => acompanhar({ naAba: false, conversaAberta: null });
  }, [abertaId, acompanhar]);

  // Mensagem nova ou conversa aberta: a conversa desce até o fim.
  const ultimaId = atual && conversa?.id === abertaId ? (mensagens.at(-1)?.id ?? 0) : 0;
  useEffect(() => {
    if (!ultimaId || ultimaVista.current === ultimaId) return;
    ultimaVista.current = ultimaId;
    if (fio.current) fio.current.scrollTop = fio.current.scrollHeight;
  }, [ultimaId]);

  const listaFiltrada = useMemo(() => {
    const termo = filtro.trim().toLowerCase();
    return termo ? conversas.filter((c) => `${c.nome} ${c.telefone}`.toLowerCase().includes(termo)) : conversas;
  }, [conversas, filtro]);

  const alternarSelecao = () => { setSelecionando((v) => !v); setSelecionadas(new Set()); };
  const marcar = (id) => setSelecionadas((conjunto) => { const novo = new Set(conjunto); if (novo.has(id)) novo.delete(id); else novo.add(id); return novo; });

  const assumir = async (assumida) => {
    try {
      const r = await apiFetch(`/api/WhatsAppPainel/conversas/${abertaId}/assumir`, { method: 'POST', body: JSON.stringify({ assumida }) });
      if (!r.ok) { mostrarErro(await mensagemDeErro(r, 'Não foi possível mudar quem atende esta conversa.')); return; }
      await carregar(abertaId); recarregar();
    } catch { mostrarErro('Erro de conexão. Tente de novo.'); }
  };

  const responder = async (evento) => {
    evento.preventDefault();
    const texto = (rascunhos[abertaId] || '').trim();
    if (!texto || enviando) return;
    setEnviando(true);
    try {
      const r = await apiFetch(`/api/WhatsAppPainel/conversas/${abertaId}/responder`, { method: 'POST', body: JSON.stringify({ texto }) });
      if (!r.ok) { mostrarErro(await mensagemDeErro(r, 'A mensagem não foi enviada. Tente de novo.')); return; }
      setRascunhos((todos) => ({ ...todos, [abertaId]: '' }));
      await carregar(abertaId); recarregar();
    } catch { mostrarErro('Erro de conexão. A mensagem não foi enviada.'); }
    finally { setEnviando(false); campo.current?.focus(); }
  };

  // Lê o endereço das mensagens (as escolhidas ou as do pedido em aberto), confere no mapa e abre o diálogo.
  const prepararDespacho = async (modo, ids) => {
    if (preparando) return;
    setPreparando(true);
    try {
      const r = await apiFetch(`/api/WhatsAppPainel/conversas/${abertaId}/preparar`, { method: 'POST', body: JSON.stringify({ mensagens: ids || null }) });
      if (!r.ok) { mostrarErro(await mensagemDeErro(r, 'Não foi possível preparar a corrida.')); return; }
      const preparo = await r.json();
      const motoristas = preparo.motoristas || [];
      if (motoristas.length === 0) { mostrarErro('Nenhuma moto online agora.'); return; }
      setDespacho({
        modo, preparo, enviando: false, valorEscolhido: 12, valorOutro: '', motoristaId: preparo.maisProxima ?? motoristas[0].id,
        pedidoId: crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        form: { passageiro: preparo.passageiro || '', telefone: telefoneLegivel(preparo.telefone, true), embarque: preparo.embarque || '', destino: preparo.destino || '' },
      });
    } catch { mostrarErro('Erro de conexão ao preparar a corrida.'); }
    finally { setPreparando(false); }
  };
  const despacharSelecionadas = (modo) => {
    if (selecionadas.size === 0) { mostrarErro('Selecione as mensagens que têm o endereço.'); return; }
    prepararDespacho(modo, [...selecionadas]);
  };

  const confirmarDespacho = async (evento) => {
    evento.preventDefault();
    const d = despacho;
    if (!d || d.enviando) return;
    const { form, preparo } = d;
    const valor = d.valorEscolhido === 'outro' ? valorDigitado(d.valorOutro) : d.valorEscolhido;
    if (!form.passageiro.trim() || !form.telefone.trim() || !form.embarque.trim() || !form.destino.trim()) { mostrarErro('Confira os dados do passageiro e o trajeto.'); return; }
    if (!valor) { mostrarErro('Confira o valor da corrida.'); return; }
    const motoristas = preparo.motoristas || [];
    const escolhido = motoristas.find((m) => m.id === d.motoristaId) || motoristas[0];
    setDespacho({ ...d, enviando: true });
    try {
      const r = await apiFetch(`/api/WhatsAppPainel/conversas/${abertaId}/despachar`, {
        method: 'POST',
        body: JSON.stringify({
          mensagens: preparo.mensagens || null, passageiro: form.passageiro.trim(), telefone: form.telefone.trim(), embarque: form.embarque.trim(), destino: form.destino.trim(),
          // "Mais próximo": quem escolhe a moto é o servidor, com o embarque que vai na corrida.
          valor, motoristaId: d.modo === 'perto' ? null : escolhido?.id ?? null, pedidoId: d.pedidoId,
        }),
      });
      if (!r.ok) { mostrarErro(await mensagemDeErro(r, 'A corrida não foi enviada. Tente de novo.')); setDespacho({ ...d, enviando: false }); return; }
      const feito = await r.json();
      const quem = motoristas.find((m) => m.id === feito.motorista?.id);
      setDespacho(null); setSelecionando(false); setSelecionadas(new Set());
      setResultado({ ...feito, valor, embarque: form.embarque.trim(), destino: form.destino.trim(), km: form.embarque.trim() === (preparo.embarque || '').trim() ? quem?.km ?? null : null });
      await carregar(abertaId); recarregar();
    } catch { mostrarErro('Erro de conexão. Confira na conversa se a corrida foi enviada antes de tentar de novo.'); setDespacho({ ...d, enviando: false }); }
  };

  if (!disponivel) {
    return (
      <>
        <Navbar />
        <main className="wide wapp">
          <div className="between title"><div><h1>WhatsApp</h1></div></div>
          <Vazio>O WhatsApp não está ligado para esta agência.</Vazio>
        </main>
      </>
    );
  }

  const carregada = atual && conversa?.id === abertaId;
  return (
    <>
      <Navbar />
      <main className={`wide wapp${atual ? ' inChat' : ''}`}>
        <div className="between title">
          <div>
            <h1>WhatsApp</h1>
            <div className="town"><Icone nome="chat" tam={15} /> {pro ? 'Atendimento automático pela IA' : 'A IA ajuda com os endereços'} <i /> <b className="aoVivo">{naoLidas ? `${naoLidas} ${naoLidas === 1 ? 'mensagem nova' : 'mensagens novas'}` : 'Tudo lido'}</b></div>
          </div>
        </div>

        <section className="waShell" aria-label="Conversas do WhatsApp da agência">
          <aside className="waList">
            <label className="waSearch"><Icone nome="search" tam={17} /><input type="search" id="waFind" placeholder="Buscar conversa" aria-label="Buscar conversa" autoComplete="off" value={filtro} onChange={(e) => setFiltro(e.target.value)} /></label>
            <div className="waItems">
              {conversas.length === 0 && <Vazio>Nenhuma conversa ainda. As mensagens dos clientes aparecem aqui assim que chegam.</Vazio>}
              {conversas.length > 0 && listaFiltrada.length === 0 && <Vazio>Nenhuma conversa com esse nome ou telefone.</Vazio>}
              {listaFiltrada.map((c) => {
                const ultima = previaDaLista(c.ultima);
                return (
                  <button key={c.id} type="button" className={`cursor-interaction waItem${c.id === abertaId ? ' on' : ''}`} aria-current={c.id === abertaId ? 'true' : undefined} onClick={() => abrir(c.id)}>
                    <span className="waAvatar" aria-hidden="true">{iniciais(c.nome)}</span>
                    <span className="waWho"><b>{c.nome}</b><small>{ultima.icone && <Icone nome={ultima.icone} tam={14} />}{ultima.quem}{ultima.texto}</small></span>
                    <span className="waMeta">
                      <time>{c.atualizadaEm ? hora(dataApi(c.atualizadaEm)) : ''}</time>
                      {c.naoLidas ? <i className="waBadge" aria-label={`${c.naoLidas} não lidas`}>{c.naoLidas}</i> : pro && !c.assumida ? <i className="waBot">IA</i> : null}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>

          {atual ? (
            <section className="waChat" aria-label={`Conversa com ${atual.nome}`}>
              <header className="waBar">
                <BotaoIcone icone="back" rotulo="Voltar para as conversas" classe="waBackBtn" onClick={() => abrir(null)} />
                <span className="waAvatar" aria-hidden="true">{iniciais(atual.nome)}</span>
                <div className="waName"><b>{atual.nome}</b><small>{telefoneLegivel(atual.telefone)}</small></div>
                {!automatico && (
                  <button type="button" className={`cursor-interaction waBtn${selecionando ? ' solid' : ''}`} aria-label={selecionando ? 'Cancelar seleção' : 'Selecionar mensagens'} onClick={alternarSelecao}>
                    <Icone nome="check" tam={16} />
                    <span className="waWide">{selecionando ? 'Cancelar seleção' : 'Selecionar mensagens'}</span><span className="waNarrow">{selecionando ? 'Cancelar' : 'Selecionar'}</span>
                  </button>
                )}
              </header>

              {!pro ? <div className="waMode"><Icone nome="ia" tam={17} /><span>A IA lê as mensagens e separa embarque e destino. Quem responde ao cliente é você.</span></div>
                : atual.assumida
                  ? <div className="waMode human"><Icone nome="user" tam={16} /><span>Você assumiu esta conversa. A IA não responde aqui.</span><button type="button" className="cursor-interaction waBtn" onClick={() => assumir(false)}>Devolver para a IA</button></div>
                  : <div className="waMode auto"><Icone nome="ia" tam={17} /><span>A IA está atendendo: responde, informa o valor e chama a moto.</span><button type="button" className="cursor-interaction waBtn solid" onClick={() => assumir(true)}>Assumir conversa</button></div>}

              <div className="waThread" id="waThread" ref={fio}>
                {carregada && comSeparadores(mensagens, dataApi).map(({ m, em, separador: rotulo }) => {
                  const separador = rotulo ? <div className="waDay" key={`dia-${m.id}`}><span>{rotulo}</span></div> : null;
                  if (m.tipo === 'nota') return [separador, <div className="waNote" key={m.id}><span>{m.texto}</span></div>];
                  const minha = m.autor !== 'cliente';
                  const escolher = selecionando && !minha;
                  const marcada = selecionadas.has(m.id);
                  const ajuda = selecionando ? null : ajudaDaMensagem(m, mensagens, automatico);
                  return [separador, (
                    <div key={m.id} className={`waRow ${minha ? 'out' : 'in'}${m.autor === 'ia' ? ' bot' : ''}${marcada ? ' picked' : ''}`}>
                      {escolher && (
                        <button type="button" className="cursor-interaction waCheck" role="checkbox" aria-checked={marcada} aria-label="Selecionar a mensagem" onClick={() => marcar(m.id)}>
                          {marcada && <Icone nome="check" tam={15} />}
                        </button>
                      )}
                      <div className="waStack">
                        <div className={`waBubble${escolher ? ' pick' : ''}`} onClick={escolher ? () => marcar(m.id) : undefined}>
                          <CorpoDaMensagem m={m} />
                          <span className="waTime">{m.autor === 'ia' ? 'IA • ' : ''}{hora(em)}{minha && <Visto />}</span>
                        </div>
                        {ajuda?.tipo === 'feita' && <div className="waAssist done"><Icone nome="check" tam={15} /> {ajuda.texto}</div>}
                        {ajuda?.tipo === 'ia' && <div className="waAssist auto"><Icone nome="ia" tam={15} /> {ajuda.texto}</div>}
                        {ajuda?.tipo === 'despacho' && (
                          <div className="waAssist">
                            <small><Icone nome="ia" tam={15} /> {ajuda.texto}</small>
                            <div className="waGo">
                              <button type="button" className="cursor-interaction waBtn solid" disabled={preparando} onClick={() => prepararDespacho('perto', null)}><Icone nome="location" tam={16} />Enviar para o motorista mais próximo</button>
                              <button type="button" className="cursor-interaction waBtn" disabled={preparando} onClick={() => prepararDespacho('escolher', null)}><Icone nome="user" tam={16} />Direcionar para um motorista</button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )];
                })}
              </div>

              <footer className="waFoot">
                {selecionando ? (
                  <div className="waPickBar">
                    <b>{selecionadas.size ? `${selecionadas.size} ${selecionadas.size === 1 ? 'mensagem selecionada' : 'mensagens selecionadas'}` : 'Toque nas mensagens que têm o endereço'}</b>
                    <div className="waGo">
                      <button type="button" className={`cursor-interaction waBtn solid${selecionadas.size ? '' : ' off'}`} disabled={preparando} onClick={() => despacharSelecionadas('perto')}><Icone nome="location" tam={16} />Enviar para o motorista mais próximo</button>
                      <button type="button" className={`cursor-interaction waBtn${selecionadas.size ? '' : ' off'}`} disabled={preparando} onClick={() => despacharSelecionadas('escolher')}><Icone nome="user" tam={16} />Direcionar para um motorista</button>
                      <button type="button" className="cursor-interaction waBtn plain" onClick={alternarSelecao}>Cancelar</button>
                    </div>
                  </div>
                ) : (
                  <form id="waSend" className="waCompose" onSubmit={responder}>
                    <label className="waField">
                      <span className="waHide">Mensagem para {atual.nome}</span>
                      <input ref={campo} name="waText" placeholder="Mensagem" maxLength={LIMITE_TEXTO} autoComplete="off" value={rascunhos[abertaId] || ''} onChange={(e) => setRascunhos((todos) => ({ ...todos, [abertaId]: e.target.value }))} />
                    </label>
                    <button type="submit" className="waSendBtn cursor-interaction" aria-label="Enviar mensagem" disabled={enviando}><Icone nome="send" tam={20} /></button>
                  </form>
                )}
              </footer>
            </section>
          ) : (
            <section className="waChat waEmpty">
              <div><Icone nome="chat" tam={54} /><h2>WhatsApp da agência</h2><p>Escolha uma conversa. Quando o cliente mandar o endereço, os botões de despacho aparecem embaixo da mensagem.</p></div>
            </section>
          )}
        </section>
      </main>

      {despacho && atual && (
        <Despacho conversa={atual} despacho={despacho} onMudar={(mudanca) => setDespacho((d) => (d ? { ...d, ...mudanca } : d))} onFechar={() => setDespacho(null)} onConfirmar={confirmarDespacho} />
      )}
      {resultado && (
        <Dialogo titulo={resultado.naFila ? 'Corrida na fila' : 'Corrida enviada'} onFechar={() => setResultado(null)}>
          <p>{[resultado.motorista?.nome || 'Motorista', moeda(resultado.valor), resultado.km != null ? `${quilometros(resultado.km)} do embarque` : null].filter(Boolean).join(' • ')}</p>
          <div className="shortway"><span>{resultado.embarque}</span><span>{resultado.destino}</span></div>
          <div className="actions">
            <button type="button" className="wrbtn cursor-interaction" onClick={() => setResultado(null)}>Voltar à conversa</button>
            <button type="button" className="wrbtn black cursor-interaction" onClick={() => navegar('/monitoramento')}><Icone nome="map" tam={17} />Ver no mapa</button>
          </div>
        </Dialogo>
      )}
    </>
  );
}
