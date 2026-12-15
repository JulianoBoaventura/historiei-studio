// Pontuação na legenda e trecho escolhido do vídeo (v0.5.2).
import { describe, expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { comPontuacao } from '../src/shared/estilo';
import { trechoVideo } from '../src/shared/trecho';

const dir = mkdtempSync(join(tmpdir(), 'hs-trecho-'));
vi.mock('electron', () => ({ app: { getPath: () => dir }, safeStorage: { isEncryptionAvailable: () => false } }));
vi.mock('../src/main/store', () => ({ lerConfig: () => ({ encoder: 'cpu', pastaSaida: join(dir, 'saida') }), pastaProjeto: () => join(dir, 'proj') }));
import { exportar } from '../src/main/render';
import { gerarAss } from '../src/main/legenda';

describe('pontuação na legenda', () => {
  it('devolve ? ! , às palavras que a voz trouxe sem pontuação', () => {
    const ws = ['Será', 'que', 'ele', 'vai', 'Ninguém', 'sabe', 'ainda'].map((t, i) => ({ t, s: i, e: i + 0.9 }));
    const r = comPontuacao('Será que ele *vai*? [pausa] Ninguém sabe, ainda!', ws)!;
    expect(r.map((w) => w.t)).toEqual(['Será', 'que', 'ele', 'vai?', 'Ninguém', 'sabe,', 'ainda!']);
    expect(r[3].s).toBe(3);
  });
  it('pontuação solta gruda na palavra de antes e palavras fora do texto ficam iguais', () => {
    const ws = [{ t: 'E', s: 0, e: 1 }, { t: 'agora', s: 1, e: 2 }, { t: 'extra', s: 2, e: 3 }];
    expect(comPontuacao('E agora ?', ws)!.map((w) => w.t)).toEqual(['E', 'agora?', 'extra']);
  });
  it('o .ass exportado leva o ponto de interrogação', () => {
    const ass = gerarAss([{ texto: 'Tudo bem?', duracao: 2, palavras: [{ t: 'Tudo', s: 0, e: 0.5 }, { t: 'bem', s: 0.5, e: 1 }] }], { ativa: true, palavrasPorLinha: 3, posicao: 'baixo' } as never, 1080, 1920);
    expect(ass).toContain('bem?');
  });
});

describe('trecho do vídeo', () => {
  it('sem fim: toca normal; fim curto: câmera lenta até 2×', () => {
    expect(trechoVideo({ inicioVideo: 3, duracao: 4 })).toEqual({ inicio: 3, fim: undefined, lento: 1 });
    expect(trechoVideo({ inicioVideo: 3, fimVideo: 5, duracao: 3 }).lento).toBeCloseTo(1.5);
    expect(trechoVideo({ inicioVideo: 3, fimVideo: 4, duracao: 5 }).lento).toBe(2);
    expect(trechoVideo({ inicioVideo: 3, fimVideo: 9, duracao: 2 }).lento).toBe(1);
    // fim antes do começo não vale
    expect(trechoVideo({ inicioVideo: 3, fimVideo: 2, duracao: 2 }).fim).toBeUndefined();
  });
});

let temFfmpeg = true;
try {
  execFileSync('ffmpeg', ['-version']);
} catch {
  temFfmpeg = false;
}
const ff = (...a: string[]): void => void execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...a]);

describe.skipIf(!temFfmpeg)('exportar com trecho escolhido', () => {
  it('áudio sem buracos e duração certa, com trecho em câmera lenta e voz em cada cena', async () => {
    const jogo = join(dir, 'jogo.mp4');
    const img = join(dir, 'a.png');
    const mus = join(dir, 'm.mp3');
    ff('-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=25:d=12', '-f', 'lavfi', '-i', 'sine=f=500:d=12', '-shortest', '-pix_fmt', 'yuv420p', jogo);
    ff('-f', 'lavfi', '-i', 'testsrc2=s=800x600', '-frames:v', '1', img);
    ff('-f', 'lavfi', '-i', 'sine=f=220:d=4', mus);
    const vozes = [2.1, 2.6, 1.7].map((d, i) => {
      const f = join(dir, `v${i}.wav`);
      ff('-f', 'lavfi', '-i', `anoisesrc=d=${d}:a=0.3`, '-ar', '44100', '-ac', '1', f);
      return f;
    });
    const base = { prompt: '', texto: 'oi?', palavras: [{ t: 'oi', s: 0, e: 0.5 }], movimento: 'parado' };
    const p = {
      id: 't', nome: 'trecho', formato: '9:16', filtro: 'nenhum', grao: 0, vinheta: false, musica: mus, volumeMusica: 0.3, abaixarMusicaNaFala: true,
      legenda: { ativa: true, fonte: 'DejaVu Sans', tamanho: 78, cor: '#FFFFFF', destaque: '#FFD400', contorno: '#000000', espessura: 4, posicao: 'baixo', palavrasPorLinha: 2, maiusculas: false },
      cenas: [
        { ...base, id: '1', transicao: 'corte', midia: img, midiaTipo: 'imagem', audio: vozes[0], duracao: 2.1 },
        // trecho de 1,3 s numa fala de 2,6 s: câmera lenta 0,5×, com o som original junto
        { ...base, id: '2', transicao: 'dissolver', midia: jogo, midiaTipo: 'video', inicioVideo: 4.2, fimVideo: 5.5, volumeVideo: 0.5, enquadramento: 'faixa', audio: vozes[1], duracao: 2.6 },
        { ...base, id: '3', transicao: 'flash', midia: jogo, midiaTipo: 'video', inicioVideo: 8, fimVideo: 11, volumeVideo: 0, enquadramento: 'preencher', audio: vozes[2], duracao: 1.7 },
      ],
    } as never;
    const r = await exportar(p, () => undefined, 'saida-trecho');
    const pts = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', r.arquivo])
      .toString()
      .trim()
      .split('\n')
      .map((l) => parseFloat(l));
    const maiorBuraco = Math.max(...pts.slice(1).map((t, k) => t - pts[k]));
    expect(maiorBuraco).toBeLessThan(0.03);
    expect(Math.abs(pts[pts.length - 1] - 6.4)).toBeLessThan(0.1);
  }, 120_000);
});
