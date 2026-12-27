import { useEffect, useMemo, useState } from 'react';
import { observarMicrofone } from '../Services/audioFocus';
import { obterAudio } from '../Services/audio';
import { Tocador } from '../wr/ui';

// Áudio gravado de uma corrida (despacho por áudio): baixa uma vez, guarda neste aparelho e toca no tocador da identidade WR.
// É uma gravação; não abre o canal de rádio. Se o rádio pegar o microfone, o áudio pausa.
export default function AudioCorrida({ audioId, blob, rotulo = 'Instruções da agência', duracaoMs = 0 }) {
  // Gravação feita agora neste aparelho: toca direto do arquivo em memória.
  const local = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);
  useEffect(() => () => { if (local) URL.revokeObjectURL(local); }, [local]);
  // Áudio do servidor: o resultado guarda de qual áudio é, para nunca tocar o de outra corrida.
  const [baixado, setBaixado] = useState(null);
  useEffect(() => {
    if (blob || !audioId) return undefined;
    let ativo = true, criado = null;
    obterAudio(audioId)
      .then((arquivo) => { if (!ativo) return; criado = URL.createObjectURL(arquivo); setBaixado({ audioId, url: criado }); })
      .catch((e) => { if (ativo) setBaixado({ audioId, erro: e.message || 'Áudio indisponível.' }); });
    return () => { ativo = false; if (criado) URL.revokeObjectURL(criado); };
  }, [audioId, blob]);
  useEffect(() => observarMicrofone((tipo) => {
    if (tipo === 'radio') document.querySelectorAll('.wr-millin .player audio').forEach((a) => a.pause());
  }), []);
  const atual = baixado?.audioId === audioId ? baixado : null;
  const url = local || atual?.url;
  if (!local && atual?.erro) return <small role="alert">{atual.erro}</small>;
  return <Tocador src={url || undefined} rotulo={url ? rotulo : 'Carregando áudio…'} duracaoMs={duracaoMs} />;
}
