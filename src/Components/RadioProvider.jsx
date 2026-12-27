import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import * as signalR from '@microsoft/signalr';
import { RadioClient, retornosValidos } from '../Services/RadioClient';
import { radioMedia } from '../Services/radioMedia';
import { RadioContext } from '../Services/radioContext';
import { API_BASE, tokenAgencia } from '../Services/api';
import { Dialogo, Icone } from '../wr/ui';

const vazio = { chamada: null, eu: null, conectado: false, preparando: false, erro: '', apertado: false, retornos: [], geral: null, ouvindoGeral: null };
// Tempo máximo de cada fala (o servidor corta no mesmo tempo).
const LIMITE_FALA_S = 30;
const NIVEIS_BIPE = [0, 0.05, 0.1, 0.25, 0.5, 0.75, 1];
const volumeBipe = () => { try { const v = Number(localStorage.getItem('volumeBipeRadio') ?? 1); return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1; } catch { return 1; } };
const nivelBipe = () => { const v = volumeBipe(); return NIVEIS_BIPE.reduce((a, n) => Math.abs(n - v) < Math.abs(a - v) ? n : a, 1); };
const chaveFila = (eu) => `retornosRadio:${eu?.agenciaId ?? ''}`;

// Rádio do painel. Só a agência abre o canal: chama um motorista pelo mapa, pela Frota ou retornando uma solicitação.
// O motorista apenas pede o retorno; os pedidos entram na fila (estado.retornos) sem ocupar o canal.
export default function RadioProvider({ children }) {
  const location = useLocation();
  const token = tokenAgencia();
  const ativo = !!token && !/^\/(login|admin)/.test(location.pathname);
  const [estado, setEstado] = useState(vazio);
  // Rádio para todos aberto: quem escuta (ids, ou nulo para todos os online) e o texto do cabeçalho.
  const [coletivo, setColetivo] = useState(null);
  const client = useRef(null), bipeRadio = useRef(null), somPedido = useRef(null), convite = useRef(null), fila = useRef([]), filaPronta = useRef(false);

  useEffect(() => {
    if (!ativo) return undefined;
    const hub = new signalR.HubConnectionBuilder().withUrl(`${API_BASE}/hub-radio`, { accessTokenFactory: () => tokenAgencia() }).withAutomaticReconnect().build();
    const avisarPedido = (nome) => {
      somPedido.current ??= new Audio(`${import.meta.env.BASE_URL}sounds/bip-alerta.mp3`);
      somPedido.current.currentTime = 0; somPedido.current.play().catch(() => {});
      if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
        const n = new Notification(`Solicitação de rádio · ${nome}`, { body: 'O motorista pediu o retorno da agência.', tag: 'radio-retorno' });
        n.onclick = () => { window.focus(); n.close(); };
      }
    };
    const c = new RadioClient({ hub, media: radioMedia,
      update: (novo) => {
        // Pedido novo na fila: avisa o operador sem tirar o foco do que ele está fazendo.
        const antes = new Set(fila.current.map((r) => r.motoristaId));
        const chegou = novo.retornos.find((r) => !antes.has(r.motoristaId));
        if (chegou && filaPronta.current) avisarPedido(chegou.nome);
        fila.current = novo.retornos;
        // Servidor antigo não guarda os pedidos: a fila fica neste aparelho para sobreviver a uma recarga.
        if (c.retornoServidor === false && novo.eu) { try { localStorage.setItem(chaveFila(novo.eu), JSON.stringify(novo.retornos)); } catch { /* sem armazenamento */ } }
        setEstado(novo);
      },
      config: async () => {
        const r = await fetch(`${API_BASE}/api/Radio/config`, { headers: { Authorization: `Bearer ${tokenAgencia()}` } });
        if (!r.ok) throw new Error('Sessão indisponível. Entre novamente.');
        const dados = await r.json();
        // Conta só de comunicação (rádio, áudio e texto): o menu esconde corridas e financeiro.
        const comunicacao = String(!!dados.comunicacao);
        if (localStorage.getItem('agenciaComunicacao') !== comunicacao) { localStorage.setItem('agenciaComunicacao', comunicacao); window.dispatchEvent(new Event('agenciaComunicacao')); }
        return dados;
      },
      // Rádio pelo servidor, sem "atender": com o painel visível, a conexão é feita na hora.
      autoAtender: () => !document.hidden,
      // PRI RADIO no volume escolhido (a voz não muda). A fala não espera o bipe: o microfone já guarda a voz.
      bipe: () => {
        const volume = volumeBipe();
        if (volume <= 0) return;
        bipeRadio.current ??= new Audio(`${import.meta.env.BASE_URL}sounds/pri-radio.mp3`);
        bipeRadio.current.volume = volume; bipeRadio.current.currentTime = 0; bipeRadio.current.play().catch(() => {});
      },
      invite: (chamada) => {
        convite.current ??= new Audio(`${import.meta.env.BASE_URL}sounds/radio-bipe.wav`); convite.current.play().catch(() => {});
        if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
          const n = new Notification(`Rádio · ${chamada.origem.nome}`, { body: 'Rádio chamando. Abra o painel para conectar.', tag: `radio-${chamada.id}` });
          n.onclick = () => { window.focus(); n.close(); };
        }
      },
    });
    client.current = c;
    filaPronta.current = false;
    c.start().then(async () => {
      // Dá tempo de o servidor dizer se guarda os pedidos; se não guarda, volta a fila deste aparelho.
      for (let i = 0; i < 40 && c.retornoServidor === null && !c.disposed; i++) await new Promise((r) => setTimeout(r, 250));
      if (c.retornoServidor === false && c.state.eu) {
        try { c.restaurarRetornos(JSON.parse(localStorage.getItem(chaveFila(c.state.eu)) || '[]')); } catch { /* fila ilegível */ }
      }
      filaPronta.current = true;
    });
    const soltar = () => { c.release(); c.releaseGeral(); };
    const visibilidade = () => { c.release(); c.releaseGeral(); if (!document.hidden) c.atenderPendente(); };
    window.addEventListener('blur', soltar); document.addEventListener('visibilitychange', visibilidade);
    return () => { window.removeEventListener('blur', soltar); document.removeEventListener('visibilitychange', visibilidade); client.current = null; fila.current = []; c.dispose(); setEstado(vazio); setColetivo(null); };
  }, [ativo, token]);

  const chamar = useCallback((perfil, id) => client.current?.call(perfil, id), []);
  const alertar = useCallback(async (perfil, id) => { if (!client.current) throw new Error('Rádio indisponível.'); return client.current.alertarAvulso(perfil, id); }, []);
  const dispensarRetorno = useCallback(async (id) => { if (!client.current) throw new Error('Rádio indisponível.'); return client.current.dispensarRetorno(id); }, []);
  // O rádio individual e o rádio para todos não ficam abertos juntos.
  const falarComTodos = useCallback((ids, rotulo) => {
    const c = client.current;
    if (!c || c.state.chamada || c.state.preparando) return;
    c.emit({ erro: '' });
    setColetivo({ ids: ids?.length ? ids : null, rotulo });
  }, []);
  const fecharColetivo = useCallback(() => { setColetivo(null); const c = client.current; if (c) { c.emit({ erro: '' }); c.fecharGeral(); } }, []);
  // A fila some sozinha depois da validade, mesmo sem novo aviso do servidor.
  const [, repintar] = useState(0);
  useEffect(() => {
    if (!estado.retornos.length) return undefined;
    const relogio = setInterval(() => repintar((n) => n + 1), 30000);
    return () => clearInterval(relogio);
  }, [estado.retornos.length]);
  const retornos = retornosValidos(estado.retornos);
  const valor = useMemo(() => ({ chamar, alertar, dispensarRetorno, falarComTodos, estado, retornos }),
    // retornos é recalculado a cada desenho; a lista do estado é a referência estável.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chamar, alertar, dispensarRetorno, falarComTodos, estado, retornos.length]);

  const chamada = estado.chamada;
  const outro = chamada?.origem.chave === estado.eu?.chave ? chamada?.destino : chamada?.origem;
  const aberto = ativo && !coletivo && (!!chamada || !!estado.erro || estado.preparando);
  return (
    <RadioContext.Provider value={valor}>
      {children}
      {ativo && coletivo && (
        <Dialogo titulo="Rádio" classe="channel" onFechar={fecharColetivo}>
          <CanalColetivo estado={estado} rotulo={coletivo.rotulo} apertar={() => client.current?.pressGeral(coletivo.ids)} soltar={() => client.current?.releaseGeral()} encerrar={fecharColetivo} />
        </Dialogo>
      )}
      {aberto && (
        <Dialogo titulo="Rádio" classe="channel" preso={!!chamada} onFechar={() => client.current?.end()}>
          <CanalRadio estado={estado} outro={outro} apertar={() => client.current?.press()} soltar={() => client.current?.release()} encerrar={() => client.current?.end()}
            testarBipe={(volume) => {
              if (volume <= 0) return;
              bipeRadio.current ??= new Audio(`${import.meta.env.BASE_URL}sounds/pri-radio.mp3`);
              bipeRadio.current.volume = volume; bipeRadio.current.currentTime = 0; bipeRadio.current.play().catch(() => {});
            }} />
        </Dialogo>
      )}
    </RadioContext.Provider>
  );
}

