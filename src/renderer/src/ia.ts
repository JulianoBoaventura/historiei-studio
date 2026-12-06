// Estado da animação com IA no PC, compartilhado pelas abas Edição e Chaves.
import { useEffect, useState } from 'react';
import type { StatusAnimacao } from '../../shared/types';
import { ESPACO_NECESSARIO_GB, TAMANHO_DOWNLOAD_GB } from '../../shared/animacao';
import { aoMudarIa, chamar } from './api';

export function useIa(): [StatusAnimacao | null, (s: StatusAnimacao) => void] {
  const [st, setSt] = useState<StatusAnimacao | null>(null);
  useEffect(() => {
    void chamar<StatusAnimacao>('ia.status').then(setSt).catch(() => undefined);
    return aoMudarIa(setSt);
  }, []);
  return [st, setSt];
}

/** Texto do pedido de OK antes de baixar algo pesado no PC. */
export function textoInstalar(st: StatusAnimacao): string {
  return (
    `Instalar a animação com IA no seu PC?\n\n` +
    `• Placa: ${st.placa} (${st.vramGB} GB)\n` +
    `• Baixa cerca de ${TAMANHO_DOWNLOAD_GB} GB (ComfyUI + modelo LTX-Video + leitor de texto T5)\n` +
    `• Ocupa cerca de ${ESPACO_NECESSARIO_GB - 2} GB em ${st.pasta} (livre agora: ${st.espacoLivreGB} GB)\n` +
    `• Não instala nada no Windows: fica tudo nessa pasta e dá para apagar depois na aba Chaves.\n\n` +
    `Depois disso, toda cena ganha movimento de verdade (grátis e sem limite).`
  );
}

/** Pede o OK e começa a instalação em segundo plano. Devolve true se começou. */
export async function pedirInstalacao(st: StatusAnimacao | null, avisar: (t: string, tipo?: 'ok' | 'erro' | 'info') => void): Promise<boolean> {
  if (!st) return false;
  if (!st.compativel) {
    avisar(`Sua placa (${st.placa}) não aguenta animar com IA no PC. O vídeo usa os movimentos de câmera.`, 'erro');
    return false;
  }
  if (st.instalando) {
    avisar('A animação já está sendo instalada. Acompanhe a barra na aba Chaves.', 'info');
    return false;
  }
  if (!confirm(textoInstalar(st))) return false;
  await chamar('ia.instalar');
  avisar('Instalando a animação em segundo plano. Pode continuar usando o app; quando terminar, as cenas são animadas sozinhas.', 'info');
  return true;
}
