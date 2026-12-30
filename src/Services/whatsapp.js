// Regras da aba WhatsApp do painel, sem tela: o que aparece na lista, embaixo de cada mensagem e no despacho.
// A tela (Pages/WhatsApp) e o aviso de mensagem nova (Components/WhatsAppProvider) só desenham o que sai daqui.

// Telefone como a pessoa lê: (14) 99999-0000. O WhatsApp entrega só os dígitos, com o 55 do Brasil na frente.
export function telefoneLegivel(telefone, comPais = false) {
  const digitos = String(telefone || '').replace(/\D/g, '');
  const local = (digitos.length === 12 || digitos.length === 13) && digitos.startsWith('55') ? digitos.slice(2) : digitos;
  if (local.length !== 10 && local.length !== 11) return String(telefone || '');
  const numero = `(${local.slice(0, 2)}) ${local.slice(2, local.length - 4)}-${local.slice(-4)}`;
  return comPais && local !== digitos ? `+55 ${numero}` : numero;
}

export const iniciais = (nome) => String(nome || '').trim().split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase() || '?';

// O WhatsApp escreve negrito com *asteriscos* e itálico com _sublinhados_. Devolve os pedaços do texto com a marca
// de cada um, para a conversa mostrar como o cliente vê.
export function formatado(texto) {
  const pedacos = [];
  const marca = /(\*[^*\n]+\*|_[^_\n]+_)/g;
  let fim = 0;
  for (const achado of String(texto ?? '').matchAll(marca)) {
    // A marca só vale em palavra inteira: "R$ 8*2" e "nome_de_arquivo" continuam como estão.
    const antes = achado.index > 0 ? texto[achado.index - 1] : ' ', depois = texto[achado.index + achado[0].length] ?? ' ';
    if (/[\p{L}\p{N}]/u.test(antes) || /[\p{L}\p{N}]/u.test(depois) || /^.\s|\s.$/.test(achado[0])) continue;
    if (achado.index > fim) pedacos.push({ texto: texto.slice(fim, achado.index) });
    pedacos.push({ texto: achado[0].slice(1, -1), [achado[0][0] === '*' ? 'negrito' : 'italico']: true });
    fim = achado.index + achado[0].length;
  }
  if (fim < String(texto ?? '').length) pedacos.push({ texto: String(texto).slice(fim) });
  return pedacos;
}
// O mesmo texto sem as marcas e numa linha só, para a lista de conversas e os avisos.
export const semMarcas = (texto) => formatado(texto).map((p) => p.texto).join('').replace(/\s+/g, ' ').trim();

// Última mensagem da conversa, como na lista do WhatsApp: quem falou, o ícone (áudio ou localização) e o texto.
export function previaDaLista(ultima) {
  if (!ultima) return { quem: '', icone: null, texto: '' };
  return {
    quem: ultima.autor === 'agencia' ? 'Você: ' : ultima.autor === 'ia' ? 'IA: ' : '',
    icone: ultima.tipo === 'audio' ? 'mic' : ultima.tipo === 'localizacao' ? 'pin' : null,
    texto: semMarcas(ultima.texto) || (ultima.tipo === 'audio' ? 'Áudio' : ultima.tipo === 'localizacao' ? 'Localização' : ''),
  };
}

