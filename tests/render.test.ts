// Render de verdade com FFmpeg (imagem + vídeo + voz + música + legenda).
import { describe, expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'hs-test-'));
vi.mock('electron', () => ({ app: { getPath: () => dir }, safeStorage: { isEncryptionAvailable: () => false } }));
vi.mock('../src/main/store', () => ({
  lerConfig: () => ({ encoder: 'cpu', pastaSaida: join(dir, 'saida') }),
  pastaProjeto: () => join(dir, 'proj'),
}));
import { exportar } from '../src/main/render';
import { duracaoMidia } from '../src/main/ffmpeg';

const ff = (...a: string[]): void => void execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...a]);

let temFfmpeg = true;
try {
  execFileSync('ffmpeg', ['-version']);
} catch {
  temFfmpeg = false;
}

describe.skipIf(!temFfmpeg)('exportar', () => {
  it('gera um mp4 com a duração somada das cenas', async () => {
    const img = join(dir, 'a.png');
    const vid = join(dir, 'b.mp4');
    const voz = join(dir, 'voz.mp3');
    const mus = join(dir, 'mus.mp3');
    ff('-f', 'lavfi', '-i', 'testsrc2=s=800x600', '-frames:v', '1', img);
    ff('-f', 'lavfi', '-i', 'testsrc=s=640x360:d=1', '-f', 'lavfi', '-i', 'sine=f=300:d=1', '-shortest', '-pix_fmt', 'yuv420p', vid);
    ff('-f', 'lavfi', '-i', 'sine=f=440:d=1.5', voz);
    ff('-f', 'lavfi', '-i', 'sine=f=220:d=3', mus);
    const base = { transicao: 'corte', prompt: '', texto: 'oi' } as const;
    const p = {
      id: 'x', nome: 'teste', formato: '9:16', filtro: 'cinema', grao: 5, vinheta: true, musica: mus, volumeMusica: 0.3, abaixarMusicaNaFala: true,
      legenda: { ativa: true, fonte: 'DejaVu Sans', tamanho: 78, cor: '#FFFFFF', destaque: '#FFD400', contorno: '#000000', espessura: 4, posicao: 'baixo', palavrasPorLinha: 2, maiusculas: true },
      cenas: [
        { ...base, id: '1', midia: img, midiaTipo: 'imagem', audio: voz, duracao: 2, movimento: 'zoom-in', carimbo: '14 ABR 1912', palavras: [{ t: 'olá', s: 0, e: 0.7 }, { t: 'mundo', s: 0.7, e: 1.4 }] },
        { ...base, id: '2', midia: vid, midiaTipo: 'video', duracao: 1.5, movimento: 'parado', transicao: 'fade', volumeVideo: 0.5 },
        { ...base, id: '3', midia: img, midiaTipo: 'imagem', duracao: 1, movimento: 'tremor', transicao: 'flash' },
      ],
    } as never;
    const etapas: string[] = [];
    const r = await exportar(p, (e) => etapas.push(e), 'saida-teste');
    expect(existsSync(r.arquivo)).toBe(true);
    expect(Math.abs((await duracaoMidia(r.arquivo)) - 4.5)).toBeLessThan(0.15);
    expect(etapas.at(-1)).toBe('Pronto');
  }, 120_000);
});
