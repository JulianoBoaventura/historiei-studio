import type { Progresso, StatusAnimacao } from '../../shared/types';

declare global {
  interface Window {
    studio: {
      chamar: (nome: string, ...args: unknown[]) => Promise<{ ok?: unknown; erro?: string }>;
      ouvir: (canal: 'progresso' | 'atualizacao' | 'ia', fn: (d: unknown) => void) => () => void;
    };
  }
}

export async function chamar<T>(nome: string, ...args: unknown[]): Promise<T> {
  const r = await window.studio.chamar(nome, ...args);
  if (r.erro) throw new Error(r.erro);
  return r.ok as T;
}

export const aoProgresso = (fn: (p: Progresso) => void): (() => void) => window.studio.ouvir('progresso', (d) => fn(d as Progresso));
export const aoAtualizar = (fn: (d: { versao: string }) => void): (() => void) => window.studio.ouvir('atualizacao', (d) => fn(d as { versao: string }));

export const urlMidia = (caminho?: string): string => (caminho ? `midia://f/${encodeURIComponent(caminho)}` : '');

export const novoId = (): string => Math.random().toString(36).slice(2, 10);
export const aoMudarIa = (fn: (s: StatusAnimacao) => void): (() => void) => window.studio.ouvir('ia', (d) => fn(d as StatusAnimacao));
