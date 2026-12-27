// Valores em reais e horários locais, sempre no formato do Brasil.
export const moeda = (n) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const hora = (valor) => {
  const data = new Date(valor);
  return Number.isNaN(data.getTime()) ? '' : data.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
};
// Datas da API vêm em UTC, às vezes sem o "Z".
export const dataApi = (valor) => new Date(/Z|[+-]\d\d:\d\d$/.test(String(valor)) ? valor : `${valor}Z`);
