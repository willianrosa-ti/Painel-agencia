import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Navbar from '../../Components/Navbar';
import AudioCorrida from '../../Components/AudioCorrida';
import { useFeedback } from '../../Components/Feedback/useFeedback';
import NotificarMotoristas from './NotificarMotoristas';
import { apiFetch, mensagemDeErro, tokenAgencia } from '../../Services/api';
import { usePlano } from '../../Services/plano';
import { BotaoIcone, Icone, Vazio } from '../../wr/ui';
import { moeda } from '../../wr/formatos';

const POR_PAGINA = 8;
// Uma corrida despachada entra em andamento (ou na fila do motorista, se ele já estiver em outra) e termina concluída
// ou cancelada. Registros antigos (pendentes) continuam aparecendo com o status que têm, sem virar outra coisa.
const FILTROS = ['Todas', 'Em andamento', 'Na fila', 'Concluída', 'Cancelada'];
const normal = (status) => String(status || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const rotuloStatus = (status) => ({ 'em andamento': 'Em andamento', concluida: 'Concluída', cancelada: 'Cancelada', 'aguardando motorista': 'Na fila', pendente: 'Pendente' })[normal(status)] || status || '—';
const classeStatus = (status) => ({ 'em andamento': 's1', 'aguardando motorista': 'sFila', concluida: 's2', cancelada: 's3' })[normal(status)] || 'legado';
const encerrada = (status) => ['concluida', 'cancelada'].includes(normal(status));

function hojeParaInput() {
  const hoje = new Date();
  return `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
}

export default function Painel() {
  const { sucesso, erro: mostrarErro, confirmar } = useFeedback();
  const { essencial } = usePlano();
  const navegar = useNavigate();
  const [resumo, setResumo] = useState(null);
  const [frota, setFrota] = useState([]);
  const [corridas, setCorridas] = useState([]);
  const [data, setData] = useState(hojeParaInput);
  const [filtro, setFiltro] = useState('Todas');
  const [pagina, setPagina] = useState(0);
  const [cancelando, setCancelando] = useState(null);

  const buscarTudo = useCallback(async () => {
    if (!tokenAgencia()) { navegar('/login'); return; }
    if (document.visibilityState === 'hidden') return;
    try {
      const [ano, mes, dia] = data.split('-').map(Number);
      const [rResumo, rFrota, rCorridas] = await Promise.all([
        apiFetch('/api/Agencia/resumo'), apiFetch('/api/Motorista/listar'), apiFetch(`/api/Corrida/listar-hoje?dia=${dia}&mes=${mes}&ano=${ano}`),
      ]);
      if (rResumo.ok) setResumo(await rResumo.json());
      if (rFrota.ok) setFrota(await rFrota.json());
      if (rCorridas.ok) setCorridas(await rCorridas.json());
    } catch { /* sem conexão: a próxima consulta atualiza */ }
  }, [data, navegar]);

  useEffect(() => {
    buscarTudo();
    const intervalo = setInterval(buscarTudo, 6000);
    return () => clearInterval(intervalo);
  }, [buscarTudo]);

  const cancelar = async (corrida) => {
    if (encerrada(corrida.status)) return;
    const daFila = normal(corrida.status) === 'aguardando motorista';
    const confirmou = await confirmar({ titulo: daFila ? 'Tirar da fila?' : 'Cancelar corrida?', mensagem: corrida.passageiro || 'Corrida por áudio', textoConfirmar: daFila ? 'Tirar da fila' : 'Cancelar corrida', textoCancelar: 'Voltar', tipo: 'perigo' });
    if (!confirmou) return;
    setCancelando(corrida.id);
    try {
      const resposta = await apiFetch(`/api/Corrida/cancelar/${corrida.id}`, { method: 'POST' });
      if (!resposta.ok) { mostrarErro(await mensagemDeErro(resposta, 'Não foi possível cancelar a corrida.')); return; }
      sucesso('Corrida cancelada.'); setPagina(0); buscarTudo();
    } catch { mostrarErro('Erro de conexão ao cancelar a corrida.'); }
    finally { setCancelando(null); }
  };

  const conta = (status) => corridas.filter((c) => normal(c.status) === status).length;
  const indicadores = [
    ['Online', resumo?.online ?? resumo?.ativos ?? frota.filter((m) => m.online).length],
    ['Frota', resumo?.totalMotoristas ?? frota.length],
    ['Corridas', corridas.length],
    ['Em andamento', conta('em andamento')],
    ['Na fila', conta('aguardando motorista')],
    ['Concluídas', conta('concluida')],
    ['Canceladas', conta('cancelada')],
  ];
  const filtradas = useMemo(() => corridas.filter((c) => filtro === 'Todas' || rotuloStatus(c.status) === filtro), [corridas, filtro]);
  const paginas = Math.max(1, Math.ceil(filtradas.length / POR_PAGINA));
  const atual = Math.min(pagina, paginas - 1);
  const lista = filtradas.slice(atual * POR_PAGINA, atual * POR_PAGINA + POR_PAGINA);

  return (
    <>
      <Navbar />
      <main className="wide general">
        <div className="between title">
          <h1>Operação</h1>
          <label className="date">Data das corridas<input type="date" aria-label="Data das corridas" id="date" value={data} max={hojeParaInput()} onChange={(e) => { if (e.target.value) { setData(e.target.value); setPagina(0); } }} /></label>
        </div>
        <div className="runstats ops">{indicadores.map(([texto, n]) => <div key={texto}><strong>{n}</strong>{texto}</div>)}</div>
        <div className={`columns ${essencial ? 'noTrips' : ''}`}>
          {!essencial && (
            <section>
              <div className="between sub">
                <h2>Corridas</h2>
                <select id="status" aria-label="Status das corridas" value={filtro} onChange={(e) => { setFiltro(e.target.value); setPagina(0); }}>{FILTROS.map((f) => <option key={f}>{f}</option>)}</select>
              </div>
              {lista.length === 0 ? <Vazio>Nenhuma corrida para este filtro.</Vazio> : (
                <>
                  <table className="trips">
                    <thead><tr><th>Passageiro</th><th>Trajeto</th><th>Valor</th><th>Motorista</th><th>Status</th><th><span className="sr-only">Ações</span></th></tr></thead>
                    <tbody>
                      {lista.map((c) => (
                        <tr key={c.id}>
                          <td><b>{c.passageiro || 'Sem nome'}</b></td>
                          <td>{c.audioId ? <AudioCorrida audioId={c.audioId} rotulo="Endereço no áudio" /> : <div className="shortway"><span>{c.busca}</span><span>{c.destino}</span></div>}</td>
                          <td>{moeda(c.valor)}</td>
                          <td>{c.motorista && !/^Buscando/.test(c.motorista) ? c.motorista : '—'}</td>
                          <td><span className={`sTag ${classeStatus(c.status)}`}>{rotuloStatus(c.status)}</span></td>
                          <td>{!encerrada(c.status) && <BotaoIcone icone="close" rotulo={`${normal(c.status) === 'aguardando motorista' ? 'Tirar da fila a corrida' : 'Cancelar corrida'} de ${c.passageiro || 'áudio'}`} disabled={cancelando === c.id} onClick={() => cancelar(c)} />}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="between pages">
                    <small>{atual * POR_PAGINA + 1} a {atual * POR_PAGINA + lista.length} de {filtradas.length} corridas</small>
                    <div>
                      {atual > 0 && <button type="button" className="wrbtn cursor-interaction" onClick={() => setPagina(atual - 1)}><Icone nome="back" tam={16} />Anteriores</button>}
                      {atual < paginas - 1 && <button type="button" className="wrbtn cursor-interaction" onClick={() => setPagina(atual + 1)}>Próximas<Icone nome="arrow" tam={16} /></button>}
                    </div>
                  </div>
                </>
              )}
            </section>
          )}
          <NotificarMotoristas frota={frota} />
        </div>
      </main>
    </>
  );
}
