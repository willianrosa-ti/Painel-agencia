import { corridasNaFila, distribuirMarcadores, htmlMarcador } from './mapaMotoristas';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as signalR from '@microsoft/signalr';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import Navbar from '../../Components/Navbar';
import AudioCorrida from '../../Components/AudioCorrida';
import { useFeedback } from '../../Components/Feedback/useFeedback';
import { DURACAO_MAXIMA_MS, enviarAudio, formatarDuracao } from '../../Services/audio';
import { useGravacao } from '../../Services/useGravacao';
import { useRadio } from '../../Services/radioContext';
import { usePlano } from '../../Services/plano';
import { API_BASE, apiFetch, mensagemDeErro, tokenAgencia } from '../../Services/api';
import { BotaoIcone, Campo, Dialogo, Disponibilidade, Icone, Item, Segmentos, Vazio } from '../../wr/ui';
import { dataApi, moeda } from '../../wr/formatos';

const CENTRO_PADRAO = [-22.9782, -49.8718];
const OSRM_ROUTE_URL = 'https://router.project-osrm.org/route/v1/driving';
const LIMITE_ALERTA = 300;
const ALERTA_PADRAO = 'Solicite o retorno da agência pelo rádio.';

function obterPontoCoordenada(latitudeValor, longitudeValor) {
  const numero = (v) => (v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);
  const latitude = numero(latitudeValor), longitude = numero(longitudeValor);
  if (latitude === null || longitude === null || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;
  return [latitude, longitude];
}
// No mapa ficam só as motos online (livres e em corrida); quem está sem sinal ou desligou o app sai do mapa.
const apareceNoMapa = (m) => m?.statusMapa !== 'offline' && Boolean(obterPontoCoordenada(m?.latitude, m?.longitude));

function normalizarMotorista(dados) {
  const id = dados?.id ?? dados?.motoristaId;
  if (!id) return null;
  return {
    id,
    nome: dados.nome || 'Motorista',
    telefone: dados.telefone || '',
    placaMoto: dados.placaMoto || '',
    latitude: dados.latitude,
    longitude: dados.longitude,
    online: Boolean(dados.online),
    suspenso: Boolean(dados.suspenso),
    ultimaAtividade: dados.ultimaAtividade,
    emCorrida: Boolean(dados.emCorrida),
    etapaCorrida: dados.etapaCorrida || 'Busca',
    corridaAtivaBusca: dados.corridaAtivaBusca || '',
    corridaAtivaDestino: dados.corridaAtivaDestino || '',
    corridaAtivaLatitudeBusca: dados.corridaAtivaLatitudeBusca ?? null,
    corridaAtivaLongitudeBusca: dados.corridaAtivaLongitudeBusca ?? null,
    corridaAtivaLatitudeDestino: dados.corridaAtivaLatitudeDestino ?? null,
    corridaAtivaLongitudeDestino: dados.corridaAtivaLongitudeDestino ?? null,
    corridaAtivaAudioId: dados.corridaAtivaAudioId ?? null,
    statusMapa: dados.statusMapa || (dados.emCorrida ? 'em_corrida' : dados.online ? 'livre' : 'offline'),
  };
}

function atualizarMotoristaNaLista(lista, dados) {
  const novo = normalizarMotorista(dados);
  if (!novo) return lista;
  const indice = lista.findIndex((m) => String(m.id) === String(novo.id));
  if (indice === -1) return [...lista, novo].sort((a, b) => a.nome.localeCompare(b.nome));
  const copia = [...lista];
  copia[indice] = { ...copia[indice], ...novo };
  return copia;
}

async function buscarLinhaRota(origem, destino, signal) {
  const resposta = await fetch(`${OSRM_ROUTE_URL}/${origem[1]},${origem[0]};${destino[1]},${destino[0]}?overview=full&geometries=geojson`, { signal });
  if (!resposta.ok) throw new Error('Falha ao buscar rota.');
  const coordenadas = (await resposta.json())?.routes?.[0]?.geometry?.coordinates;
  if (!Array.isArray(coordenadas) || coordenadas.length < 2) throw new Error('Rota sem coordenadas.');
  return coordenadas.map(([longitude, latitude]) => obterPontoCoordenada(latitude, longitude)).filter(Boolean);
}

const FORMULARIO_VAZIO = { passageiro: '', telefone: '', embarque: '', destino: '' };

export default function Monitoramento() {
  const { chamar, alertar, retornos } = useRadio();
  const { essencial } = usePlano();
  const navegar = useNavigate();
  const { sucesso, erro: mostrarErro, aviso, confirmar } = useFeedback();

  const mapaContainerRef = useRef(null), mapaRef = useRef(null), marcadoresRef = useRef(new Map());
  const rotaLayerRef = useRef(null), rotaAbortRef = useRef(null), separacaoRef = useRef(null), centralizouRef = useRef(false);
  const [zoomMapa, setZoomMapa] = useState(0);

  const [motoristas, setMotoristas] = useState([]);
  // Corridas que esperam o motorista terminar a atual (de todos os motoristas, da mais antiga para a mais nova).
  const [naFila, setNaFila] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [aoVivo, setAoVivo] = useState(false);
  const [selecionadoId, setSelecionadoId] = useState(null);
  const [cidade, setCidade] = useState('');
  const [busca, setBusca] = useState('');
  const [dialogo, setDialogo] = useState(null); // 'dados' | 'alerta'
  const [textoAlerta, setTextoAlerta] = useState(ALERTA_PADRAO);
  const [enviandoAlerta, setEnviandoAlerta] = useState(false);

  // Nova corrida: áudio é o modo padrão; o texto fica como alternativa.
  const [porAudio, setPorAudio] = useState(true);
  const [form, setForm] = useState(FORMULARIO_VAZIO);
  const [valorEscolhido, setValorEscolhido] = useState(12);
  const [valorOutro, setValorOutro] = useState('');
  const [gravacao, setGravacao] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const { gravando, tempo, comecar, parar, cancelar } = useGravacao();

  const selecionado = useMemo(() => motoristas.find((m) => String(m.id) === String(selecionadoId)), [motoristas, selecionadoId]);
  const pedindo = useMemo(() => new Set(retornos.map((r) => String(r.motoristaId))), [retornos]);
  const valor = valorEscolhido === 'outro' ? Number(String(valorOutro).replace(',', '.')) : valorEscolhido;
  const resumo = useMemo(() => motoristas.reduce((acc, m) => {
    if (m.statusMapa === 'livre') acc.livres += 1;
    if (m.statusMapa === 'em_corrida') acc.emCorrida += 1;
    if (m.statusMapa === 'offline') acc.semSinal += 1;
    if (apareceNoMapa(m)) acc.comGps += 1;
    return acc;
  }, { livres: 0, emCorrida: 0, semSinal: 0, comGps: 0 }), [motoristas]);

  const buscarMotoristas = useCallback(async () => {
    if (!tokenAgencia()) { navegar('/login'); return; }
    try {
      const resposta = await apiFetch('/api/Monitoramento/motoristas');
      if (!resposta.ok) { if (resposta.status !== 401) mostrarErro(await mensagemDeErro(resposta, 'Não foi possível carregar o monitoramento.')); return; }
      const dados = await resposta.json();
      setMotoristas(Array.isArray(dados.motoristas) ? dados.motoristas.map(normalizarMotorista).filter(Boolean) : []);
      setCidade(dados.agencia?.cidadeBase ? `${dados.agencia.cidadeBase}, ${dados.agencia.estadoBase || ''}`.replace(/, $/, '') : '');
    } catch { mostrarErro('Erro de conexão ao carregar o monitoramento.'); }
    finally { setCarregando(false); }
    // A fila de cada motorista vem das corridas de hoje; se a consulta falhar, a próxima atualiza.
    try {
      const resposta = await apiFetch('/api/Corrida/listar-hoje');
      if (resposta.ok) setNaFila(corridasNaFila(await resposta.json()));
    } catch { /* sem conexão */ }
  }, [mostrarErro, navegar]);

  useEffect(() => {
    buscarMotoristas();
    const intervalo = setInterval(buscarMotoristas, 15000);
    return () => clearInterval(intervalo);
  }, [buscarMotoristas]);

  useEffect(() => {
    const agenciaId = localStorage.getItem('idAgencia');
    if (!tokenAgencia() || !agenciaId) return undefined;
    const conexao = new signalR.HubConnectionBuilder().withUrl(`${API_BASE}/hub-corridas`, { accessTokenFactory: () => tokenAgencia() }).withAutomaticReconnect().build();
    conexao.onreconnecting(() => setAoVivo(false));
    conexao.onreconnected(async () => { setAoVivo(true); await conexao.invoke('EntrarNoGrupoAgencia', agenciaId); buscarMotoristas(); });
    conexao.onclose(() => setAoVivo(false));
    conexao.on('MotoristaMonitoramentoAtualizado', (payload) => setMotoristas((lista) => atualizarMotoristaNaLista(lista, payload)));
    // Posição em tempo real (o servidor só grava no banco de minuto em minuto).
    conexao.on('MotoristaPosicao', (p) => setMotoristas((lista) => lista.map((m) => String(m.id) === String(p.motoristaId)
      ? { ...m, latitude: p.latitude, longitude: p.longitude, ultimaAtividade: p.ultimaAtividade } : m)));
    ['AtualizarMonitoramento', 'AtualizarCorridas', 'StatusMotoristaAtualizado'].forEach((evento) => conexao.on(evento, () => buscarMotoristas()));
    conexao.start().then(async () => { setAoVivo(true); await conexao.invoke('EntrarNoGrupoAgencia', agenciaId); }).catch(() => setAoVivo(false));
    return () => { conexao.stop(); };
  }, [buscarMotoristas]);

  useEffect(() => {
    if (!mapaContainerRef.current || mapaRef.current) return undefined;
    const mapa = L.map(mapaContainerRef.current, { center: CENTRO_PADRAO, zoom: 14, zoomControl: false });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(mapa);
    mapaRef.current = mapa;
    mapa.on('zoomend', () => setZoomMapa((n) => n + 1));
    const marcadores = marcadoresRef.current;
    const ajustar = () => mapa.invalidateSize();
    const primeiro = window.setTimeout(ajustar, 100);
    window.addEventListener('resize', ajustar);
    return () => { window.clearTimeout(primeiro); window.removeEventListener('resize', ajustar); marcadores.clear(); mapa.remove(); mapaRef.current = null; };
  }, []);

  const centralizar = useCallback(() => {
    const mapa = mapaRef.current;
    if (!mapa) return;
    const pontos = motoristas.filter(apareceNoMapa).map((m) => [Number(m.latitude), Number(m.longitude)]);
    if (pontos.length === 0) mapa.setView(CENTRO_PADRAO, 14);
    else mapa.fitBounds(L.latLngBounds(pontos), { padding: [56, 56], maxZoom: 15 });
  }, [motoristas]);
  // Primeira carga: enquadra a frota online uma vez (depois o mapa fica onde o operador deixou).
  useEffect(() => {
    if (centralizouRef.current || !motoristas.some(apareceNoMapa)) return;
    centralizouRef.current = true;
    centralizar();
  }, [motoristas, centralizar]);

  useEffect(() => {
    const mapa = mapaRef.current;
    if (!mapa) return;
    const idsAtuais = new Set();
    if (separacaoRef.current) separacaoRef.current.removeFrom(mapa);
    const pernas = L.layerGroup().addTo(mapa);
    separacaoRef.current = pernas;
    const visiveis = motoristas.filter(apareceNoMapa);
    const pontos = visiveis.map((m) => { const p = mapa.latLngToLayerPoint([Number(m.latitude), Number(m.longitude)]); return { id: String(m.id), x: p.x, y: p.y }; });
    const posicoes = new Map(distribuirMarcadores(pontos, 50).map((p) => [p.id, p]));
    visiveis.forEach((m) => {
      const id = String(m.id), latitude = Number(m.latitude), longitude = Number(m.longitude);
      idsAtuais.add(id);
      const atual = String(selecionadoId) === id;
      const icone = L.divIcon({ className: 'wr-marcador', iconSize: [46, 46], iconAnchor: [23, 23],
        html: htmlMarcador({ nome: m.nome, emCorrida: m.statusMapa === 'em_corrida', selecionado: atual, pedindo: pedindo.has(id) }) });
      const ponto = posicoes.get(id);
      const posicao = ponto ? mapa.layerPointToLatLng([ponto.x, ponto.y]) : L.latLng(latitude, longitude);
      if (ponto?.deslocado) L.polyline([[latitude, longitude], posicao], { color: '#56565f', weight: 1.5, opacity: 0.6, interactive: false, dashArray: '3 4' }).addTo(pernas);
      let marcador = marcadoresRef.current.get(id);
      if (marcador) { marcador.setLatLng(posicao); marcador.setIcon(icone); marcador.off('click'); }
      else { marcador = L.marker(posicao, { icon: icone, title: m.nome, keyboard: true }).addTo(mapa); marcadoresRef.current.set(id, marcador); }
      marcador.setZIndexOffset(atual ? 1000 : pedindo.has(id) ? 500 : 0);
      marcador.on('click', () => setSelecionadoId(m.id));
    });
    marcadoresRef.current.forEach((marcador, id) => { if (!idsAtuais.has(id)) { marcador.removeFrom(mapa); marcadoresRef.current.delete(id); } });
  }, [motoristas, zoomMapa, selecionadoId, pedindo]);

  // Rota da corrida do motorista selecionado (embarque e destino), quando a corrida tem endereço localizado.
  useEffect(() => {
    const mapa = mapaRef.current;
    if (!mapa) return undefined;
    rotaAbortRef.current?.abort(); rotaAbortRef.current = null;
    if (rotaLayerRef.current) { rotaLayerRef.current.removeFrom(mapa); rotaLayerRef.current = null; }
    if (essencial || !selecionado || selecionado.statusMapa !== 'em_corrida') return undefined;
    const pontoBusca = obterPontoCoordenada(selecionado.corridaAtivaLatitudeBusca, selecionado.corridaAtivaLongitudeBusca);
    const pontoDestino = obterPontoCoordenada(selecionado.corridaAtivaLatitudeDestino, selecionado.corridaAtivaLongitudeDestino);
    const pontoMoto = obterPontoCoordenada(selecionado.latitude, selecionado.longitude);
    if (!pontoBusca || !pontoDestino) return undefined;
    const camada = L.featureGroup().addTo(mapa), controlador = new AbortController();
    rotaLayerRef.current = camada; rotaAbortRef.current = controlador;
    const marcar = (ponto, cor, titulo) => L.circleMarker(ponto, { radius: 7, color: '#ffffff', weight: 3, fillColor: cor, fillOpacity: 1 }).bindTooltip(titulo, { direction: 'top' }).addTo(camada);
    marcar(pontoBusca, '#141416', 'Embarque'); marcar(pontoDestino, '#141416', 'Destino');
    const emBusca = selecionado.etapaCorrida !== 'Destino';
    const desenhar = async (origem, destino, estilo) => {
      let pontos, aproximada = false;
      try { pontos = await buscarLinhaRota(origem, destino, controlador.signal); }
      catch { if (controlador.signal.aborted) return; pontos = [origem, destino]; aproximada = true; }
      if (rotaLayerRef.current !== camada || controlador.signal.aborted) return;
      L.polyline(pontos, { weight: 5, opacity: 0.92, lineCap: 'round', lineJoin: 'round', ...estilo, dashArray: aproximada ? '6 8' : estilo.dashArray })
        .bindTooltip(aproximada ? 'Rota aproximada: serviço de rotas indisponível' : estilo.titulo).addTo(camada);
    };
    if (emBusca && pontoMoto) desenhar(pontoMoto, pontoBusca, { color: '#141416', dashArray: '2 10', titulo: 'Até o embarque' });
    desenhar(!emBusca && pontoMoto ? pontoMoto : pontoBusca, pontoDestino, { color: '#141416', titulo: 'Trajeto ao destino' });
    return () => { controlador.abort(); if (rotaLayerRef.current === camada) { camada.removeFrom(mapa); rotaLayerRef.current = null; } };
  }, [selecionado, essencial]);

  useEffect(() => {
    if (selecionadoId && !motoristas.some((m) => String(m.id) === String(selecionadoId))) setSelecionadoId(null);
  }, [motoristas, selecionadoId]);
  // Trocar de motorista descarta a gravação em andamento e o áudio já gravado para o anterior.
  useEffect(() => { cancelar(); setGravacao(null); }, [selecionadoId, cancelar]);
  useEffect(() => {
    if (!gravando || tempo < DURACAO_MAXIMA_MS) return;
    parar().then(setGravacao).catch((e) => mostrarErro(e.message));
  }, [gravando, tempo, parar, mostrarErro]);

  const selecionar = (m) => {
    setSelecionadoId(m.id); setBusca('');
    const ponto = obterPontoCoordenada(m.latitude, m.longitude);
    if (ponto && m.statusMapa !== 'offline') mapaRef.current?.setView(ponto, Math.max(mapaRef.current.getZoom(), 15));
  };
  const escolherLivre = () => {
    const livre = motoristas.find((m) => m.statusMapa === 'livre');
    if (!livre) { aviso('Nenhuma moto livre no mapa.'); return; }
    selecionar(livre);
  };
  const alternarGravacao = async () => {
    try { if (gravando) setGravacao(await parar()); else await comecar(); }
    catch (e) { mostrarErro(e.message || 'Não foi possível gravar o áudio.'); }
  };

  const tirarDaFila = async (corrida) => {
    const confirmou = await confirmar({ titulo: 'Tirar da fila?', mensagem: corrida.passageiro || 'Corrida por áudio', textoConfirmar: 'Tirar da fila', textoCancelar: 'Voltar', tipo: 'perigo' });
    if (!confirmou) return;
    try {
      const resposta = await apiFetch(`/api/Corrida/cancelar/${corrida.id}`, { method: 'POST' });
      if (!resposta.ok) { mostrarErro(await mensagemDeErro(resposta, 'Não foi possível tirar a corrida da fila.')); return; }
      sucesso('Corrida tirada da fila.'); buscarMotoristas();
    } catch { mostrarErro('Erro de conexão ao tirar a corrida da fila.'); }
  };

  const despachar = async (evento) => {
    evento.preventDefault();
    if (essencial || !selecionado || enviando) return;
    // Moto livre: a corrida começa agora. Moto em corrida: entra na fila dela e começa quando a atual terminar.
    const paraFila = selecionado.emCorrida;
    if (selecionado.suspenso || (!paraFila && selecionado.statusMapa !== 'livre')) { aviso('Escolha uma moto online.'); return; }
    if (!porAudio && (!form.passageiro.trim() || !form.telefone.trim() || !form.embarque.trim() || !form.destino.trim())) { aviso('Confira os dados do passageiro e o trajeto.'); return; }
    if (!Number.isFinite(valor) || valor <= 0) { aviso('Confira o valor da corrida.'); return; }
    if (porAudio && !gravacao) { aviso('Grave o endereço antes de despachar.'); return; }
    setEnviando(true);
    try {
      // O áudio da corrida é uma gravação enviada junto com o despacho; não abre o canal de rádio.
      const audio = porAudio ? await enviarAudio(gravacao, selecionado.id) : null;
      const resposta = await apiFetch('/api/Corrida/nova', { method: 'POST', body: JSON.stringify(porAudio
        ? { audioId: audio.id, nomePassageiro: form.passageiro.trim() || null, valorDaCorrida: valor, motoristaExclusivoId: Number(selecionado.id) }
        : { telefonePassageiro: form.telefone.trim(), nomePassageiro: form.passageiro.trim(), enderecoBusca: form.embarque.trim(), enderecoDestino: form.destino.trim(), valorDaCorrida: valor, motoristaExclusivoId: Number(selecionado.id) }) });
      if (!resposta.ok) { mostrarErro(await mensagemDeErro(resposta, 'Não foi possível despachar a corrida.')); return; }
      sucesso(`${porAudio ? 'Áudio' : 'Texto'} • ${moeda(valor)}`, paraFila ? `Corrida na fila de ${selecionado.nome}` : `Corrida direcionada para ${selecionado.nome}`);
      setForm(FORMULARIO_VAZIO); setGravacao(null); setValorEscolhido(12); setValorOutro('');
      buscarMotoristas();
    } catch (e) { mostrarErro(porAudio && e?.message ? e.message : 'Erro de conexão ao despachar a corrida.'); }
    finally { setEnviando(false); }
  };

  const enviarAlerta = async (evento) => {
    evento.preventDefault();
    const texto = textoAlerta.trim();
    if (!texto || texto.length > LIMITE_ALERTA || !selecionado) return;
    setEnviandoAlerta(true);
    try {
      // O texto aparece sobre qualquer tela do app do motorista; o bipe de alerta toca junto.
      const resposta = await apiFetch('/api/Avisos', { method: 'POST', body: JSON.stringify({ texto, todos: false, motoristaIds: [Number(selecionado.id)] }) });
      if (!resposta.ok) { mostrarErro(await mensagemDeErro(resposta, 'Não foi possível enviar o alerta.')); return; }
      alertar('Motorista', Number(selecionado.id)).catch(() => {});
      setDialogo(null); setTextoAlerta(ALERTA_PADRAO); sucesso(`Alerta enviado para ${selecionado.nome}.`);
    } catch { mostrarErro('Erro de conexão ao enviar o alerta.'); }
    finally { setEnviandoAlerta(false); }
  };

  const termo = busca.trim().toLowerCase();
  const encontrados = termo ? motoristas.filter((m) => m.statusMapa !== 'offline' && `${m.nome} ${m.placaMoto}`.toLowerCase().includes(termo)) : [];
  const online = selecionado ? selecionado.statusMapa !== 'offline' : false;
  const filaDoSelecionado = selecionado ? naFila.filter((c) => String(c.motoristaExclusivoId) === String(selecionado.id)) : [];
  const abrirAlerta = () => { if (!online) { aviso('Motorista offline.'); return; } setTextoAlerta(ALERTA_PADRAO); setDialogo('alerta'); };
  const abrirRadio = () => { setDialogo(null); chamar('Motorista', selecionado.id); };

  return (
    <>
      <Navbar />
      <main className="wide monitor">
        <div className="between title">
          <div>
            <h1>Monitoramento</h1>
            <div className="town"><Icone nome="pin" tam={15} /> {cidade || 'Cidade base'} <i /> <b className={aoVivo ? 'aoVivo' : ''}><Icone nome="live" tam={15} />{aoVivo ? 'Ao vivo' : 'Atualizando'}</b></div>
          </div>
          <div className="metrics">
            <div><strong className="green">{resumo.livres}</strong><span>Livres</span></div>
            <div><strong className="red">{resumo.emCorrida}</strong><span>Em corrida</span></div>
            <div><strong>{resumo.semSinal}</strong><span>Sem sinal</span></div>
            <div><strong>{resumo.comGps}</strong><span>Com GPS</span></div>
          </div>
        </div>

        <div className="workspace">
          <section className="atlas" aria-label="Mapa da frota">
            <div ref={mapaContainerRef} className="mapaReal" />
            {carregando && <p className="mapaAviso">Carregando o mapa da frota…</p>}
            {!carregando && resumo.comGps === 0 && <p className="mapaAviso">Nenhuma moto online no mapa.</p>}
            <div className="finder">
              <Icone nome="search" tam={19} />
              <input type="search" id="find" placeholder="Buscar motorista ou placa" aria-label="Buscar motorista ou placa" autoComplete="off" value={busca} onChange={(e) => setBusca(e.target.value)} />
              <div id="matches" hidden={!termo}>
                {encontrados.length === 0 ? <Vazio>Nenhum motorista online.</Vazio> : encontrados.map((m) => (
                  <button key={m.id} type="button" className="match cursor-interaction" onClick={() => selecionar(m)}>{m.nome}<Disponibilidade online emCorrida={m.emCorrida} /></button>
                ))}
              </div>
            </div>
            <div className="control">
              <BotaoIcone icone="aim" rotulo="Centralizar mapa" onClick={centralizar} />
              <BotaoIcone icone="rotate" rotulo="Atualizar mapa" onClick={() => { buscarMotoristas(); mapaRef.current?.invalidateSize(); }} />
            </div>
            <div className="control zoom">
              <BotaoIcone icone="plus" rotulo="Ampliar mapa" onClick={() => mapaRef.current?.zoomIn()} />
              <BotaoIcone icone="minus" rotulo="Reduzir mapa" onClick={() => mapaRef.current?.zoomOut()} />
            </div>
            <div className="legend">
              <span className="free"><Icone nome="bike" tam={19} /> Livre</span>
              <span className="ongoing"><Icone nome="bike" tam={19} /> Em corrida</span>
            </div>
          </section>

          <aside className="dispatch">
            {!selecionado ? <Vazio>Selecione uma moto no mapa para ver o motorista, falar no rádio ou enviar um alerta.</Vazio> : (
              <>
                <div className="between who">
                  <div>
                    <div className="name"><h2>{selecionado.nome}</h2><Disponibilidade online={online} emCorrida={selecionado.emCorrida} suspenso={selecionado.suspenso} />{filaDoSelecionado.length > 0 && <span className="sTag sFila">+{filaDoSelecionado.length} na fila</span>}</div>
                    <button type="button" className="link cursor-interaction" onClick={() => setDialogo('dados')}>{selecionado.placaMoto || 'Sem placa'}<span>Ver dados</span></button>
                  </div>
                  <div className="floats">
                    <BotaoIcone icone="radio" rotulo={`Rádio com ${selecionado.nome}`} disabled={!online} onClick={abrirRadio} />
                    <BotaoIcone icone="bell" rotulo={`Enviar alerta para ${selecionado.nome}`} classe="urgent" onClick={abrirAlerta} />
                  </div>
                </div>
                <div id="callback">
                  {pedindo.has(String(selecionado.id)) && (
                    <button type="button" className="wrbtn returnBtn cursor-interaction" onClick={abrirRadio}><Icone nome="radio" tam={17} />Retornar solicitação</button>
                  )}
                </div>

                {essencial ? (
                  <div className="radioOnly">
                    <Icone nome="radio" tam={56} />
                    <h2>Rádio individual</h2>
                    <p>{[selecionado.nome, selecionado.telefone].filter(Boolean).join(' • ')}</p>
                    <button type="button" className="wrbtn black cursor-interaction" disabled={!online} onClick={abrirRadio}>Abrir rádio</button>
                  </div>
                ) : !selecionado.emCorrida && (!online || selecionado.suspenso) ? <Vazio>Selecione uma moto online.</Vazio> : (
                  <>
                  {selecionado.emCorrida && (
                    <>
                      <div className="running">
                        <h2>Em andamento</h2>
                        <h3>{selecionado.etapaCorrida === 'Destino' ? 'A caminho do destino' : 'Buscando o passageiro'}</h3>
                        {selecionado.corridaAtivaAudioId
                          ? <AudioCorrida key={selecionado.corridaAtivaAudioId} audioId={selecionado.corridaAtivaAudioId} rotulo="Endereço no áudio" />
                          : <div className="shortway"><span>{selecionado.corridaAtivaBusca || 'Embarque não informado'}</span><span>{selecionado.corridaAtivaDestino || 'Destino não informado'}</span></div>}
                        <button type="button" className="wrbtn cursor-interaction" onClick={escolherLivre}>Ver moto livre</button>
                      </div>
                      {/* Fila do motorista: o que a agência deixou para depois da corrida atual, na ordem em que vai sair. */}
                      <div className="queueBox">
                        <div className="between"><h3>Fila do motorista</h3><b className="queueCount">{filaDoSelecionado.length}</b></div>
                        {filaDoSelecionado.length === 0 ? <small>Nenhuma corrida na fila. A próxima que você despachar começa quando esta terminar.</small> : filaDoSelecionado.map((c, i) => (
                          <div className="queueItem" key={c.id}>
                            <span className="pos">{i + 1}</span>
                            <div>
                              <b>{c.passageiro || (c.audioId ? 'Corrida por áudio' : 'Passageiro')} • {moeda(c.valor)}</b>
                              <small>{c.audioId ? 'Endereço no áudio' : `${c.busca} → ${c.destino}`}</small>
                            </div>
                            <BotaoIcone icone="close" rotulo={`Tirar da fila a corrida de ${c.passageiro || 'áudio'}`} onClick={() => tirarDaFila(c)} />
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                  <form id="sendRide" onSubmit={despachar}>
                    <div className="between rowtitle">
                      <h2>{selecionado.emCorrida ? 'Próxima corrida' : 'Nova corrida'}</h2>
                      <Segmentos rotulo="Como enviar a corrida" valor={porAudio ? 'audio' : 'texto'} onChange={(v) => setPorAudio(v === 'audio')}
                        opcoes={[['audio', <><Icone nome="mic" tam={15} />Áudio</>], ['texto', <><Icone nome="edit" tam={15} />Texto</>]]} />
                    </div>
                    {porAudio ? (
                      <>
                        <div className="soundPanel">
                          {gravacao ? <AudioCorrida blob={gravacao.blob} rotulo="Áudio da corrida" duracaoMs={gravacao.duracaoMs} /> : (
                            <button type="button" className="recordBtn cursor-interaction" onClick={alternarGravacao} disabled={enviando}>
                              <Icone nome="mic" tam={29} />
                              <b>{gravando ? 'Finalizar gravação' : 'Gravar áudio'}</b>
                              <small>{gravando ? `${formatarDuracao(tempo)} • máx. ${formatarDuracao(DURACAO_MAXIMA_MS)}` : 'Fale o embarque e o destino'}</small>
                            </button>
                          )}
                          {gravacao && <button type="button" className="link cursor-interaction" onClick={() => setGravacao(null)} disabled={enviando}>Gravar novamente</button>}
                        </div>
                        <Campo rotulo="Passageiro (opcional)" name="p" maxLength={50} value={form.passageiro} onChange={(e) => setForm({ ...form, passageiro: e.target.value })} />
                      </>
                    ) : (
                      <>
                        <div className="two">
                          <Campo rotulo="Passageiro" name="p" required maxLength={50} value={form.passageiro} onChange={(e) => setForm({ ...form, passageiro: e.target.value })} />
                          <Campo rotulo="Telefone" name="t" type="tel" inputMode="tel" required maxLength={17} value={form.telefone} onChange={(e) => setForm({ ...form, telefone: e.target.value })} />
                        </div>
                        <div className="addr">
                          <Campo rotulo="Embarque" name="b" required maxLength={110} value={form.embarque} onChange={(e) => setForm({ ...form, embarque: e.target.value })} />
                          <Campo rotulo="Destino" name="d" required maxLength={110} value={form.destino} onChange={(e) => setForm({ ...form, destino: e.target.value })} />
                        </div>
                      </>
                    )}
                    <div className="price">
                      <span>Valor da corrida</span>
                      <Segmentos rotulo="Valor da corrida" valor={valorEscolhido} onChange={setValorEscolhido} opcoes={[[7, moeda(7)], [12, moeda(12)], ['outro', 'Outro']]} />
                      {valorEscolhido === 'outro' && <Campo rotulo="Valor em reais" name="v" inputMode="decimal" required maxLength={8} placeholder="0,00" value={valorOutro} onChange={(e) => setValorOutro(e.target.value.replace(/[^\d,.]/g, ''))} />}
                    </div>
                    <button className="wrbtn black submit cursor-interaction" type="submit" disabled={enviando || gravando}>
                      <Icone nome={selecionado.emCorrida ? 'plus' : 'send'} tam={18} /><span>{enviando ? (selecionado.emCorrida ? 'Colocando na fila…' : 'Despachando…') : selecionado.emCorrida ? 'Colocar na fila' : porAudio ? 'Despachar áudio' : 'Despachar texto'}</span>
                      <strong id="fare">{Number.isFinite(valor) && valor > 0 ? moeda(valor) : '—'}</strong>
                    </button>
                  </form>
                  </>
                )}
              </>
            )}
          </aside>
        </div>
      </main>

      {dialogo === 'dados' && selecionado && (
        <Dialogo titulo={selecionado.nome} onFechar={() => setDialogo(null)}>
          <p>{[selecionado.placaMoto, selecionado.telefone].filter(Boolean).join(' • ') || 'Sem placa e telefone no cadastro'}</p>
          <small>Última atualização: {selecionado.ultimaAtividade ? dataApi(selecionado.ultimaAtividade).toLocaleString('pt-BR') : 'sem registro'}</small>
          <Item icone="radio" onClick={abrirRadio}>Abrir rádio</Item>
          <Item icone="bell" onClick={abrirAlerta}>Enviar alerta</Item>
        </Dialogo>
      )}
      {dialogo === 'alerta' && selecionado && (
        <Dialogo titulo={`Alerta para ${selecionado.nome}`} onFechar={() => setDialogo(null)}>
          <form id="urgent" onSubmit={enviarAlerta}>
            <label className="input">Aparece sobre a tela do motorista
              <textarea required maxLength={LIMITE_ALERTA} name="text" rows={3} value={textoAlerta} onChange={(e) => setTextoAlerta(e.target.value)} />
            </label>
            <small aria-live="polite">{textoAlerta.length}/{LIMITE_ALERTA} • O alerta expira em 24 horas.</small>
            <button type="submit" className="wrbtn black cursor-interaction" disabled={enviandoAlerta}><Icone nome="bell" tam={18} />{enviandoAlerta ? 'Enviando…' : 'Enviar alerta'}</button>
          </form>
        </Dialogo>
      )}
    </>
  );
}
