import { useCallback, useEffect, useMemo, useState } from 'react';
import { useFeedback } from '../../Components/Feedback/useFeedback';
import { apiFetch, mensagemDeErro, tokenAgencia } from '../../Services/api';
import { Campo, Icone, Segmentos } from '../../wr/ui';
import { dataApi, hora } from '../../wr/formatos';

const LIMITE_TEXTO = 1000;
const VALIDADE_MS = 24 * 60 * 60 * 1000;

// Aviso coletivo de texto para todos ou para os escolhidos. Aparece sobre a tela do app do motorista e fica nos avisos
// dele por 24 horas. O painel mostra quantos já leram o último aviso e a hora em que ele expira.
export default function NotificarMotoristas({ frota }) {
  const { sucesso, erro: mostrarErro, aviso } = useFeedback();
  const [texto, setTexto] = useState('');
  const [todos, setTodos] = useState(true);
  const [selecionados, setSelecionados] = useState(() => new Set());
  const [busca, setBusca] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [enviados, setEnviados] = useState([]);

  const motoristas = useMemo(() => [...frota].filter((m) => !m.suspenso).sort((a, b) => String(a.nome).localeCompare(String(b.nome))), [frota]);
  const visiveis = motoristas.filter((m) => `${m.nome} ${m.placaMoto || ''}`.toLowerCase().includes(busca.trim().toLowerCase()));
  // Quem saiu da frota deixa de estar escolhido.
  const escolhidos = [...selecionados].filter((id) => motoristas.some((m) => m.id === id));
  const destinatarios = todos ? motoristas.length : escolhidos.length;

  const carregarEnviados = useCallback(async () => {
    if (!tokenAgencia()) return;
    try {
      const resposta = await apiFetch('/api/Avisos/enviados');
      if (resposta.ok) setEnviados(await resposta.json());
    } catch { /* sem conexão: a próxima consulta atualiza */ }
  }, []);
  useEffect(() => {
    carregarEnviados();
    const intervalo = setInterval(() => { if (document.visibilityState === 'visible') carregarEnviados(); }, 30000);
    return () => clearInterval(intervalo);
  }, [carregarEnviados]);

  const alternar = (id) => setSelecionados((atual) => { const novo = new Set(atual); if (novo.has(id)) novo.delete(id); else novo.add(id); return novo; });

  async function enviar(evento) {
    evento.preventDefault();
    const conteudo = texto.trim();
    if (!conteudo) { aviso('Escreva um aviso.'); return; }
    if (destinatarios === 0) { aviso(todos ? 'Cadastre motoristas na Frota para enviar avisos.' : 'Escolha pelo menos um motorista.'); return; }
    setEnviando(true);
    try {
      const resposta = await apiFetch('/api/Avisos', { method: 'POST', body: JSON.stringify({ texto: conteudo, todos, motoristaIds: todos ? null : escolhidos }) });
      if (!resposta.ok) { mostrarErro(await mensagemDeErro(resposta, 'Não foi possível enviar o aviso.')); return; }
      const dados = await resposta.json().catch(() => ({}));
      const total = dados.enviados ?? destinatarios;
      sucesso(total === 1 ? 'Aviso enviado para 1 motorista.' : `Aviso enviado para ${total} motoristas.`);
      setTexto(''); setSelecionados(new Set()); carregarEnviados();
    } catch { mostrarErro('Erro de conexão ao enviar o aviso.'); }
    finally { setEnviando(false); }
  }

  const ultimo = enviados.find((lote) => Date.now() - dataApi(lote.criadoEm).getTime() < VALIDADE_MS);
  return (
    <aside className="avisos">
      <h2>Notificar motoristas</h2>
      <form id="avisar" onSubmit={enviar}>
        <label className="input">Aviso
          <textarea name="memo" required maxLength={LIMITE_TEXTO} rows={4} placeholder="Escreva para a equipe…" value={texto} onChange={(e) => setTexto(e.target.value)} />
        </label>
        <small id="len" aria-live="polite">{texto.length}/{LIMITE_TEXTO} • Expira em 24 h</small>
        <Segmentos rotulo="Quem recebe o aviso" valor={todos ? 'todos' : 'escolher'} onChange={(v) => setTodos(v === 'todos')} opcoes={[['todos', `Todos (${motoristas.length})`], ['escolher', 'Escolher']]} />
        {!todos && (
          <div className="choices">
            <Campo rotulo="Buscar motorista ou placa" name="findName" type="search" value={busca} onChange={(e) => setBusca(e.target.value)} />
            <div className="between">
              <button type="button" className="link cursor-interaction" onClick={() => setSelecionados(new Set([...selecionados, ...visiveis.map((m) => m.id)]))}>Marcar visíveis</button>
              <button type="button" className="link cursor-interaction" onClick={() => setSelecionados(new Set())}>Limpar</button>
            </div>
            <div className="names">
              {visiveis.map((m) => (
                <label key={m.id}><input type="checkbox" name="dest" checked={selecionados.has(m.id)} onChange={() => alternar(m.id)} />{m.nome} <small>{[m.placaMoto, m.online ? 'online' : 'offline'].filter(Boolean).join(' · ')}</small></label>
              ))}
              {visiveis.length === 0 && <small>Nenhum motorista encontrado.</small>}
            </div>
          </div>
        )}
        <small>{destinatarios === 1 ? '1 motorista vai receber.' : `${destinatarios} motoristas vão receber.`}</small>
        <button type="submit" className="wrbtn black cursor-interaction" disabled={enviando || destinatarios === 0}><Icone nome="send" tam={18} />{enviando ? 'Enviando…' : 'Enviar aviso'}</button>
      </form>
      {ultimo && (
        <>
          <h3>Último aviso</h3>
          <p className="bubble">{ultimo.texto}</p>
          <small>Lido por {ultimo.vistos} de {ultimo.total} • Expira às {hora(dataApi(ultimo.criadoEm).getTime() + VALIDADE_MS)}</small>
        </>
      )}
    </aside>
  );
}
