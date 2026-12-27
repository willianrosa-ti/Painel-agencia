import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useFeedback } from '../../Components/Feedback/useFeedback';
import { API_BASE } from '../../Services/api';
import { PLANOS, planoDoCadastro } from '../../Services/plano';
import { useTema } from '../../wr/temaContext';
import { BotaoIcone, Campo, Dialogo, Icone, Item, Marca, Segmentos, Vazio } from '../../wr/ui';
import { moeda } from '../../wr/formatos';
import { CAMPOS_CUSTO, CUSTOS_PADRAO, calcularCustos } from './custosPro';

// Controle da WR Sistemas: cadastro das agências e dos planos, visão geral, versões dos apps e custos do Pro.
// O acesso é pela chave administrativa; cada pedido à API leva a chave e nada aqui usa a sessão de uma agência.
const ADMIN_KEY_STORAGE = 'milLinAdminKey';
const ADMIN_SESSION_KEY_STORAGE = 'milLinAdminSessionKey';
const ABAS = [['agencias', 'Agências'], ['visao-geral', 'Visão geral'], ['atualizacoes', 'Atualizações'], ['custos', 'Custos Pro'], ['ajustes', 'Ajustes']];
const PRODUTOS = { 'painel-agencia': 'Agência', 'app-motorista': 'Motorista' };

const dataParaInput = (valor) => { if (!valor) return ''; const d = new Date(valor); return Number.isNaN(d.getTime()) ? String(valor).slice(0, 10) : d.toISOString().slice(0, 10); };
const dataCurta = (valor) => { const d = new Date(valor); return !valor || Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('pt-BR'); };
function ultimaAtividade(valor) {
  const d = new Date(valor);
  if (!valor || Number.isNaN(d.getTime())) return 'Sem atividade';
  const minutos = Math.floor((Date.now() - d.getTime()) / 60000);
  if (minutos < 1) return 'Agora';
  if (minutos < 60) return `Há ${minutos} min`;
  if (minutos < 1440) return `Há ${Math.floor(minutos / 60)} h`;
  return d.toLocaleDateString('pt-BR');
}
const suspensa = (a) => a.assinaturaAtiva === false || a.statusOperacional === 'suspensa';
const comunicacao = (a) => a.tipo === 'Comunicacao';
function textoDoPlano(a) {
  if (comunicacao(a)) return ['Comunicação', a.planoAssinatura || 'Somente rádio, áudio e texto'];
  const plano = planoDoCadastro(a.planoAssinatura);
  return [plano.rotulo, `${moeda(plano.mensalidade)}/mês${plano.sugerida ? ' sugeridos' : ''}`];
}
async function erroDaResposta(resposta) {
  const texto = await resposta.text().catch(() => '');
  try { const dados = JSON.parse(texto); return dados.mensagem || dados.detalhe || 'Erro inesperado.'; } catch { return texto || 'Erro inesperado.'; }
}

function Acesso({ chave, setChave, verificando, lembrar, setLembrar, temSalva, entrar, apagar }) {
  const navegar = useNavigate();
  return (
    <div className="login">
      <div className="intro"><Marca papel="Controle" /><Icone nome="lock" tam={82} /></div>
      <form id="login" onSubmit={(e) => { e.preventDefault(); entrar(); }}>
        <h1>Controle WR Sistemas</h1>
        <Campo rotulo="Chave administrativa" name="chave" type="password" autoComplete="off" value={chave} onChange={(e) => setChave(e.target.value)} />
        <label className="remember"><input type="checkbox" checked={lembrar} onChange={(e) => setLembrar(e.target.checked)} /> Lembrar a chave neste computador</label>
        <button type="submit" className="wrbtn black cursor-interaction" disabled={verificando}>{verificando ? 'Validando…' : 'Entrar'} <Icone nome="arrow" tam={19} /></button>
        <div className="entradas">
          {temSalva ? <button type="button" className="link cursor-interaction" onClick={apagar}>Apagar a chave salva</button> : <small>Acesso restrito à WR Sistemas</small>}
          <button type="button" className="link cursor-interaction" onClick={() => navegar('/login')}>Acesso da agência</button>
        </div>
      </form>
    </div>
  );
}

