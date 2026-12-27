// Calculadora de custos do plano Pro (uso interno da WR). São estimativas de custo, não preço de venda.
// Cenário de teste: 40 motoboys, 400 atendimentos/dia, 30 dias, 4.000 tokens de entrada e 500 de saída, 30% com 20 s de
// áudio, dólar a R$ 5,50, US$ 0,10 e US$ 0,50 por milhão de tokens, US$ 0,003/min de transcrição e servidor de rotas de
// US$ 44/mês. Com WhatsApp e extras zerados: R$ 304,70 com uma agência ou R$ 123,20 por agência com quatro no servidor.
export const CUSTOS_PADRAO = {
  atendimentos: 400, dias: 30, comAudio: 30, segundosAudio: 20, tokensEntrada: 4000, tokensSaida: 500,
  tarifaEntrada: 0.1, tarifaSaida: 0.5, transcricaoMinuto: 0.003, dolar: 5.5, servidor: 44, agenciasPorServidor: 1,
  whatsapp: 0, geocodificacao: 0, outros: 0,
};

// [chave, rótulo, mínimo, máximo, passo]
export const CAMPOS_CUSTO = [
  ['atendimentos', 'Atendimentos por dia', 1, 100000, 1],
  ['dias', 'Dias no mês', 1, 31, 1],
  ['comAudio', 'Atendimentos com áudio (%)', 0, 100, 1],
  ['segundosAudio', 'Segundos por áudio', 0, 3600, 1],
  ['tokensEntrada', 'Tokens de entrada por atendimento', 0, 1000000, 1],
  ['tokensSaida', 'Tokens de saída por atendimento', 0, 1000000, 1],
  ['tarifaEntrada', 'Entrada: US$ por milhão de tokens', 0, 1000, 0.01],
  ['tarifaSaida', 'Saída: US$ por milhão de tokens', 0, 1000, 0.01],
  ['transcricaoMinuto', 'Transcrição: US$ por minuto', 0, 10, 0.001],
  ['dolar', 'Dólar em reais', 0.01, 100, 0.01],
  ['servidor', 'Servidor de rotas em US$ por mês', 0, 100000, 0.01],
  ['agenciasPorServidor', 'Agências por servidor', 1, 10000, 1],
  ['whatsapp', 'WhatsApp: R$ por atendimento', 0, 100, 0.001],
  ['geocodificacao', 'Geocodificação: R$ por atendimento', 0, 100, 0.001],
  ['outros', 'Outros custos em R$ por mês', 0, 500000, 0.01],
];

export function calcularCustos(c) {
  const total = c.dias * c.atendimentos;
  const ia = (total * (c.tarifaEntrada * c.tokensEntrada + c.tarifaSaida * c.tokensSaida)) / 1e6 * c.dolar;
  const audio = ((total * c.comAudio) / 100) * (c.segundosAudio / 60) * c.transcricaoMinuto * c.dolar;
  const servidor = (c.servidor * c.dolar) / Math.max(c.agenciasPorServidor, 1);
  const whatsapp = total * c.whatsapp;
  const geocodificacao = total * c.geocodificacao;
  const mensal = ia + audio + servidor + whatsapp + geocodificacao + c.outros;
  return { total, mensal, porAtendimento: total ? mensal / total : 0,
    partes: [['IA de texto', ia], ['Áudio do WhatsApp (transcrição)', audio], ['Servidor de rotas', servidor], ['WhatsApp', whatsapp], ['Geocodificação', geocodificacao], ['Outros custos', c.outros]] };
}
