import test from 'node:test';
import assert from 'node:assert/strict';
import { distribuirMarcadores, htmlMarcador } from '../src/Pages/Monitoramento/mapaMotoristas.js';

test('motorista isolado mantém exatamente a posição original', () => {
  assert.deepEqual(distribuirMarcadores([{ id: 1, x: 15, y: 25 }]), [{ id: 1, x: 15, y: 25 }]);
});
test('até 50 motoristas juntos ficam clicáveis sem alterar os dados de GPS', () => {
  for (const n of [2, 3, 10, 50]) {
    const pontos = Array.from({ length: n }, (_, id) => ({ id, x: 0, y: 0 }));
    const original = structuredClone(pontos); const resultado = distribuirMarcadores(pontos, 64);
    assert.deepEqual(pontos, original); assert.equal(resultado.length, n);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++)
      assert.ok(Math.hypot(resultado[i].x - resultado[j].x, resultado[i].y - resultado[j].y) >= 63.99);
    assert.deepEqual(distribuirMarcadores([...pontos].reverse(), 64), resultado);
  }
});
test('expandir um grupo não sobrepõe motoristas vizinhos', () => {
  const r = distribuirMarcadores([{ id: 1, x: 0, y: 0 }, { id: 2, x: 10, y: 0 }, { id: 3, x: 5, y: 120 }], 64);
  for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++)
    assert.ok(Math.hypot(r[i].x - r[j].x, r[i].y - r[j].y) >= 63.99);
});
test('marcador mostra livre ou em corrida, o nome só do selecionado e o anel de quem pediu o retorno', () => {
  const livre = htmlMarcador({ nome: 'Lucas Silva' });
  assert.ok(livre.includes('wr-moto--livre')); assert.ok(!livre.includes('<b>')); assert.ok(!livre.includes('wr-moto--pede'));
  const atual = htmlMarcador({ nome: 'Lucas Silva', emCorrida: true, selecionado: true, pedindo: true });
  assert.ok(atual.includes('wr-moto--corrida')); assert.ok(atual.includes('wr-moto--atual')); assert.ok(atual.includes('<b>Lucas</b>'));
  assert.ok(atual.includes('wr-moto--pede'));
});
test('nome do motorista não vira marcação no mapa', () => {
  const html = htmlMarcador({ nome: '<img src=x onerror=alert(1)> Teste', selecionado: true });
  assert.ok(!html.includes('<img')); assert.ok(html.includes('&lt;img'));
});
