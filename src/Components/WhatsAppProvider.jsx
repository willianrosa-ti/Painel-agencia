import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import * as signalR from '@microsoft/signalr';
import { Capacitor } from '@capacitor/core';
import AppOverlay from '../Native/Overlay';
import { API_BASE, apiFetch, tokenAgencia } from '../Services/api';
import { useAgenciaComunicacao } from '../Services/tipoAgencia';
import { usePlano } from '../Services/plano';
import { WhatsAppContext } from '../Services/whatsappContext';
import { deveAvisar, iniciais, semMarcas } from '../Services/whatsapp';
import '../wr/whatsapp.css';

const CHAVE = 'whatsappDisponivel';
// O aviso do sistema pelo app existe só no Android (no computador e no navegador quem mostra é o próprio navegador).
const noAndroid = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
const som = { contexto: null };

// Dois toques curtos, como na prévia: mensagem nova no WhatsApp da agência.
function bipe() {
  try {
    const Contexto = window.AudioContext || window.webkitAudioContext;
    if (!Contexto) return;
    som.contexto ||= new Contexto();
    const ctx = som.contexto;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    [0, 0.16].forEach((quando, n) => {
      const nota = ctx.createOscillator(), volume = ctx.createGain();
      nota.frequency.value = n ? 880 : 660;
      volume.gain.setValueAtTime(0.0001, ctx.currentTime + quando);
      volume.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + quando + 0.02);
      volume.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + quando + 0.14);
      nota.connect(volume).connect(ctx.destination);
      nota.start(ctx.currentTime + quando);
      nota.stop(ctx.currentTime + quando + 0.16);
    });
  } catch { /* sem som neste aparelho: o aviso na tela continua */ }
}

