import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ajudaDaMensagem, avisoDoPreparo, comSeparadores, deveAvisar, formatado, iniciais, linhaDoMotorista, ondaDoAudio, pendentes, previaDaLista, quilometros, rotuloDoDia, tempoDoAudio,
  semMarcas, telefoneLegivel, valorDigitado,
} from '../src/Services/whatsapp.js';

const cliente = (id, endereco, corridaId = null) => ({ id, autor: 'cliente', tipo: 'texto', texto: 'x', endereco, corridaId });

test('lista: iniciais, quem falou por último e o ícone de áudio ou localização', () => {
  assert.equal(iniciais('Marina Lopes'), 'ML');
  assert.equal(iniciais('  caio   leal  de souza '), 'CL');
  assert.equal(iniciais(''), '?');
  assert.deepEqual(previaDaLista({ autor: 'agencia', tipo: 'texto', texto: 'Moto a caminho' }), { quem: 'Você: ', icone: null, texto: 'Moto a caminho' });
  assert.deepEqual(previaDaLista({ autor: 'ia', tipo: 'texto', texto: 'Posso chamar a moto?' }), { quem: 'IA: ', icone: null, texto: 'Posso chamar a moto?' });
  assert.deepEqual(previaDaLista({ autor: 'cliente', tipo: 'audio', texto: '' }), { quem: '', icone: 'mic', texto: 'Áudio' });
  assert.deepEqual(previaDaLista({ autor: 'cliente', tipo: 'localizacao', texto: 'Localização: Senac' }), { quem: '', icone: 'pin', texto: 'Localização: Senac' });
  assert.deepEqual(previaDaLista(null), { quem: '', icone: null, texto: '' });
});

test('telefone do cliente aparece no formato do Brasil, sem perder o 55 no despacho', () => {
  assert.equal(telefoneLegivel('5514999990000'), '(14) 99999-0000');
  assert.equal(telefoneLegivel('551432221100'), '(14) 3222-1100');
  assert.equal(telefoneLegivel('14999990000'), '(14) 99999-0000');
  assert.equal(telefoneLegivel('5514999990000', true), '+55 (14) 99999-0000');
  assert.equal(telefoneLegivel('14999990000', true), '(14) 99999-0000');
  // Número de fora do padrão fica como veio.
  assert.equal(telefoneLegivel('351912345678'), '351912345678');
  assert.equal(telefoneLegivel(''), '');
});

test('conversa: negrito e itálico do WhatsApp aparecem como o cliente vê', () => {
  assert.deepEqual(formatado('Valor: *R$ 9,00* (3,6 km)'), [{ texto: 'Valor: ' }, { texto: 'R$ 9,00', negrito: true }, { texto: ' (3,6 km)' }]);
  assert.deepEqual(formatado('por exemplo: _Rua Paraná, 420_.'), [{ texto: 'por exemplo: ' }, { texto: 'Rua Paraná, 420', italico: true }, { texto: '.' }]);
  assert.deepEqual(formatado('*Lucas* chega em 4 minutos'), [{ texto: 'Lucas', negrito: true }, { texto: ' chega em 4 minutos' }]);
  // O que não é marca fica como a pessoa escreveu.
  assert.deepEqual(formatado('2*3*4 e arquivo_de_teste_1'), [{ texto: '2*3*4 e arquivo_de_teste_1' }]);
  assert.deepEqual(formatado('sem marca nenhuma'), [{ texto: 'sem marca nenhuma' }]);
  assert.deepEqual(formatado(''), []);
  assert.deepEqual(formatado('linha 1\n*linha 2*'), [{ texto: 'linha 1\n' }, { texto: 'linha 2', negrito: true }]);
  assert.equal(semMarcas('*Rua Paraná* aparece em mais de um bairro.\n\n1. Centro'), 'Rua Paraná aparece em mais de um bairro. 1. Centro');
  assert.equal(previaDaLista({ autor: 'ia', tipo: 'texto', texto: 'Valor: *R$ 9,00*\nPosso chamar?' }).texto, 'Valor: R$ 9,00 Posso chamar?');
});

test('conversa: separador de dia diz Hoje, Ontem ou a data', () => {
  const agora = new Date(2026, 11, 30, 0, 20).getTime();
  assert.equal(rotuloDoDia(new Date(2026, 11, 30, 0, 5).getTime(), agora), 'Hoje');
  assert.equal(rotuloDoDia(new Date(2026, 11, 29, 23, 50).getTime(), agora), 'Ontem');
  assert.equal(rotuloDoDia(new Date(2026, 11, 27, 10, 0).getTime(), agora), '27/12');
});

test('conversa: o separador aparece só quando o dia muda', () => {
  const agora = new Date(2026, 11, 30, 9, 0).getTime();
  const lista = comSeparadores([
    { id: 1, em: new Date(2026, 11, 29, 14, 0).toISOString() }, { id: 2, em: new Date(2026, 11, 29, 14, 5).toISOString() },
    { id: 3, em: new Date(2026, 11, 30, 8, 0).toISOString() },
  ], (valor) => new Date(valor), agora);
  assert.deepEqual(lista.map((x) => x.separador), ['Ontem', null, 'Hoje']);
  assert.deepEqual(lista.map((x) => x.m.id), [1, 2, 3]);
  assert.equal(lista[2].em, new Date(2026, 11, 30, 8, 0).getTime());
});

test('endereço em uma mensagem só: os botões de despacho ficam embaixo dela', () => {
  const mensagens = [cliente(1, null), cliente(2, 'os dois')];
  assert.equal(ajudaDaMensagem(mensagens[0], mensagens, false), null);
  assert.deepEqual(ajudaDaMensagem(mensagens[1], mensagens, false), { tipo: 'despacho', texto: 'A IA encontrou embarque e destino nesta mensagem' });
});

