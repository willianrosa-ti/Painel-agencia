// Componentes base da identidade MIL-LIN · WR Sistemas: mesmas classes da prévia aprovada (src/wr/millin.css).
import { useEffect, useRef, useState } from 'react';
import { TemaContext } from './temaContext';
import './millin.css';
import './painel.css';

// Ícones lineares (24 × 24, traço 1,8).
const FORMAS = {
  bike: <><circle cx="5" cy="16.5" r="3.7" /><circle cx="19" cy="16.5" r="3.7" /><path d="M2 9h3l2 1.3h3l1.5-2.5h4L19 16.5M13.5 4h2.4l1.6 4.5h2.2M5 16.5 8 12h5.3l2.2-4.2M8 12l2.5 4.5h2.3l2-4.9" /></>,
  eye: <><path d="M2 12Q6 4.5 12 4.5T22 12Q18 19.5 12 19.5T2 12Z" /><circle cx="12" cy="12" r="3.5" /></>,
  hidden: <path d="M3 3l18 18M9 5a12 12 0 0 1 13 7l-3 4M6 6q-3 2-4 6 5 10 15 6M10 10q-2 5 4 4" />,
  map: <path d="m2 5.5 7-3 6 3 7-3v16l-7 3-6-3-7 3zM9 2.5v16M15 5.5v16" />,
  list: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
  chart: <path d="M3 3v18h18M7.5 16v-5M13 16V5M18.5 16V8" />,
  arrow: <path d="M4 12h16m-7-7 7 7-7 7" />,
  back: <path d="M20 12H4m7-7-7 7 7 7" />,
  right: <path d="m9 5 7 7-7 7" />,
  pin: <><path d="M19.8 10C19.8 15 12 22 12 22S4.2 15 4.2 10a7.8 7.8 0 1 1 15.6 0Z" /><circle cx="12" cy="10" r="2.8" /></>,
  bell: <path d="M6 10c0-9 12-9 12 0 0 5 3 5 3 7H3c0-2 3-2 3-7M10 20q2 3 4 0M12 2v1" />,
  sound: <path d="M3 10v4M7.5 6v12M12 2v20M16.5 6v12M21 10v4" />,
  menu: <path d="M3 6h18M3 12h18M3 18h18" />,
  close: <path d="m6 6 12 12M6 18 18 6" />,
  radio: <><path d="M7 6V2m10 4V4M6 6h12a1 1 0 0 1 1 1l-1.5 14a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1L5 7a1 1 0 0 1 1-1ZM9 10h6m-6 3h6" /><circle cx="12" cy="17.5" r="1.25" /></>,
  live: <><path d="M6 8Q3 12 6 16m12-8q3 4 0 8M3.5 4.5q-6 7.5 0 15m17-15q6 7.5 0 15" /><circle cx="12" cy="12" r="2.4" /></>,
  location: <path d="m3 10 18-7-7 18-2.6-8.4Z" />,
  search: <><circle cx="10.5" cy="10.5" r="7.2" /><path d="m16 16 5 5" /></>,
  check: <path d="m4 12 5 5L20 6" />,
  plus: <path d="M5 12h14M12 5v14" />,
  minus: <path d="M5 12h14" />,
  aim: <><circle cx="12" cy="12" r="7.5" /><path d="M12 1v4m0 14v4M1 12h4m14 0h4" /><circle cx="12" cy="12" r="2" fill="currentColor" /></>,
  rotate: <path d="M3 10A9 9 0 1 1 5 18M3 4v6h6" />,
  exit: <path d="M10 3H4v18h6M10 12h12m-5-5 5 5-5 5" />,
  play: <path d="M7 4v16l13-8Z" fill="currentColor" />,
  pause: <path strokeWidth="4" d="M8 5v14M16 5v14" />,
  mic: <><rect x="9" y="2" width="6" height="13" rx="3" /><path d="M5 11a7 7 0 1 0 14 0M12 18v4" /></>,
  edit: <path d="m3 21 1-5L17 3q1.5-1.5 3 0l1 1q1.5 1.5 0 3L8 20ZM14 6l4 4" />,
  send: <path d="M3 3l19 9-19 9 3-9Zm3 9h15" />,
  user: <><circle cx="12" cy="7.5" r="4.5" /><path d="M4 21a8 6 0 0 1 16 0" /></>,
  lock: <><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M7 10V7a5 5 0 0 1 10 0v3M12 14v3" /></>,
  tune: <><path d="M3 7h4m4 0h10M3 17h10m4 0h4" /><circle cx="9" cy="7" r="2.5" /><circle cx="15" cy="17" r="2.5" /></>,
  flag: <path d="M5 22V4c5-5 9 3 15-1v11c-6 4-10-4-15 1" />,
  clock: <><circle cx="12" cy="12" r="9.5" /><path d="M12 6v6l4 2" /></>,
  wallet: <path d="M20 8V4L5 6Q3 6 3 9v9q0 2 2 2h16V9H4M21 13h-5v3h5" />,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5m11-11L19 5" /></>,
  moon: <path d="M21 14a9.4 9.4 0 1 1-11-11 8.4 8.4 0 0 0 11 11Z" />,
  trash: <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />,
};

