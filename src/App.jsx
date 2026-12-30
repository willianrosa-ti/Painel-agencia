import ChatAgencia from './Components/ChatAgencia';
import RadioProvider from './Components/RadioProvider';
import WhatsAppProvider from './Components/WhatsAppProvider';
import { BrowserRouter, HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import Login from './Pages/Login/Login';
import Painel from './Pages/Painel/Painel';
import Motoristas from './Pages/Motoristas/Motoristas';
import Financeiro from './Pages/Financeiro/Financeiro';
import Monitoramento from './Pages/Monitoramento/Monitoramento';
import WhatsApp from './Pages/WhatsApp/WhatsApp';
import Admin from './Pages/Admin/Admin';
import FeedbackProvider from './Components/Feedback/FeedbackProvider';
import NativeAppSetup from './Components/NativeAppSetup';
import AppUpdateNotice from './Components/AppUpdateNotice';
import { useAgenciaComunicacao } from './Services/tipoAgencia';
import { Moldura } from './wr/ui';

// Conta só de comunicação não tem corridas, monitoramento nem financeiro: vai direto para os membros.
function SomenteMotoTaxi({ children }) {
  return useAgenciaComunicacao() ? <Navigate to="/motoristas" replace /> : children;
}
// As conversas livres ficam só nas contas de comunicação. No MIL-LIN de moto-táxi a agência fala com o motorista pelo
// rádio, por alertas e avisos, e responde aos chamados de suporte.
function ConversasComunicacao() {
  return useAgenciaComunicacao() ? <ChatAgencia /> : null;
}

export default function App() {
  const Router = window.location.protocol === 'file:' ? HashRouter : BrowserRouter;

  return (
    <Moldura>
      <FeedbackProvider>
        <NativeAppSetup />
        <AppUpdateNotice />
        <Router>
          <RadioProvider>
            <WhatsAppProvider>
            <Routes>
              <Route path="/" element={<Navigate to="/login" replace />} />
              <Route path="/login" element={<Login />} />

              {/* Controle da WR Sistemas (chave administrativa). */}
              <Route path="/admin/*" element={<Admin />} />
              <Route path="/dashboard" element={<Navigate to="/admin/visao-geral" replace />} />
              <Route path="/agencias" element={<Navigate to="/admin/agencias" replace />} />
              <Route path="/atualizacoes" element={<Navigate to="/admin/atualizacoes" replace />} />
              <Route path="/configuracoes" element={<Navigate to="/admin/ajustes" replace />} />

              {/* Painel da agência: Monitorar → Operar → Frota → Financeiro → WhatsApp. */}
              <Route path="/monitoramento" element={<SomenteMotoTaxi><Monitoramento /></SomenteMotoTaxi>} />
              <Route path="/painel" element={<SomenteMotoTaxi><Painel /></SomenteMotoTaxi>} />
              <Route path="/motoristas" element={<Motoristas />} />
              <Route path="/financeiro" element={<SomenteMotoTaxi><Financeiro /></SomenteMotoTaxi>} />
              {/* Prévia 3: mensagens do WhatsApp da agência (planos Avançado e Pro). */}
              <Route path="/whatsapp" element={<SomenteMotoTaxi><WhatsApp /></SomenteMotoTaxi>} />
            </Routes>
            <ConversasComunicacao />
            </WhatsAppProvider>
          </RadioProvider>
        </Router>
      </FeedbackProvider>
    </Moldura>
  );
}