function Agencias({ agencias, salvando, salvar, suspender, reativar, excluir }) {
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState('Todas');
  const [editando, setEditando] = useState(null); // null | agência | {}
  const termo = busca.trim().toLowerCase();
  const lista = agencias.filter((a) => `${a.nome || ''} ${a.telefoneWhatsApp || ''} ${a.cidadeBase || ''} ${a.estadoBase || ''} ${textoDoPlano(a)[0]}`.toLowerCase().includes(termo)
    && (filtro === 'Todas' || suspensa(a) === (filtro === 'Suspensas')));
  const totais = [
    ['Cadastradas', agencias.length],
    ['Ativas', agencias.filter((a) => !suspensa(a)).length],
    ['Suspensas', agencias.filter(suspensa).length],
    ['Motoristas online', agencias.reduce((n, a) => n + (suspensa(a) ? 0 : Number(a.totalMotoristasOnline || 0)), 0)],
  ];
  return (
    <>
      <div className="between title">
        <h1>Agências</h1>
        <button type="button" className="wrbtn black cursor-interaction" onClick={() => setEditando({})}><Icone nome="plus" tam={18} />Nova agência</button>
      </div>
      <div className="runstats mini">{totais.map(([texto, n]) => <div key={texto}><strong>{n}</strong>{texto}</div>)}</div>
      <div className="between sub">
        <label className="searcher"><Icone nome="search" /><input id="agencySearch" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar agência" placeholder="Agência, cidade, telefone ou plano" /></label>
        <Segmentos rotulo="Situação" valor={filtro} onChange={setFiltro} opcoes={['Todas', 'Ativas', 'Suspensas'].map((t) => [t, t])} />
      </div>
      <div id="orglist">
        {lista.length === 0 ? <Vazio>Nenhuma agência encontrada.</Vazio> : lista.map((a) => {
          const [plano, preco] = textoDoPlano(a);
          return (
            <div className="orgrow" key={a.id}>
              <div><b>{a.nome}</b><small>{[a.cidadeBase && `${a.cidadeBase}, ${a.estadoBase}`, a.telefoneWhatsApp].filter(Boolean).join(' • ')}</small></div>
              <div><b>{plano}</b><small>{preco}</small></div>
              <div><b>{suspensa(a) ? 0 : a.totalMotoristasOnline || 0} de {a.totalMotoristas || 0}</b><small>Online</small></div>
              <span className={`sTag ${suspensa(a) ? 's4' : ''}`}>{suspensa(a) ? 'Suspensa' : 'Ativa'}</span>
              <div className="acoes">
                <button type="button" className="wrbtn cursor-interaction" onClick={() => setEditando(a)}>Editar</button>
                <BotaoIcone icone="lock" rotulo={suspensa(a) ? `Reativar ${a.nome}` : `Suspender ${a.nome}`} onClick={() => (suspensa(a) ? reativar(a) : suspender(a))} />
              </div>
            </div>
          );
        })}
      </div>
      {editando && <FormularioAgencia agencia={editando.id ? editando : null} salvando={salvando} fechar={() => setEditando(null)}
        salvar={async (f) => { if (await salvar(f, editando.id ? editando : null)) setEditando(null); }}
        excluir={async () => { if (await excluir(editando)) setEditando(null); }} />}
    </>
  );
}