// Botão de segurar para falar, com o anel que se fecha em 30 s e os segundos que restam (a mesma hora em que o servidor
// corta a fala). O relógio vive aqui dentro: só o botão é redesenhado a cada passo. O botão é sempre o mesmo durante a
// conversa: recriá-lo quando a vez chega soltaria o ponteiro que já está preso nele, e soltar o mouse fora do botão
// deixaria a fala aberta.
function BotaoFalar({ falaAte, falando, ocupado, apertar, soltar }) {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    if (!falaAte) return undefined;
    const relogio = setInterval(() => setAgora(Date.now()), 200);
    return () => clearInterval(relogio);
  }, [falaAte]);
  const resta = falaAte ? Math.max(0, Math.min(LIMITE_FALA_S * 1000, Date.parse(falaAte) - agora)) : LIMITE_FALA_S * 1000;
  return (
    <div className="dialarea">
      <svg aria-hidden="true" viewBox="0 0 178 178">
        <circle cx="89" cy="89" r="85" pathLength="100" />
        <circle id="radioarc" cx="89" cy="89" r="85" pathLength="100" strokeDasharray={`${(resta / (LIMITE_FALA_S * 1000)) * 100} 100`} />
      </svg>
      <button type="button" id="ptt" aria-label="Segure para falar" className={`cursor-interaction ${falando ? 'pressed' : ''}`} disabled={ocupado}
        onPointerDown={(e) => { if (e.button !== 0) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); apertar(); }}
        onPointerUp={soltar} onPointerCancel={soltar} onLostPointerCapture={soltar} onBlur={soltar} onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => { if ([' ', 'Enter'].includes(e.key)) { e.preventDefault(); if (!e.repeat) apertar(); } }}
        onKeyUp={(e) => { if ([' ', 'Enter'].includes(e.key)) { e.preventDefault(); soltar(); } }}>
        <Icone nome="radio" tam={54} />
        <b id="rt">{Math.ceil(resta / 1000)} s</b>
      </button>
    </div>
  );
}

