import { createContext, useContext } from 'react';

// Aba WhatsApp: lista de conversas, contador de mensagens novas e o aviso que aparece em qualquer aba.
export const WhatsAppContext = createContext({
  disponivel: false, plano: 'avancado', conversas: [], naoLidas: 0, novidade: 0,
  recarregar: async () => {}, acompanhar: () => {}, aplicar: () => {},
});
export const useWhatsApp = () => useContext(WhatsAppContext);
