import { createContext, useContext } from 'react';
// chamar(perfil, id): a agência abre o rádio individual. alertar(perfil, id): BIP BIP ALERTA no aparelho do motorista.
// retornos: fila de solicitações de rádio (motoristas pedindo o retorno), por ordem de chegada.
export const RadioContext = createContext({ chamar: () => {}, alertar: async () => '', dispensarRetorno: async () => {}, estado: {}, retornos: [] });
export const useRadio = () => useContext(RadioContext);
