import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { API_BASE } from '../../Services/api';
import { guardarPlano } from '../../Services/plano';
import { Campo, Icone, Marca } from '../../wr/ui';

const campo = (objeto, ...nomes) => { for (const n of nomes) if (objeto && objeto[n] !== undefined && objeto[n] !== null) return objeto[n]; return undefined; };

function salvarPerfilAgencia(dados) {
  const agencia = dados?.agencia || dados?.Agencia || {};
  localStorage.setItem('tokenAgencia', dados.token || dados.Token);
  localStorage.setItem('idAgencia', String(campo(agencia, 'id', 'Id') || campo(dados, 'agenciaId', 'AgenciaId') || ''));
  localStorage.setItem('nomeAgencia', campo(agencia, 'nome', 'Nome') || campo(dados, 'nome', 'Nome') || 'Agência');
  localStorage.setItem('telefoneAgencia', campo(agencia, 'telefoneWhatsApp', 'TelefoneWhatsApp') || '');
  // "Comunicacao": conta só com rádio, áudio e texto (sem corridas).
  localStorage.setItem('agenciaComunicacao', String((campo(agencia, 'tipo', 'Tipo') || campo(dados, 'tipo', 'Tipo')) === 'Comunicacao'));
  guardarPlano(campo(agencia, 'planoAssinatura', 'PlanoAssinatura'));
}

export default function Login() {
  const [telefone, setTelefone] = useState('');
  const [senha, setSenha] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [mensagem, setMensagem] = useState('');
  const navegar = useNavigate();

  // Com a sessão salva, o painel abre direto em Monitorar. Se ela tiver expirado, o Monitorar volta para cá.
  useEffect(() => { if (localStorage.getItem('tokenAgencia')) navegar('/monitoramento', { replace: true }); }, [navegar]);

  const entrar = async (evento) => {
    evento.preventDefault();
    setMensagem('');
    if (!telefone.trim() || !senha.trim()) { setMensagem('Informe telefone e senha para entrar.'); return; }
    setCarregando(true);
    try {
      const resposta = await fetch(`${API_BASE}/api/Autenticacao/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ telefone: telefone.trim(), senha }) });
      const texto = await resposta.text();
      let dados = {};
      try { dados = texto ? JSON.parse(texto) : {}; } catch { dados = { mensagem: texto }; }
      if (!resposta.ok) { setMensagem(dados.mensagem || 'Não foi possível entrar.'); return; }
      if (!(dados.token || dados.Token)) { setMensagem('O servidor respondeu sem a sessão. Tente de novo em instantes.'); return; }
      salvarPerfilAgencia(dados);
      navegar('/monitoramento', { replace: true });
    } catch { setMensagem('Não foi possível conectar ao servidor. Tente de novo em instantes.'); }
    finally { setCarregando(false); }
  };

  return (
    <div className="login">
      <div className="intro"><Marca /><Icone nome="bike" tam={82} /></div>
      <form id="login" onSubmit={entrar}>
        <h1>Acesso da agência</h1>
        <Campo rotulo="Telefone" name="telefone" type="tel" inputMode="tel" autoComplete="tel" placeholder="(00) 00000-0000" value={telefone} onChange={(e) => { setTelefone(e.target.value); setMensagem(''); }} />
        <Campo rotulo="Senha" name="senha" type="password" autoComplete="current-password" value={senha} onChange={(e) => { setSenha(e.target.value); setMensagem(''); }} />
        {mensagem && <small role="alert">{mensagem}</small>}
        <button type="submit" className="wrbtn black cursor-interaction" disabled={carregando}>{carregando ? 'Entrando…' : 'Entrar'} <Icone nome="arrow" tam={19} /></button>
        <div className="entradas">
          <small>MIL-LIN · WR Sistemas</small>
          <button type="button" className="link cursor-interaction" onClick={() => navegar('/admin')}>Controle WR</button>
        </div>
      </form>
    </div>
  );
}
