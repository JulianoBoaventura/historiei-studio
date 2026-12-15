// Trecho escolhido de um vídeo (lance ou vídeo importado): onde começa, onde termina e se precisa de câmera lenta.
import type { Cena } from './types';

/** O trecho pode ficar até 2× mais lento para cobrir a fala; depois disso o último quadro fica parado. */
export const LENTIDAO_TRECHO_MAX = 2;

export interface Trecho {
  inicio: number;
  /** fim escolhido (s no vídeo); undefined = segue o vídeo até a cena acabar */
  fim?: number;
  /** quanto mais lento o trecho toca (1 = normal) */
  lento: number;
}

export function trechoVideo(c: Pick<Cena, 'inicioVideo' | 'fimVideo' | 'duracao'>): Trecho {
  const inicio = Math.max(0, c.inicioVideo ?? 0);
  const fim = c.fimVideo !== undefined && c.fimVideo > inicio + 0.1 ? c.fimVideo : undefined;
  const lento = fim === undefined ? 1 : Math.min(LENTIDAO_TRECHO_MAX, Math.max(1, c.duracao / (fim - inicio)));
  return { inicio, fim, lento };
}
