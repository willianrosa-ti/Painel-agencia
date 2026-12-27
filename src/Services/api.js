// Acesso à API da agência logada: token no cabeçalho e sessão vencida volta para a tela de acesso.
export const API_BASE = 'https://motoapp-bwadauh0dbcqbubb.centralus-01.azurewebsites.net';

export const tokenAgencia = () => localStorage.getItem('tokenAgencia') || '';

export function encerrarSessaoLocal() {
  // A chave do Controle e o tema do aparelho não pertencem à sessão da agência.
  const manter = ['milLinAdminKey', 'temaMilLin', 'volumeBipeRadio'].map((chave) => [chave, localStorage.getItem(chave)]);
  localStorage.clear();
  manter.forEach(([chave, valor]) => { if (valor !== null) localStorage.setItem(chave, valor); });
}

export async function apiFetch(caminho, opcoes = {}) {
  const resposta = await fetch(`${API_BASE}${caminho}`, {
    ...opcoes,
    headers: { ...(opcoes.body ? { 'Content-Type': 'application/json' } : {}), Authorization: `Bearer ${tokenAgencia()}`, ...(opcoes.headers || {}) },
  });
  if (resposta.status === 401) {
    encerrarSessaoLocal();
    if (!/\/login$/.test(window.location.pathname) && window.location.hash !== '#/login') window.location.assign(window.location.protocol === 'file:' ? '#/login' : '/login');
  }
  return resposta;
}

// Mensagem de erro que a API devolveu (JSON com "mensagem" ou texto puro).
export async function mensagemDeErro(resposta, padrao = 'Não foi possível concluir.') {
  const texto = await resposta.text().catch(() => '');
  try { return JSON.parse(texto).mensagem || padrao; } catch { return texto || padrao; }
}
