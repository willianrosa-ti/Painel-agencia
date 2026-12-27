import { createContext, useContext } from 'react';
// chamar(perfil, id): a agência abre o rádio individual. alertar(perfil, id): BIP BIP ALERTA no aparelho do motorista.
// retornos: fila de solicitações de rádio (motoristas pedindo o retorno), por ordem de chegada.
// falarComTodos(ids, rotulo): abre o rádio para todos (ids nulo) ou para os motoristas escolhidos; só a agência fala.
export const RadioContext = createContext({ chamar: () => {}, alertar: async () => '', dispensarRetorno: async () => {}, falarComTodos: () => {}, estado: {}, retornos: [] });
export const useRadio = () => useContext(RadioContext);
