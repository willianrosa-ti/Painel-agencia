import { createContext, useContext } from 'react';

// Tema claro/escuro do painel (escolha do operador neste aparelho).
export const TemaContext = createContext({ escuro: false, alternar: () => {} });
export const useTema = () => useContext(TemaContext);
