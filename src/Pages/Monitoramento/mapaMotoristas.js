// Only the display coordinates move. GPS coordinates remain untouched for routes.
export function distribuirMarcadores(pontos, distancia = 56) {
  const grupos = [];
  const pendentes = [...pontos].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  while (pendentes.length) {
    const grupo = [pendentes.shift()];
    for (let i = 0; i < grupo.length; i++) {
      for (let j = pendentes.length - 1; j >= 0; j--) {
        if (Math.hypot(grupo[i].x - pendentes[j].x, grupo[i].y - pendentes[j].y) < distancia) grupo.push(pendentes.splice(j, 1)[0]);
      }
    }
    grupos.push(grupo);
  }
  const distribuidos = grupos.flatMap(grupo => {
    if (grupo.length === 1) return grupo;
    const centro = { x: grupo.reduce((n, p) => n + p.x, 0) / grupo.length, y: grupo.reduce((n, p) => n + p.y, 0) / grupo.length };
    const raio = Math.max(distancia, distancia / (2 * Math.sin(Math.PI / grupo.length)));
    return grupo.map((p, i) => ({ ...p, x: centro.x + Math.cos(i * 2 * Math.PI / grupo.length - Math.PI / 2) * raio, y: centro.y + Math.sin(i * 2 * Math.PI / grupo.length - Math.PI / 2) * raio, deslocado: true }));
  });
  // A expansão de um grupo também pode encostar em outro grupo. Resolve essas
  // colisões em ordem estável, sem modificar os pontos de GPS recebidos.
  const livres = [];
  for (const ponto of distribuidos) {
    let candidato = { ...ponto };
    let anel = 0;
    while (livres.some(p => Math.hypot(p.x - candidato.x, p.y - candidato.y) < distancia - 0.001)) {
      anel++;
      const passos = Math.max(12, anel * 12);
      for (let i = 0; i < passos; i++) {
        candidato = { ...ponto, x: ponto.x + Math.cos(i * 2 * Math.PI / passos) * distancia * anel,
          y: ponto.y + Math.sin(i * 2 * Math.PI / passos) * distancia * anel, deslocado: true };
        if (livres.every(p => Math.hypot(p.x - candidato.x, p.y - candidato.y) >= distancia - 0.001)) break;
      }
    }
    livres.push(candidato);
  }
  return livres;
}

// Marcador da identidade WR: círculo com a moto (verde livre, vermelho em corrida), escuro com o nome quando é o
// motorista selecionado e com um anel vermelho pulsando quando ele pediu o retorno da agência pelo rádio.
const MOTO = '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="5" cy="16.5" r="3.7"/><circle cx="19" cy="16.5" r="3.7"/><path d="M2 9h3l2 1.3h3l1.5-2.5h4L19 16.5M13.5 4h2.4l1.6 4.5h2.2M5 16.5 8 12h5.3l2.2-4.2M8 12l2.5 4.5h2.3l2-4.9"/></svg>';
const escapar = (texto) => String(texto ?? '').replace(/[&<>"']/g, (l) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[l]);
export function htmlMarcador({ nome, emCorrida = false, selecionado = false, pedindo = false }) {
  const classes = ['wr-moto', emCorrida ? 'wr-moto--corrida' : 'wr-moto--livre', selecionado ? 'wr-moto--atual' : '', pedindo ? 'wr-moto--pede' : ''].filter(Boolean).join(' ');
  const primeiroNome = escapar(String(nome || '').trim().split(/\s+/)[0]);
  return `<span class="${classes}">${MOTO}${selecionado && primeiroNome ? `<b>${primeiroNome}</b>` : ''}${pedindo ? '<i title="Pediu o retorno pelo rádio"></i>' : ''}</span>`;
}

// Fila dos motoristas a partir das corridas do dia: só as que esperam o motorista terminar a corrida atual
// ("Aguardando Motorista"), da mais antiga para a mais nova, que é a ordem em que o servidor as inicia.
export function corridasNaFila(corridas) {
  const normal = (status) => String(status || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return (Array.isArray(corridas) ? corridas : [])
    .filter((c) => c && normal(c.status) === 'aguardando motorista' && c.motoristaExclusivoId != null)
    .sort((a, b) => String(a.dataHoraSolicitacao || '').localeCompare(String(b.dataHoraSolicitacao || '')) || (a.id - b.id));
}