// Aba WhatsApp (planos Avançado e Pro): guarda a lista de conversas e o contador, ouve as mensagens novas e avisa em
// qualquer aba do painel. Com o painel fora da tela, o aviso é o comum do sistema. Agência sem a aba (Essencial, conta
// de comunicação ou fora do piloto) não abre conexão nem vê nada.
export default function WhatsAppProvider({ children }) {
  const { pathname } = useLocation();
  const navegar = useNavigate();
  const comunicacao = useAgenciaComunicacao();
  const { essencial } = usePlano();
  const ativa = !comunicacao && !essencial && Boolean(tokenAgencia()) && pathname !== '/' && !/^\/(login|admin)(\/|$)/.test(pathname);

  const [estado, setEstado] = useState(() => ({ disponivel: localStorage.getItem(CHAVE) === '1', plano: 'avancado', conversas: [], naoLidas: 0 }));
  const [novidade, setNovidade] = useState(0);
  const [aviso, setAviso] = useState(null);
  // O que a pessoa está lendo agora (a tela da aba informa): ali o aviso não precisa aparecer.
  const lendo = useRef({ naAba: false, conversaAberta: null });
  const disponivel = ativa && estado.disponivel;

  const recarregar = useCallback(async () => {
    if (!tokenAgencia()) return;
    try {
      const r = await apiFetch('/api/WhatsAppPainel/conversas');
      if (!r.ok) {
        // Agência sem a aba: plano, piloto ou servidor ainda sem o recurso.
        if (r.status === 403 || r.status === 404) {
          localStorage.removeItem(CHAVE);
          setEstado((atual) => (atual.disponivel ? { ...atual, disponivel: false, conversas: [], naoLidas: 0 } : atual));
        }
        return;
      }
      const dados = await r.json();
      localStorage.setItem(CHAVE, '1');
      setEstado({
        disponivel: true, plano: dados.plano === 'pro' ? 'pro' : 'avancado',
        conversas: Array.isArray(dados.conversas) ? dados.conversas : [], naoLidas: Number(dados.naoLidas) || 0,
      });
    } catch { /* sem conexão: a próxima consulta atualiza */ }
  }, []);

  const abrir = useCallback((conversaId) => {
    setAviso(null);
    navegar(`/whatsapp?c=${conversaId}`);
  }, [navegar]);

  const avisar = useCallback((evento) => {
    const texto = semMarcas(evento.previa) || (evento.tipo === 'audio' ? 'Áudio' : evento.tipo === 'localizacao' ? 'Localização' : 'Nova mensagem');
    const nome = evento.nome || 'Cliente do WhatsApp';
    setAviso({ conversaId: evento.conversaId, nome, texto });
    bipe();
    // Painel fora da tela (outro programa, outra janela ou outro app): o aviso comum do sistema.
    if (!document.hidden && document.hasFocus()) return;
    if (noAndroid()) {
      AppOverlay.notificar({ titulo: `WhatsApp · ${nome}`, texto, numero: Number(evento.conversaId) || 0, rota: `/whatsapp?c=${evento.conversaId}` }).catch(() => {});
      return;
    }
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    try {
      const sistema = new Notification(`WhatsApp · ${nome}`, { body: texto, tag: `whatsapp-${evento.conversaId}`, icon: './icons/icon-192.png' });
      sistema.onclick = () => { window.focus(); abrir(evento.conversaId); sistema.close(); };
    } catch { /* o aviso dentro do painel já apareceu */ }
  }, [abrir]);

  // Lista e contador: na entrada e de tempos em tempos (a conexão ao vivo cuida do que acontece no meio).
  useEffect(() => {
    if (!ativa) return undefined;
    const primeira = setTimeout(recarregar, 0);
    const relogio = setInterval(recarregar, estado.disponivel ? 20000 : 600000);
    return () => { clearTimeout(primeira); clearInterval(relogio); };
  }, [ativa, estado.disponivel, recarregar]);

  // Mensagens ao vivo, só para quem tem a aba.
  useEffect(() => {
    if (!disponivel) return undefined;
    const conexao = new signalR.HubConnectionBuilder().withUrl(`${API_BASE}/hub-corridas`, { accessTokenFactory: () => tokenAgencia() }).withAutomaticReconnect().build();
    conexao.on('WhatsAppMensagem', (evento) => {
      if (Number.isFinite(evento?.naoLidas)) setEstado((atual) => ({ ...atual, naoLidas: evento.naoLidas }));
      setNovidade((n) => n + 1);
      recarregar();
      if (evento && deveAvisar(evento, { ...lendo.current, telaVisivel: !document.hidden && document.hasFocus() })) avisar(evento);
    });
    conexao.onreconnected(() => { recarregar(); setNovidade((n) => n + 1); });
    conexao.start().catch(() => { /* a consulta de tempos em tempos continua valendo */ });
    return () => { conexao.stop().catch(() => {}); };
  }, [disponivel, recarregar, avisar]);

  // O aviso some sozinho depois de 7 segundos.
  useEffect(() => {
    if (!aviso) return undefined;
    const relogio = setTimeout(() => setAviso(null), 7000);
    return () => clearTimeout(relogio);
  }, [aviso]);

  // App do Android: pede a permissão de notificação uma vez e abre a conversa quando a pessoa toca no aviso do sistema.
  useEffect(() => {
    if (!disponivel || !noAndroid()) return undefined;
    AppOverlay.pedirNotificacoes().catch(() => {});
    let ouvinte = null, vivo = true;
    Promise.resolve(AppOverlay.addListener('abrirRota', (dados) => { if (typeof dados?.rota === 'string' && dados.rota.startsWith('/whatsapp')) navegar(dados.rota); }))
      .then((o) => { if (vivo) ouvinte = o; else o?.remove?.(); }).catch(() => {});
    return () => { vivo = false; ouvinte?.remove?.(); };
  }, [disponivel, navegar]);

  const acompanhar = useCallback((situacao) => { lendo.current = situacao; }, []);
  // A tela já sabe do que mudou (leu, assumiu, respondeu): a lista acompanha sem esperar a próxima consulta.
  const aplicar = useCallback((resumo) => {
    if (!resumo) return;
    setEstado((atual) => {
      const conversas = atual.conversas.some((c) => c.id === resumo.id) ? atual.conversas.map((c) => (c.id === resumo.id ? { ...c, ...resumo } : c)) : [resumo, ...atual.conversas];
      return { ...atual, conversas, naoLidas: conversas.reduce((total, c) => total + (c.naoLidas || 0), 0) };
    });
  }, []);

  const valor = useMemo(() => ({
    disponivel, plano: estado.plano, conversas: disponivel ? estado.conversas : [], naoLidas: disponivel ? estado.naoLidas : 0, novidade, recarregar, acompanhar, aplicar,
  }), [disponivel, estado.plano, estado.conversas, estado.naoLidas, novidade, recarregar, acompanhar, aplicar]);

  return (
    <WhatsAppContext.Provider value={valor}>
      {children}
      <div aria-live="polite">
        {disponivel && aviso && (
          <button type="button" className="waToast cursor-interaction" onClick={() => abrir(aviso.conversaId)}>
            <span className="waAvatar" aria-hidden="true">{iniciais(aviso.nome)}</span>
            <span className="osText"><small>Nova mensagem no WhatsApp</small><b>{aviso.nome}</b><span>{aviso.texto}</span></span>
            <em>Abrir</em>
          </button>
        )}
      </div>
    </WhatsAppContext.Provider>
  );
}