export function Icone({ nome, tam = 20 }) {
  return (
    <svg aria-hidden="true" focusable="false" width={tam} height={tam} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {FORMAS[nome]}
    </svg>
  );
}

export function Marca({ papel = '' }) {
  return <span className="brand">MIL-LIN{papel && <> <span>{papel}</span></>}<b>.</b></span>;
}

export function BotaoIcone({ icone, rotulo, classe = '', tam = 21, ...props }) {
  return <button type="button" className={`icon cursor-interaction ${classe}`} aria-label={rotulo} title={rotulo} {...props}><Icone nome={icone} tam={tam} /></button>;
}

// Controle segmentado: opcoes = [[valor, conteúdo]].
export function Segmentos({ opcoes, valor, onChange, rotulo }) {
  return (
    <div className="split" role="group" aria-label={rotulo}>
      {opcoes.map(([id, conteudo]) => (
        <button key={String(id)} type="button" className={`cursor-interaction ${id === valor ? 'on' : ''}`} aria-pressed={id === valor} onClick={() => onChange(id)}>{conteudo}</button>
      ))}
    </div>
  );
}

export function Campo({ rotulo, children, ...props }) {
  return <label className="input">{rotulo}{children || <input autoComplete="off" {...props} />}</label>;
}

export function Item({ icone, children, onClick, fim }) {
  return <button type="button" className="item cursor-interaction" onClick={onClick}><Icone nome={icone} /><span>{children}</span>{fim ?? <Icone nome="right" tam={17} />}</button>;
}

export const Vazio = ({ children }) => <p className="empty">{children}</p>;

// Disponibilidade do motorista, sempre com texto junto da cor.
export function Disponibilidade({ online, emCorrida, suspenso }) {
  const texto = suspenso ? 'Suspenso' : !online ? 'Sem sinal' : emCorrida ? 'Em corrida' : 'Livre';
  return <span className={`status ${!online || suspenso ? 'off' : emCorrida ? 'active' : ''}`}>{texto}</span>;
}