// Rádio para todos: só a agência fala. O mesmo botão de segurar; os motoristas online escutam na hora.
function CanalColetivo({ estado, rotulo, apertar, soltar, encerrar }) {
  const geral = estado.geral;
  // "Transmitindo" já no toque, sem esperar o servidor: a voz está sendo guardada.
  const falando = !!geral?.apertado || !!geral?.falando;
  return (
    <div className="transmit">
      <h3>{rotulo}</h3>
      <small>Só a agência fala</small>
      <BotaoFalar falaAte={geral?.falando ? geral.falaAte : null} falando={falando} ocupado={!estado.conectado} apertar={apertar} soltar={soltar} />
      <b id="tx" aria-live="polite">{!estado.conectado ? 'Rádio sem conexão…' : falando ? 'Transmitindo…' : 'Segure para falar'}</b>
      {estado.erro
        ? <small id="statusLine" role="alert" className="red">{estado.erro}</small>
        : <small id="statusLine">Transmissão coletiva · somente agência</small>}
      <button type="button" className="wrbtn outline cursor-interaction" onClick={encerrar}>Encerrar</button>
    </div>
  );
}

// Canal individual: botão de segurar para falar e a situação do canal sempre em texto.
function CanalRadio({ estado, outro, apertar, soltar, encerrar, testarBipe }) {
  const chamada = estado.chamada;
  const ativa = chamada?.status === 'Ativa';
  const recebendo = chamada?.status === 'Tocando' && chamada.destino.chave === estado.eu?.chave;
  const minhaVez = !!chamada?.falante && chamada.falante === estado.eu?.chave;
  // "Transmitindo" já no toque com o canal livre, sem esperar o servidor: a voz está sendo guardada.
  const falando = minhaVez || estado.apertado;
  const ouvindo = !!chamada?.falante && !minhaVez;
  const situacao = !chamada ? (estado.preparando ? 'Abrindo o rádio…' : '') : chamada.status === 'Tocando' ? (recebendo ? 'Conectando o rádio…' : 'Chamando… aguardando o motorista')
    : ativa ? (falando ? 'Transmitindo…' : ouvindo ? 'Ouvindo…' : 'Segure para falar') : 'Conectando áudio…';
  return (
    <div className="transmit">
      <h3>{outro?.nome || 'Rádio'}</h3>
      <small>{ativa ? 'Canal individual' : chamada ? 'Rádio individual' : ''}</small>
      {ativa && (
        <BotaoFalar falaAte={chamada.falante ? chamada.falaAte : null} falando={falando} ocupado={ouvindo} apertar={apertar} soltar={soltar} />
      )}
      <b id="tx" aria-live="polite">{situacao}</b>
      {estado.erro && <small id="statusLine" role="alert" className="red">{estado.erro}</small>}
      {ativa && !estado.erro && <small id="statusLine">Solte para ouvir · até {LIMITE_FALA_S} s por fala</small>}
      {ativa && (
        <label className="bipeVolume">Volume do bipe
          <select defaultValue={String(nivelBipe())} onChange={(e) => {
            try { localStorage.setItem('volumeBipeRadio', e.target.value); } catch { /* sem armazenamento */ }
            testarBipe(Number(e.target.value));
          }}>
            {NIVEIS_BIPE.map((n) => <option key={n} value={String(n)}>{n === 0 ? 'Mudo' : `${Math.round(n * 100)}%`}</option>)}
          </select>
        </label>
      )}
      <button type="button" className="wrbtn outline cursor-interaction" onClick={encerrar}>{chamada ? 'Encerrar' : 'Fechar'}</button>
    </div>
  );
}

// Ícone do rádio para as telas que ainda o importam daqui (conversas das contas só de comunicação).
export function RadioIcon() { return <Icone nome="radio" tam={24} />; }