function FormularioAgencia({ agencia, salvando, fechar, salvar, excluir }) {
  const [f, setF] = useState(() => ({
    nomeAgencia: agencia?.nome || '', telefone: agencia?.telefoneWhatsApp || '', senha: '',
    cidadeBase: agencia?.cidadeBase || '', estadoBase: agencia?.estadoBase || 'SP',
    // Conta antiga fica no plano que já tinha (texto do cadastro); a troca é sempre uma escolha feita aqui.
    planoAssinatura: agencia ? planoDoCadastro(agencia.planoAssinatura).valor : 'Avançado',
    tipoAgencia: agencia?.tipo === 'Comunicacao' ? 'Comunicacao' : 'MotoTaxi',
    assinaturaVenceEm: dataParaInput(agencia?.assinaturaVenceEm),
  }));
  const [confirmacao, setConfirmacao] = useState(null);
  const campo = (nome) => (e) => setF((atual) => ({ ...atual, [nome]: e.target.value }));
  return (
    <Dialogo titulo={agencia ? 'Dados da agência' : 'Nova agência'} onFechar={fechar}>
      <form id="orgform" onSubmit={(e) => { e.preventDefault(); salvar(f); }}>
        <Campo rotulo="Agência" name="name" maxLength={44} required value={f.nomeAgencia} onChange={campo('nomeAgencia')} />
        <div className="two">
          <Campo rotulo="Cidade" name="town" required maxLength={40} value={f.cidadeBase} onChange={campo('cidadeBase')} />
          <Campo rotulo="UF" name="uf" required maxLength={2} value={f.estadoBase} onChange={(e) => setF((a) => ({ ...a, estadoBase: e.target.value.toUpperCase() }))} />
        </div>
        <Campo rotulo="Telefone (acesso da agência)" name="phone" type="tel" required maxLength={18} value={f.telefone} onChange={campo('telefone')} />
        <Campo rotulo={agencia ? 'Nova senha (opcional)' : 'Senha inicial'} name="password" type="password" autoComplete="new-password" required={!agencia} value={f.senha} onChange={campo('senha')} />
        <label className="input">Plano
          <select name="sub" value={f.planoAssinatura} onChange={campo('planoAssinatura')}>
            {PLANOS.map((p) => <option key={p.valor} value={p.valor}>{p.rotulo} • {moeda(p.mensalidade)}{p.sugerida ? ' (sugerido)' : ''}</option>)}
          </select>
        </label>
        <label className="input">Tipo de conta
          <select value={f.tipoAgencia} onChange={campo('tipoAgencia')}>
            <option value="MotoTaxi">Moto-táxi (monitoramento, rádio e corridas conforme o plano)</option>
            <option value="Comunicacao">Somente comunicação (rádio, áudio e texto)</option>
          </select>
        </label>
        <Campo rotulo="Vencimento (opcional)" name="due" type="date" value={f.assinaturaVenceEm} onChange={campo('assinaturaVenceEm')} />
        <small>A troca de plano vale na hora no painel da agência; o app do motorista passa a segui-la no próximo acesso.</small>
        <button className="wrbtn black cursor-interaction" type="submit" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar agência'}</button>
        {agencia && confirmacao === null && <button type="button" className="link perigoso cursor-interaction" onClick={() => setConfirmacao('')}>Excluir esta agência…</button>}
        {agencia && confirmacao !== null && (
          <>
            <Campo rotulo="Excluir apaga a agência e os dados dela no servidor. Digite DELETAR para confirmar" value={confirmacao} onChange={(e) => setConfirmacao(e.target.value)} />
            <button type="button" className="wrbtn perigoso cursor-interaction" disabled={confirmacao !== 'DELETAR'} onClick={excluir}>Excluir definitivamente</button>
          </>
        )}
      </form>
    </Dialogo>
  );
}

function VisaoGeral({ agencias }) {
  const ordenadas = useMemo(() => [...agencias].sort((a, b) => Number(b.totalCorridas || 0) - Number(a.totalCorridas || 0)), [agencias]);
  const soma = (campo) => agencias.reduce((n, a) => n + Number(a[campo] || 0), 0);
  return (
    <>
      <h1>Monitoramento das agências</h1>
      <div className="runstats mini">
        {[['Agências', agencias.length], ['Motoristas', soma('totalMotoristas')], ['Online agora', agencias.reduce((n, a) => n + (suspensa(a) ? 0 : Number(a.totalMotoristasOnline || 0)), 0)], ['Corridas', soma('totalCorridas')]]
          .map(([texto, n]) => <div key={texto}><strong>{n}</strong>{texto}</div>)}
      </div>
      {ordenadas.length === 0 ? <Vazio>Nenhuma agência cadastrada.</Vazio> : ordenadas.map((a) => (
        <div className="between rank" key={a.id}>
          <div><b>{a.nome}</b><small>{[a.cidadeBase && `${a.cidadeBase}, ${a.estadoBase}`, ultimaAtividade(a.ultimaAtividade), suspensa(a) && 'Suspensa'].filter(Boolean).join(' • ')}</small></div>
          <span>{suspensa(a) ? 0 : a.totalMotoristasOnline || 0} online</span>
          <b>{a.totalCorridas || 0} corridas</b>
        </div>
      ))}
    </>
  );
}

