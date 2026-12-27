import test from 'node:test';
import assert from 'node:assert/strict';
import { CUSTOS_PADRAO, CAMPOS_CUSTO, calcularCustos } from '../src/Pages/Admin/custosPro.js';
import { nivelPlano, planoDoCadastro } from '../src/Services/plano.js';

const centavos = (n) => Math.round(n * 100) / 100;
test('cenário de teste do Pro: R$ 304,70 com uma agência e R$ 123,20 por agência com quatro no servidor', () => {
  const uma = calcularCustos(CUSTOS_PADRAO);
  assert.equal(uma.total, 12000); assert.equal(centavos(uma.mensal), 304.7);
  assert.deepEqual(uma.partes.map(([, v]) => centavos(v)), [42.9, 19.8, 242, 0, 0, 0]);
  assert.equal(centavos(calcularCustos({ ...CUSTOS_PADRAO, agenciasPorServidor: 4 }).mensal), 123.2);
});
test('todos os parâmetros entram na conta e o custo por atendimento acompanha', () => {
  const base = calcularCustos(CUSTOS_PADRAO).mensal;
  for (const [chave] of CAMPOS_CUSTO) {
    if (chave === 'agenciasPorServidor') continue;
    const maior = calcularCustos({ ...CUSTOS_PADRAO, [chave]: CUSTOS_PADRAO[chave] + 1 }).mensal;
    assert.ok(maior > base, `${chave} não mudou o resultado`);
  }
  const comExtras = calcularCustos({ ...CUSTOS_PADRAO, whatsapp: 0.05, geocodificacao: 0.01, outros: 100 });
  assert.equal(centavos(comExtras.mensal), centavos(304.7 + 12000 * 0.06 + 100));
  assert.equal(centavos(comExtras.porAtendimento * 12000), centavos(comExtras.mensal));
  assert.equal(calcularCustos({ ...CUSTOS_PADRAO, atendimentos: 0 }).porAtendimento, 0);
});
test('plano: só Essencial e Avançado limitam; conta antiga ou plano desconhecido não é rebaixado', () => {
  assert.equal(nivelPlano('Essencial'), 0); assert.equal(nivelPlano('avançado'), 1); assert.equal(nivelPlano('AVANCADO'), 1);
  for (const legado of ['Profissional', 'Pro', '', null, undefined, 'Plano antigo', 'CORRE.io']) assert.equal(nivelPlano(legado), 2);
  assert.equal(planoDoCadastro('Essencial').mensalidade, 199.9); assert.equal(planoDoCadastro('Avançado').mensalidade, 259.9);
  assert.equal(planoDoCadastro('Profissional').rotulo, 'Pro');
});