// Separador de dia da conversa: Hoje, Ontem ou a data.
export function rotuloDoDia(em, agora = Date.now()) {
  const inicio = (t) => new Date(t).setHours(0, 0, 0, 0);
  const dias = Math.round((inicio(agora) - inicio(em)) / 86400000);
  return dias <= 0 ? 'Hoje' : dias === 1 ? 'Ontem' : new Date(em).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

// A conversa na ordem em que aparece: cada mensagem com a hora dela e, quando o dia muda, o separador que vai antes.
export function comSeparadores(mensagens, paraData = (valor) => new Date(valor), agora = Date.now()) {
  let dia = '';
  return mensagens.map((m) => {
    const em = paraData(m.em).getTime();
    const rotulo = rotuloDoDia(em, agora);
    const separador = rotulo === dia ? null : rotulo;
    dia = rotulo;
    return { m, em, separador };
  });
}

const temEmbarque = (m) => m.endereco === 'embarque' || m.endereco === 'os dois';
const temDestino = (m) => m.endereco === 'destino' || m.endereco === 'os dois';

// Mensagens do cliente com endereço que ainda não viraram corrida.
export const pendentes = (mensagens) => mensagens.filter((m) => m.autor === 'cliente' && m.endereco && m.corridaId == null);

// O que vai embaixo de uma mensagem do cliente com endereço:
// 'feita' (já virou corrida), 'ia' (só o que foi encontrado) ou 'despacho' (com os dois botões de enviar).
// automatico: no Pro, enquanto a IA atende a conversa, quem cuida do pedido é ela.
export function ajudaDaMensagem(m, mensagens, automatico) {
  if (m.autor !== 'cliente' || !m.endereco) return null;
  if (m.corridaId != null) return { tipo: 'feita', texto: 'Corrida enviada' };
  if (automatico) return { tipo: 'ia', texto: 'A IA está cuidando deste pedido' };
  const lista = pendentes(mensagens);
  const achou = m.endereco === 'os dois' ? 'embarque e destino' : m.endereco === 'embarque' ? 'o embarque' : 'o destino';
  // Endereço em mais de uma mensagem: os botões ficam embaixo da última; nas outras, só o que foi encontrado.
  if (lista.at(-1)?.id !== m.id) return { tipo: 'ia', texto: `A IA encontrou ${achou} nesta mensagem` };
  if (m.endereco === 'os dois') return { tipo: 'despacho', texto: 'A IA encontrou embarque e destino nesta mensagem' };
  if (lista.some(temEmbarque) && lista.some(temDestino)) return { tipo: 'despacho', texto: 'A IA juntou o embarque e o destino das mensagens acima' };
  return { tipo: 'despacho', texto: `A IA encontrou ${achou} nesta mensagem. Falta ${m.endereco === 'embarque' ? 'o destino' : 'o embarque'}.` };
}

// Primeira linha do diálogo de despacho: de onde vieram os endereços, ou o que faltou.
export function avisoDoPreparo(falta, nome) {
  if (falta === 'os dois') return 'A IA não encontrou endereço nessas mensagens. Preencha o embarque e o destino.';
  if (falta === 'embarque') return 'A IA não encontrou o embarque. Preencha antes de enviar.';
  if (falta === 'destino') return 'A IA não encontrou o destino. Preencha antes de enviar.';
  return `Preenchido pela IA com as mensagens de ${nome}. Confira antes de enviar.`;
}

export const quilometros = (km) => `${Number(km).toFixed(1).replace('.', ',')} km`;

// Linha de um motorista no diálogo de despacho: distância, tempo até o embarque e a fila.
export function linhaDoMotorista(m) {
  const partes = [m.km == null ? 'Sem posição no mapa' : quilometros(m.km)];
  if (m.minutos != null) partes.push(`${m.minutos} min até o embarque`);
  if (m.emCorrida) partes.push('entra na fila dele');
  return partes.join(' • ');
}

// Valor digitado em "Outro" (aceita vírgula). Devolve null quando não é um valor que dê para cobrar.
export function valorDigitado(texto) {
  const valor = Number(String(texto ?? '').trim().replace(',', '.'));
  return Number.isFinite(valor) && valor > 0 && valor <= 5000 ? valor : null;
}

// O aviso de mensagem nova só aparece quando a pessoa não está lendo aquela conversa.
export function deveAvisar({ autor, conversaId }, { naAba, conversaAberta, telaVisivel }) {
  if (autor !== 'cliente') return false;
  return !(naAba && telaVisivel && String(conversaAberta) === String(conversaId));
}

// Tempo que falta de um áudio, como no WhatsApp (0:07).
export function tempoDoAudio(segundos) {
  if (!Number.isFinite(segundos) || segundos < 0) return '';
  const total = Math.round(segundos);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

// Altura das 34 barras da onda do áudio (o mesmo desenho da prévia, fixo para cada mensagem).
export const ondaDoAudio = (id) => Array.from({ length: 34 }, (_, n) => 5 + Math.round(Math.abs(Math.sin(n * 4.48 + Number(id || 0)) * Math.sin(n * 0.36)) * 17));