// Diálogo com o desenho da prévia. Fica dentro da árvore .wr-millin (herda tema e fonte); Esc e o clique fora fecham.
export function Dialogo({ titulo, classe = '', onFechar, children, preso = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const anterior = document.activeElement;
    const caixa = ref.current;
    (caixa?.querySelector('[autofocus], input:not([type=hidden]), textarea, select, button.wrbtn') || caixa)?.focus?.();
    const tecla = (e) => {
      if (e.key === 'Escape' && !preso) { e.stopPropagation(); onFechar?.(); }
      if (e.key !== 'Tab' || !caixa) return;
      const foco = [...caixa.querySelectorAll('button:not([disabled]), input:not([disabled]), textarea, select, a[href]')];
      if (!foco.length) return;
      const primeiro = foco[0], ultimo = foco.at(-1);
      if (e.shiftKey && document.activeElement === primeiro) { e.preventDefault(); ultimo.focus(); }
      else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro.focus(); }
    };
    document.addEventListener('keydown', tecla, true);
    return () => { document.removeEventListener('keydown', tecla, true); anterior?.focus?.(); };
    // Só na abertura: onFechar muda a cada desenho e não deve tirar o foco de quem digita.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="wr-veu" onMouseDown={(e) => { if (e.target === e.currentTarget && !preso) onFechar?.(); }}>
      <dialog open ref={ref} tabIndex={-1} className={classe} aria-modal="true" aria-labelledby="dlgtitle">
        <div className="between modalhead">
          <h2 id="dlgtitle">{titulo}</h2>
          <BotaoIcone icone="close" rotulo="Fechar" onClick={onFechar} />
        </div>
        {children}
      </dialog>
    </div>
  );
}

// Tocador de áudio com o desenho da prévia (onda que enche conforme toca). src: endereço do áudio já carregado.
const ONDA = Array.from({ length: 39 }, (_, n) => 7 + Math.round(Math.abs(Math.sin(n * 4.48) * Math.sin(n * 0.36)) * 21));
export function Tocador({ src, rotulo, duracaoMs = 0 }) {
  const audio = useRef(null);
  const [tocando, setTocando] = useState(false);
  const [progresso, setProgresso] = useState(0);
  const [total, setTotal] = useState(duracaoMs / 1000);
  const resta = Math.max(0, Math.ceil(total * (1 - progresso)));
  return (
    <div className="player">
      <audio ref={audio} src={src} preload="metadata"
        onLoadedMetadata={(e) => { if (Number.isFinite(e.currentTarget.duration)) setTotal(e.currentTarget.duration); }}
        onTimeUpdate={(e) => { const d = Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : total; if (d) setProgresso(e.currentTarget.currentTime / d); }}
        onPlay={() => setTocando(true)} onPause={() => setTocando(false)}
        onEnded={() => { setTocando(false); setProgresso(0); }} />
      <BotaoIcone icone={tocando ? 'pause' : 'play'} rotulo={tocando ? 'Pausar áudio' : 'Ouvir áudio'} classe="playBtn" disabled={!src}
        onClick={() => { const a = audio.current; if (!a) return; if (a.paused) a.play().catch(() => {}); else a.pause(); }} />
      <div className="track"><b>{rotulo}</b><div className="wave">{ONDA.map((h, i) => <i key={i} className={i / ONDA.length < progresso ? 'played' : ''} style={{ height: h }} />)}</div></div>
      <span>{Math.floor(resta / 60)}:{String(resta % 60).padStart(2, '0')}</span>
    </div>
  );
}

// Moldura da identidade WR: tudo o que é painel fica dentro dela. O tema escuro é escolha do operador neste aparelho.
export function Moldura({ children }) {
  const [escuro, setEscuro] = useState(() => {
    const salvo = localStorage.getItem('temaMilLin');
    return salvo ? salvo === 'dark' : window.matchMedia?.('(prefers-color-scheme: dark)').matches === true;
  });
  useEffect(() => { document.body.dataset.temaMilLin = escuro ? 'dark' : 'light'; }, [escuro]);
  const alternar = () => setEscuro((atual) => { localStorage.setItem('temaMilLin', atual ? 'light' : 'dark'); return !atual; });
  return (
    <TemaContext.Provider value={{ escuro, alternar }}>
      <div className="wr-millin" lang="pt-BR" data-theme={escuro ? 'dark' : 'light'}>{children}</div>
    </TemaContext.Provider>
  );
}
