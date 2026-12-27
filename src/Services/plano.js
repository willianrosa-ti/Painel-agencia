import { useEffect, useState } from 'react';

// Planos da agência (campo planoAssinatura da API). O nível decide o que o painel mostra:
// 0 Essencial: monitoramento, rádio, alertas, avisos, Frota, Operar só com indicadores e Financeiro sem rankings.
// 1 Avançado: tudo do Essencial mais despacho direcionado (áudio ou texto), lista de corridas, rankings e suporte.
// 2 Pro: tudo do Avançado (atendimento por WhatsApp com IA depende do servidor).
export const PLANOS = [
  { valor: 'Essencial', rotulo: 'Essencial', mensalidade: 199.9 },
  { valor: 'Avançado', rotulo: 'Avançado', mensalidade: 259.9 },
  { valor: 'Profissional', rotulo: 'Pro', mensalidade: 599.9, sugerida: true },
];

// Conta antiga ou plano desconhecido nunca é rebaixado: só "Essencial" e "Avançado" escritos no cadastro limitam o painel.
export function nivelPlano(texto) {
  const plano = String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (plano.includes('essencial')) return 0;
  if (plano.includes('avancado')) return 1;
  return 2;
}
export const planoDoCadastro = (texto) => PLANOS[nivelPlano(texto)];

const CHAVE = 'planoAgencia';
export const nivelAtual = () => nivelPlano(localStorage.getItem(CHAVE));
export function guardarPlano(texto) {
  const novo = String(texto || '');
  if (localStorage.getItem(CHAVE) === novo) return;
  localStorage.setItem(CHAVE, novo);
  window.dispatchEvent(new Event(CHAVE));
}

// Nível do plano da agência logada; acompanha a troca de plano feita no Controle.
export function usePlano() {
  const [nivel, setNivel] = useState(nivelAtual);
  useEffect(() => {
    const atualizar = () => setNivel(nivelAtual());
    window.addEventListener(CHAVE, atualizar);
    window.addEventListener('storage', atualizar);
    return () => { window.removeEventListener(CHAVE, atualizar); window.removeEventListener('storage', atualizar); };
  }, []);
  return { nivel, essencial: nivel === 0, pro: nivel === 2, plano: PLANOS[nivel] };
}
