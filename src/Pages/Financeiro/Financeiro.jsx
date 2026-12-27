import { useEffect, useMemo, useState } from 'react';
import Navbar from '../../Components/Navbar';
import { apiFetch } from '../../Services/api';
import { usePlano } from '../../Services/plano';
import { BotaoIcone, Segmentos, Vazio } from '../../wr/ui';
import { moeda } from '../../wr/formatos';

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const PERIODOS = [['Diario', 'Diário'], ['Semanal', 'Semanal'], ['Mensal', 'Mensal']];
const concluida = (c) => String(c?.status || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() === 'concluida';
const dia = (data, soma = 0) => { const d = new Date(data); d.setDate(d.getDate() + soma); return d; };
const longa = (d) => d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });

function datasDoPeriodo(periodo, mes, ano) {
  const hoje = new Date();
  if (periodo === 'Mensal') return Array.from({ length: new Date(ano, mes, 0).getDate() }, (_, i) => new Date(ano, mes - 1, i + 1)).filter((d) => d <= hoje);
  if (periodo === 'Semanal') return Array.from({ length: 7 }, (_, i) => dia(hoje, i - 6));
  return [hoje];
}
async function corridasDoDia(data) {
  const resposta = await apiFetch(`/api/Corrida/listar-hoje?dia=${data.getDate()}&mes=${data.getMonth() + 1}&ano=${data.getFullYear()}`);
  return resposta.ok ? resposta.json() : [];
}
function ranking(itens, nomeDe) {
  const mapa = new Map();
  itens.forEach((item) => { const nome = nomeDe(item); if (nome) mapa.set(nome, (mapa.get(nome) || 0) + 1); });
  return [...mapa.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
}
// Corridas por faixa de duas horas, do começo ao fim do movimento do período.
function horariosDePico(corridas) {
  const porHora = new Array(24).fill(0);
  corridas.forEach((c) => { const d = new Date(c.dataHoraSolicitacao); if (!Number.isNaN(d.getTime())) porHora[d.getHours()] += 1; });
  const faixas = Array.from({ length: 12 }, (_, i) => [`${i * 2}h`, porHora[i * 2] + porHora[i * 2 + 1]]);
  const comMovimento = faixas.map(([, n], i) => (n ? i : -1)).filter((i) => i >= 0);
  if (!comMovimento.length) return faixas.slice(3, 10);
  let inicio = Math.min(comMovimento[0], 3), fim = Math.max(comMovimento.at(-1), 9);
  while (fim - inicio < 6) { if (inicio > 0) inicio -= 1; else fim += 1; }
  return faixas.slice(inicio, fim + 1);
}

export default function Financeiro() {
  const { essencial } = usePlano();
  const hoje = new Date();
  const [periodo, setPeriodo] = useState('Diario');
  const [mes, setMes] = useState(hoje.getMonth() + 1);
  const [ano, setAno] = useState(hoje.getFullYear());
  const [resultado, setResultado] = useState(null);
  const consulta = `${periodo}|${mes}|${ano}`;
  const dados = resultado?.consulta === consulta ? resultado : null;
  const [mostrar, setMostrar] = useState(() => localStorage.getItem('mostrarValorFinanceiro') !== 'false');

  useEffect(() => {
    let ativo = true;
    const setDados = (novo) => setResultado({ ...novo, consulta: `${periodo}|${mes}|${ano}` });
    (async () => {
      try {
        const parametros = new URLSearchParams({ periodo });
        if (periodo === 'Mensal') { parametros.append('mes', String(mes)); parametros.append('ano', String(ano)); }
        const resposta = await apiFetch(`/api/Financeiro/resumo?${parametros}`);
        if (!resposta.ok) { if (ativo) setDados({ erro: true }); return; }
        const resumo = await resposta.json();
        // Só as concluídas contam: canceladas e corridas ainda em andamento não entram nos números do período.
        const corridas = (await Promise.all(datasDoPeriodo(periodo, mes, ano).map(corridasDoDia))).flat().filter(concluida);
        if (!ativo) return;
        setDados({ arrecadacao: Number(resumo.arrecadacao || 0), concluidas: corridas.length, barras: horariosDePico(corridas),
          motoristas: ranking(corridas, (c) => (c.motorista && !/^Buscando/.test(c.motorista) ? c.motorista : null)), passageiros: ranking(corridas, (c) => c.passageiro) });
      } catch { if (ativo) setDados({ erro: true }); }
    })();
    return () => { ativo = false; };
  }, [periodo, mes, ano]);

  const referencia = useMemo(() => {
    const agora = new Date();
    if (periodo === 'Mensal') return `${MESES[mes - 1]} de ${ano}`;
    if (periodo === 'Semanal') return `${dia(agora, -6).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })} a ${longa(agora)}`;
    return longa(agora);
  }, [periodo, mes, ano]);
  const alternarValor = () => setMostrar((atual) => { localStorage.setItem('mostrarValorFinanceiro', String(!atual)); return !atual; });
  const maior = Math.max(...(dados?.barras || []).map((b) => b[1]), 1);
  const blocoRanking = (titulo, lista) => (
    <section>
      <h2>{titulo}</h2>
      {lista.length === 0 ? <Vazio>Sem corridas concluídas no período.</Vazio> : lista.map(([nome, n]) => <div className="between rank" key={nome}><span>{nome}</span><b>{n} {n === 1 ? 'corrida' : 'corridas'}</b></div>)}
    </section>
  );

  return (
    <>
      <Navbar />
      <main className="wide general">
        <div className="between title">
          <h1>Relatórios e caixa</h1>
          <Segmentos rotulo="Período" valor={periodo} onChange={setPeriodo} opcoes={PERIODOS} />
        </div>
        <p>{referencia}</p>
        {periodo === 'Mensal' && (
          <div className="between sub">
            <span />
            <span className="two">
              <select aria-label="Mês" value={mes} onChange={(e) => setMes(Number(e.target.value))}>{MESES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>
              <select aria-label="Ano" value={ano} onChange={(e) => setAno(Number(e.target.value))}>{[hoje.getFullYear() - 2, hoje.getFullYear() - 1, hoje.getFullYear()].map((a) => <option key={a} value={a}>{a}</option>)}</select>
            </span>
          </div>
        )}
        {!dados ? <Vazio>Carregando os números do período…</Vazio> : dados.erro ? <Vazio>Não foi possível carregar o financeiro. Tente de novo em instantes.</Vazio> : (
          <>
            <div className="totals">
              <div>Diárias arrecadadas <BotaoIcone icone={mostrar ? 'eye' : 'hidden'} rotulo={mostrar ? 'Ocultar o valor das diárias' : 'Mostrar o valor das diárias'} onClick={alternarValor} />
                <strong>{mostrar ? moeda(dados.arrecadacao) : 'R$ ••••'}</strong></div>
              <div>Corridas concluídas<strong>{dados.concluidas}</strong></div>
            </div>
            <div className={`charts ${essencial ? 'noRanks' : ''}`}>
              <section>
                <h2>Horários de pico</h2>
                <div className="bars reais">{dados.barras.map(([faixa, n]) => (
                  <div key={faixa} className={n === maior && n > 0 ? 'pico' : ''}><strong>{n}</strong><i style={{ height: `${(n / maior) * 75}%` }} /><small>{faixa}</small></div>
                ))}</div>
                <p>Corridas concluídas por horário</p>
              </section>
              {!essencial && blocoRanking('Produtividade', dados.motoristas)}
              {!essencial && blocoRanking('Melhores clientes', dados.passageiros)}
            </div>
          </>
        )}
      </main>
    </>
  );
}