test('endereço em duas mensagens: botões só na última, que junta o embarque e o destino', () => {
  const mensagens = [cliente(1, 'embarque'), { id: 2, autor: 'agencia', tipo: 'texto', texto: 'E o destino?', endereco: null }, cliente(3, 'destino')];
  assert.deepEqual(ajudaDaMensagem(mensagens[0], mensagens, false), { tipo: 'ia', texto: 'A IA encontrou o embarque nesta mensagem' });
  assert.equal(ajudaDaMensagem(mensagens[1], mensagens, false), null);
  assert.deepEqual(ajudaDaMensagem(mensagens[2], mensagens, false), { tipo: 'despacho', texto: 'A IA juntou o embarque e o destino das mensagens acima' });
});

test('só um lado do trajeto: diz o que falta', () => {
  const soEmbarque = [cliente(1, 'embarque')];
  assert.equal(ajudaDaMensagem(soEmbarque[0], soEmbarque, false).texto, 'A IA encontrou o embarque nesta mensagem. Falta o destino.');
  const soDestino = [cliente(1, 'destino')];
  assert.equal(ajudaDaMensagem(soDestino[0], soDestino, false).texto, 'A IA encontrou o destino nesta mensagem. Falta o embarque.');
});

test('mensagem que já virou corrida não oferece despacho de novo, e o pedido seguinte começa do zero', () => {
  const mensagens = [cliente(1, 'os dois', 77), cliente(2, 'embarque')];
  assert.deepEqual(ajudaDaMensagem(mensagens[0], mensagens, false), { tipo: 'feita', texto: 'Corrida enviada' });
  assert.equal(ajudaDaMensagem(mensagens[1], mensagens, false).texto, 'A IA encontrou o embarque nesta mensagem. Falta o destino.');
  assert.deepEqual(pendentes(mensagens).map((m) => m.id), [2]);
});

test('Pro com a IA atendendo: nenhum botão de despacho; assumida, os botões voltam', () => {
  const mensagens = [cliente(1, 'os dois')];
  assert.deepEqual(ajudaDaMensagem(mensagens[0], mensagens, true), { tipo: 'ia', texto: 'A IA está cuidando deste pedido' });
  assert.equal(ajudaDaMensagem(mensagens[0], mensagens, false).tipo, 'despacho');
});

test('despacho: aviso do que foi preenchido ou do que falta', () => {
  assert.equal(avisoDoPreparo(null, 'Marina Lopes'), 'Preenchido pela IA com as mensagens de Marina Lopes. Confira antes de enviar.');
  assert.equal(avisoDoPreparo('embarque', 'x'), 'A IA não encontrou o embarque. Preencha antes de enviar.');
  assert.equal(avisoDoPreparo('destino', 'x'), 'A IA não encontrou o destino. Preencha antes de enviar.');
  assert.equal(avisoDoPreparo('os dois', 'x'), 'A IA não encontrou endereço nessas mensagens. Preencha o embarque e o destino.');
});

test('despacho: linha do motorista com distância, tempo e fila', () => {
  assert.equal(quilometros(1.24), '1,2 km');
  assert.equal(linhaDoMotorista({ km: 1.2, minutos: 4, emCorrida: false }), '1,2 km • 4 min até o embarque');
  assert.equal(linhaDoMotorista({ km: 3, minutos: null, emCorrida: true }), '3,0 km • entra na fila dele');
  assert.equal(linhaDoMotorista({ km: null, minutos: null, emCorrida: false }), 'Sem posição no mapa');
});

test('despacho: valor em "Outro" aceita vírgula e recusa o que não dá para cobrar', () => {
  assert.equal(valorDigitado('15,50'), 15.5);
  assert.equal(valorDigitado(' 9 '), 9);
  assert.equal(valorDigitado('0'), null);
  assert.equal(valorDigitado(''), null);
  assert.equal(valorDigitado('abc'), null);
  assert.equal(valorDigitado('9000'), null);
});

test('aviso de mensagem nova: aparece em qualquer aba, menos para quem está lendo aquela conversa', () => {
  const evento = { autor: 'cliente', conversaId: 7 };
  assert.equal(deveAvisar(evento, { naAba: false, conversaAberta: null, telaVisivel: true }), true);
  assert.equal(deveAvisar(evento, { naAba: true, conversaAberta: 3, telaVisivel: true }), true);
  assert.equal(deveAvisar(evento, { naAba: true, conversaAberta: '7', telaVisivel: false }), true);
  assert.equal(deveAvisar(evento, { naAba: true, conversaAberta: 7, telaVisivel: true }), false);
  // Resposta da IA, de quem atende ou aviso da conversa não tocam nada.
  assert.equal(deveAvisar({ autor: 'ia', conversaId: 7 }, { naAba: false, conversaAberta: null, telaVisivel: true }), false);
  assert.equal(deveAvisar({ autor: null, conversaId: 7 }, { naAba: false, conversaAberta: null, telaVisivel: true }), false);
});

test('áudio: tempo que falta e onda com 34 barras, sempre igual para a mesma mensagem', () => {
  assert.equal(tempoDoAudio(6.6), '0:07');
  assert.equal(tempoDoAudio(4.02), '0:04');
  assert.equal(tempoDoAudio(75), '1:15');
  assert.equal(tempoDoAudio(Infinity), '');
  assert.equal(ondaDoAudio(12).length, 34);
  assert.deepEqual(ondaDoAudio(12), ondaDoAudio(12));
  assert.ok(ondaDoAudio(12).every((h) => h >= 5 && h <= 22));
});