function Atualizacoes({ pedir }) {
  const { sucesso, erro: mostrarErro, aviso } = useFeedback();
  const [versoes, setVersoes] = useState([]);
  const [editando, setEditando] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const carregar = useCallback(async () => {
    try {
      const resposta = await pedir('/api/Autenticacao/admin/atualizacoes');
      if (!resposta.ok) { mostrarErro(await erroDaResposta(resposta)); return; }
      const dados = await resposta.json(); setVersoes(Array.isArray(dados) ? dados : []);
    } catch { mostrarErro('Não foi possível carregar as versões.'); }
  }, [pedir, mostrarErro]);
  useEffect(() => { carregar(); }, [carregar]);

  const salvar = async (evento) => {
    evento.preventDefault();
    const f = editando;
    if (!f.versao.trim()) { aviso('Informe a versão.'); return; }
    setSalvando(true);
    try {
      const resposta = await pedir(f.id ? `/api/Autenticacao/admin/atualizacoes/${f.id}` : '/api/Autenticacao/admin/atualizacoes', { method: f.id ? 'PUT' : 'POST',
        body: JSON.stringify({ produto: f.produto, versao: f.versao.trim(), canal: f.canal.trim() || 'main', changelog: f.changelog.trim(), dataPublicacao: f.data ? `${f.data}T12:00:00` : null,
          obrigatoria: f.obrigatoria, linkDownload: f.link.trim() || null, ativa: f.ativa }) });
      if (!resposta.ok) { mostrarErro(await erroDaResposta(resposta)); return; }
      sucesso(f.id ? 'Versão atualizada.' : 'Versão cadastrada.'); setEditando(null); carregar();
    } catch { mostrarErro('Erro de conexão ao salvar a versão.'); }
    finally { setSalvando(false); }
  };
  const alternar = async (v) => {
    try {
      const ativa = v.ativa === false;
      const resposta = ativa
        ? await pedir(`/api/Autenticacao/admin/atualizacoes/${v.id}`, { method: 'PUT', body: JSON.stringify({ produto: v.produto, versao: v.versao, canal: v.canal || 'main', changelog: v.changelog || '',
          dataPublicacao: v.dataPublicacao || null, obrigatoria: Boolean(v.obrigatoria), linkDownload: v.linkDownload || null, ativa: true }) })
        : await pedir(`/api/Autenticacao/admin/atualizacoes/${v.id}`, { method: 'DELETE' });
      if (!resposta.ok) { mostrarErro(await erroDaResposta(resposta)); return; }
      sucesso(ativa ? 'Versão ativada.' : 'Versão desativada.'); carregar();
    } catch { mostrarErro('Erro de conexão ao alterar a versão.'); }
  };
  const abrir = (v) => setEditando(v ? { id: v.id, produto: v.produto || 'app-motorista', versao: v.versao || '', canal: v.canal || 'main', data: dataParaInput(v.dataPublicacao || v.data),
    obrigatoria: Boolean(v.obrigatoria), changelog: v.changelog || '', link: v.linkDownload || v.link || '', ativa: v.ativa !== false }
    : { produto: 'app-motorista', versao: '', canal: 'main', data: new Date().toISOString().slice(0, 10), obrigatoria: false, changelog: '', link: '', ativa: true });
  const campo = (nome) => (e) => setEditando((atual) => ({ ...atual, [nome]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  return (
    <>
      <div className="between"><h1>Atualizações</h1><button type="button" className="wrbtn black cursor-interaction" onClick={() => abrir(null)}>Nova versão</button></div>
      {versoes.length === 0 ? <Vazio>Nenhuma versão cadastrada.</Vazio> : versoes.map((v) => (
        <div className="between rank" key={v.id}>
          <div><b>{PRODUTOS[v.produto] || v.produto} • {v.versao}</b><small>{[dataCurta(v.dataPublicacao || v.data), v.obrigatoria ? 'Obrigatória' : 'Opcional', v.changelog].filter(Boolean).join(' • ')}</small></div>
          <small>{v.ativa === false ? 'Inativa' : 'Ativa'}</small>
          <span className="acoes">
            <button type="button" className="wrbtn cursor-interaction" onClick={() => abrir(v)}>Editar</button>
            <button type="button" className="wrbtn cursor-interaction" onClick={() => alternar(v)}>{v.ativa === false ? 'Ativar' : 'Desativar'}</button>
          </span>
        </div>
      ))}
      {editando && (
        <Dialogo titulo={editando.id ? 'Editar versão' : 'Nova versão'} onFechar={() => setEditando(null)}>
          <form id="releaseForm" onSubmit={salvar}>
            <label className="input">Produto
              <select name="name" value={editando.produto} onChange={campo('produto')}><option value="app-motorista">Motorista</option><option value="painel-agencia">Agência</option></select>
            </label>
            <div className="two">
              <Campo rotulo="Versão" name="ver" required maxLength={24} placeholder="2.2.0" value={editando.versao} onChange={campo('versao')} />
              <Campo rotulo="Data" name="date" type="date" required value={editando.data} onChange={campo('data')} />
            </div>
            <Campo rotulo="Link de download" name="link" placeholder="https://" value={editando.link} onChange={campo('link')} />
            <label className="input">O que mudou<textarea rows={4} required value={editando.changelog} onChange={campo('changelog')} /></label>
            <label className="remember"><input type="checkbox" checked={editando.obrigatoria} onChange={campo('obrigatoria')} /> Atualização obrigatória</label>
            <label className="remember"><input type="checkbox" checked={editando.ativa} onChange={campo('ativa')} /> Versão ativa</label>
            <button type="submit" className="wrbtn black cursor-interaction" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar versão'}</button>
          </form>
        </Dialogo>
      )}
    </>
  );
}

function CustosPro() {
  const [custos, setCustos] = useState(() => { try { return { ...CUSTOS_PADRAO, ...JSON.parse(localStorage.getItem('custosProMilLin') || '{}') }; } catch { return { ...CUSTOS_PADRAO }; } });
  const [textos, setTextos] = useState(() => Object.fromEntries(CAMPOS_CUSTO.map(([chave]) => [chave, String(custos[chave])])));
  const invalido = CAMPOS_CUSTO.find(([chave, , minimo, maximo]) => { const n = Number(textos[chave]); return textos[chave] === '' || !Number.isFinite(n) || n < minimo || n > maximo; });
  const conta = calcularCustos(custos);
  const mudar = (chave, minimo, maximo) => (e) => {
    const texto = e.target.value; setTextos((atual) => ({ ...atual, [chave]: texto }));
    const n = Number(texto);
    if (texto === '' || !Number.isFinite(n) || n < minimo || n > maximo) return;
    setCustos((atual) => { const novo = { ...atual, [chave]: n }; localStorage.setItem('custosProMilLin', JSON.stringify(novo)); return novo; });
  };
  const restaurar = () => { setCustos({ ...CUSTOS_PADRAO }); setTextos(Object.fromEntries(CAMPOS_CUSTO.map(([chave]) => [chave, String(CUSTOS_PADRAO[chave])]))); localStorage.removeItem('custosProMilLin'); };
  return (
    <div className="costgrid">
      <section>
        <div className="between"><h2>Uso mensal do Pro</h2><button type="button" className="link cursor-interaction" onClick={restaurar}>Restaurar</button></div>
        <div id="calc">
          {CAMPOS_CUSTO.map(([chave, rotulo, minimo, maximo, passo]) => (
            <Campo key={chave} rotulo={rotulo} name={chave} type="number" inputMode="decimal" min={minimo} max={maximo} step={passo} value={textos[chave]} onChange={mudar(chave, minimo, maximo)} />
          ))}
        </div>
      </section>
      <section>
        <div id="estimate">
          {invalido ? <Vazio>Confira os limites do campo “{invalido[1]}”.</Vazio> : (
            <section className="bill" aria-live="polite">
              <span>Estimativa de custo mensal por agência</span>
              <strong>{moeda(conta.mensal)}</strong>
              <p>{conta.total.toLocaleString('pt-BR')} atendimentos • {conta.total ? conta.porAtendimento.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 4 }) : '—'} por atendimento</p>
              {conta.partes.map(([texto, v]) => <div className="between" key={texto}><span>{texto}</span><b>{moeda(v)}</b></div>)}
            </section>
          )}
        </div>
        <div className="fine">
          <p>Estimativa de custo, não preço de venda. O plano Pro tem mensalidade sugerida de {moeda(PLANOS[2].mensalidade)}, configurável por agência, sem cobrança automática.</p>
          <p>As tarifas são as informadas acima e mudam com o fornecedor: confira os valores atuais de IA, transcrição, WhatsApp e geocodificação antes de fechar um preço.</p>
          <p>Impostos, suporte, armazenamento e infraestrutura adicional entram em “Outros custos”. A capacidade do servidor de rotas precisa ser medida antes de dividir entre agências.</p>
        </div>
      </section>
    </div>
  );
}

function Ajustes({ apiStatus, temSalva, sincronizado, apagar, sair }) {
  const { escuro, alternar } = useTema();
  return (
    <>
      <h1>Configurações</h1>
      <div className="between rank"><span>Servidor</span><b>{API_BASE.replace(/^https?:\/\//, '')}</b></div>
      <div className="between rank"><span>Conexão</span><b>{apiStatus === 'online' ? 'Online' : apiStatus === 'offline' ? 'Sem resposta' : 'Verificando'}{sincronizado ? ` • ${new Date(sincronizado).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : ''}</b></div>
      <div className="between rank"><span>Chave administrativa</span><b>{temSalva ? 'Salva neste computador' : 'Só nesta sessão'}</b></div>
      <Item icone={escuro ? 'sun' : 'moon'} onClick={alternar}>{escuro ? 'Usar tema claro' : 'Usar tema escuro'}</Item>
      <Item icone="trash" onClick={apagar}>Apagar a chave salva neste computador</Item>
      <Item icone="exit" onClick={sair}>Sair do Controle</Item>
    </>
  );
}

export default function Admin() {
  const navegar = useNavigate();
  const { pathname } = useLocation();
  const { sucesso, erro: mostrarErro, aviso, confirmar } = useFeedback();
  const [chave, setChave] = useState(() => localStorage.getItem(ADMIN_KEY_STORAGE) || sessionStorage.getItem(ADMIN_SESSION_KEY_STORAGE) || '');
  const [lembrar, setLembrar] = useState(() => !sessionStorage.getItem(ADMIN_SESSION_KEY_STORAGE));
  const [temSalva, setTemSalva] = useState(() => Boolean(localStorage.getItem(ADMIN_KEY_STORAGE)));
  const [autenticado, setAutenticado] = useState(false);
  const [verificando, setVerificando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [apiStatus, setApiStatus] = useState('verificando');
  const [sincronizado, setSincronizado] = useState(null);
  const [agencias, setAgencias] = useState([]);

  const pedir = useCallback((caminho, opcoes = {}, usar = chave) => fetch(`${API_BASE}${caminho}`, { ...opcoes, headers: { 'Content-Type': 'application/json', 'X-MIL-LIN-ADMIN-KEY': usar.trim() } }), [chave]);

  const carregarAgencias = useCallback(async (usar = chave, silencioso = false) => {
    try {
      const resposta = await pedir('/api/Autenticacao/admin/agencias', {}, usar);
      if (!resposta.ok) {
        setApiStatus('offline');
        if (!silencioso) mostrarErro(await erroDaResposta(resposta));
        if (resposta.status === 401 || resposta.status === 500) setAutenticado(false);
        return;
      }
      const dados = await resposta.json();
      setAgencias(Array.isArray(dados) ? dados : []); setAutenticado(true); setApiStatus('online'); setSincronizado(new Date().toISOString());
    } catch { setApiStatus('offline'); if (!silencioso) mostrarErro('Não foi possível conectar ao servidor.'); }
  }, [chave, pedir, mostrarErro]);

  const validar = useCallback(async (recebida, silencioso, deveLembrar) => {
    const limpa = String(recebida || '').trim();
    if (!limpa) { aviso('Informe a chave administrativa.'); return; }
    setVerificando(true); setApiStatus('verificando');
    try {
      const resposta = await pedir('/api/Autenticacao/admin/validar-chave', { method: 'POST' }, limpa);
      if (!resposta.ok) { setApiStatus('offline'); setAutenticado(false); if (!silencioso) mostrarErro(await erroDaResposta(resposta)); return; }
      if (deveLembrar) { localStorage.setItem(ADMIN_KEY_STORAGE, limpa); sessionStorage.removeItem(ADMIN_SESSION_KEY_STORAGE); setTemSalva(true); }
      else { localStorage.removeItem(ADMIN_KEY_STORAGE); sessionStorage.setItem(ADMIN_SESSION_KEY_STORAGE, limpa); setTemSalva(false); }
      setChave(limpa); setAutenticado(true); setApiStatus('online');
      await carregarAgencias(limpa, silencioso);
    } catch { setApiStatus('offline'); if (!silencioso) mostrarErro('Não foi possível validar a chave no servidor.'); }
    finally { setVerificando(false); }
  }, [aviso, carregarAgencias, mostrarErro, pedir]);

  // Reabre a sessão do Controle com a chave guardada.
  useEffect(() => {
    const salva = localStorage.getItem(ADMIN_KEY_STORAGE), sessao = sessionStorage.getItem(ADMIN_SESSION_KEY_STORAGE);
    if (salva) validar(salva, true, true); else if (sessao) validar(sessao, true, false);
    // Só na abertura.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Online e corridas das agências acompanham sem recarregar a página.
  useEffect(() => {
    if (!autenticado) return undefined;
    const relogio = setInterval(() => { if (document.visibilityState === 'visible') carregarAgencias(chave, true); }, 30000);
    return () => clearInterval(relogio);
  }, [autenticado, carregarAgencias, chave]);

  const salvarAgencia = async (f, existente) => {
    if (!f.nomeAgencia.trim() || !f.telefone.trim()) { aviso('Informe o nome e o telefone da agência.'); return false; }
    if (!existente && !f.senha.trim()) { aviso('Informe uma senha inicial para a agência.'); return false; }
    setSalvando(true);
    try {
      const resposta = await pedir(existente ? `/api/Autenticacao/admin/agencias/${existente.id}` : '/api/Autenticacao/admin/agencias', { method: existente ? 'PUT' : 'POST',
        body: JSON.stringify({ nomeAgencia: f.nomeAgencia.trim(), telefone: f.telefone.trim(), senha: f.senha.trim() || null,
          cidadeBase: f.cidadeBase.trim(), estadoBase: f.estadoBase.trim().toUpperCase(), planoAssinatura: f.planoAssinatura, tipoAgencia: f.tipoAgencia,
          assinaturaAtiva: existente ? existente.assinaturaAtiva !== false : true, assinaturaVenceEm: f.assinaturaVenceEm ? `${f.assinaturaVenceEm}T23:59:59` : null,
          // Personalização já gravada no cadastro continua como está.
          logoUrl: existente?.logoUrl || null, corPrimaria: existente?.corPrimaria, corSecundaria: existente?.corSecundaria, corFonteCabecalho: existente?.corFonteCabecalho }) });
      if (!resposta.ok) { mostrarErro(await erroDaResposta(resposta)); return false; }
      sucesso(existente ? 'Agência atualizada.' : 'Agência cadastrada.'); await carregarAgencias(); return true;
    } catch { mostrarErro('Erro de conexão ao salvar a agência.'); return false; }
    finally { setSalvando(false); }
  };
  const suspender = async (a) => {
    if (!await confirmar({ titulo: 'Suspender agência?', mensagem: `${a.nome}: a agência e os motoristas ficam sem acesso até a reativação. Corridas e histórico são preservados.`, textoConfirmar: 'Confirmar', textoCancelar: 'Voltar', tipo: 'perigo' })) return;
    try {
      const resposta = await pedir(`/api/Autenticacao/admin/agencias/${a.id}/suspender`, { method: 'POST', body: JSON.stringify({ motivo: 'Suspensão administrativa pelo Controle MIL-LIN.' }) });
      if (!resposta.ok) { mostrarErro(await erroDaResposta(resposta)); return; }
      sucesso('Agência suspensa.'); carregarAgencias();
    } catch { mostrarErro('Erro de conexão ao suspender a agência.'); }
  };
  const reativar = async (a) => {
    if (!await confirmar({ titulo: 'Reativar agência?', mensagem: a.nome, textoConfirmar: 'Confirmar', textoCancelar: 'Voltar' })) return;
    try {
      // Sem o plano no pedido: reativar não troca o plano da agência.
      const resposta = await pedir(`/api/Autenticacao/admin/agencias/${a.id}/reativar`, { method: 'POST', body: JSON.stringify({}) });
      if (!resposta.ok) { mostrarErro(await erroDaResposta(resposta)); return; }
      sucesso('Agência reativada.'); carregarAgencias();
    } catch { mostrarErro('Erro de conexão ao reativar a agência.'); }
  };
  const excluir = async (a) => {
    try {
      const resposta = await pedir(`/api/Autenticacao/admin/agencias/${a.id}`, { method: 'DELETE', body: JSON.stringify({ confirmacao: 'DELETAR' }) });
      if (!resposta.ok) { mostrarErro(await erroDaResposta(resposta)); return false; }
      sucesso('Agência excluída.'); await carregarAgencias(); return true;
    } catch { mostrarErro('Erro de conexão ao excluir a agência.'); return false; }
  };
  const sair = () => {
    sessionStorage.removeItem(ADMIN_SESSION_KEY_STORAGE);
    const salva = localStorage.getItem(ADMIN_KEY_STORAGE) || '';
    setChave(salva); setAutenticado(false); setAgencias([]); setTemSalva(Boolean(salva)); setLembrar(true);
  };
  const apagar = () => {
    localStorage.removeItem(ADMIN_KEY_STORAGE); sessionStorage.removeItem(ADMIN_SESSION_KEY_STORAGE);
    setChave(''); setAutenticado(false); setAgencias([]); setTemSalva(false); setLembrar(true);
    aviso('Chave administrativa removida deste computador.');
  };

  if (!autenticado) return <Acesso chave={chave} setChave={setChave} verificando={verificando} lembrar={lembrar} setLembrar={setLembrar} temSalva={temSalva} entrar={() => validar(chave, false, lembrar)} apagar={apagar} />;

  const aba = ABAS.find(([rota]) => pathname.startsWith(`/admin/${rota}`))?.[0] || 'agencias';
  return (
    <main className="wide general admin">
      <div className="adminnav"><Marca papel="Controle" /><Segmentos rotulo="Áreas do Controle" valor={aba} onChange={(rota) => navegar(`/admin/${rota}`)} opcoes={ABAS} /></div>
      <div className="adminBody">
        <Routes>
          <Route path="agencias" element={<Agencias agencias={agencias} salvando={salvando} salvar={salvarAgencia} suspender={suspender} reativar={reativar} excluir={excluir} />} />
          <Route path="visao-geral" element={<VisaoGeral agencias={agencias} />} />
          <Route path="atualizacoes" element={<Atualizacoes pedir={pedir} />} />
          <Route path="custos" element={<CustosPro />} />
          <Route path="ajustes" element={<Ajustes apiStatus={apiStatus} temSalva={temSalva} sincronizado={sincronizado} apagar={apagar} sair={sair} />} />
          {/* Endereços antigos do Controle. */}
          <Route path="dashboard" element={<Navigate to="/admin/visao-geral" replace />} />
          <Route path="monitoramento" element={<Navigate to="/admin/visao-geral" replace />} />
          <Route path="configuracoes" element={<Navigate to="/admin/ajustes" replace />} />
          <Route path="*" element={<Navigate to="/admin/agencias" replace />} />
        </Routes>
      </div>
      <p className="adminNote">WR Sistemas • Uso interno • {apiStatus === 'online' ? 'Dados do servidor' : 'Sem resposta do servidor'}</p>
    </main>
  );
}
