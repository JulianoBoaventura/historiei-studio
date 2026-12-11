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
vi.mock('msedge-tts', async () => {
  const { execFileSync: ex } = await import('node:child_process');
  const { writeFileSync: w } = await import('node:fs');
  const { join: j } = await import('node:path');
  return {
    OUTPUT_FORMAT: { AUDIO_24KHZ_96KBITRATE_MONO_MP3: 'mp3' },
    // voz falsa: 0,4 s de silêncio + 1 s de "fala" + 0,8 s de silêncio, com 2 palavras
    MsEdgeTTS: class {
      async setMetadata(): Promise<void> {}
      close(): void {}
      async toFile(dir: string, texto: string): Promise<{ audioFilePath: string; metadataFilePath: string }> {
        const a = j(dir, 'audio.mp3');
        ex('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=440:d=1', '-af', 'adelay=400,apad=pad_dur=0.8', a]);
        const ws = texto.split(' ');
        const meta = { Metadata: ws.map((t, i) => ({ Type: 'WordBoundary', Data: { Offset: (0.4 + i * (1 / ws.length)) * 1e7, Duration: (1 / ws.length) * 1e7, text: { Text: t } } })) };
        w(j(dir, 'meta.json'), JSON.stringify(meta));
        return { audioFilePath: a, metadataFilePath: j(dir, 'meta.json') };
      }
    },
  };
});
import { exportar } from '../src/main/render';
import { duracaoMidia } from '../src/main/ffmpeg';
import { gerarVoz } from '../src/main/media';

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
        { ...base, id: '2', midia: vid, midiaTipo: 'video', duracao: 1.5, movimento: 'parado', transicao: 'dissolver', volumeVideo: 0.5 },
        { ...base, id: '3', midia: img, midiaTipo: 'imagem', duracao: 1, movimento: 'tremor', transicao: 'flash' },
      ],
    } as never;
    // a transição "dissolver" da cena 2 não pode mudar a duração total
    const etapas: string[] = [];
    const r = await exportar(p, (e) => etapas.push(e), 'saida-teste');
    expect(existsSync(r.arquivo)).toBe(true);
    expect(Math.abs((await duracaoMidia(r.arquivo)) - 4.5)).toBeLessThan(0.15);
    expect(etapas.at(-1)).toBe('Pronto');
  }, 120_000);
});

describe.skipIf(!temFfmpeg)('exportar com cena animada pela IA', () => {
  it('usa o clipe animado (webm vp9 a 24 fps) no lugar da foto e cobre a cena toda', async () => {
    const img = join(dir, 'a2.png');
    const anim = join(dir, 'anim.webm');
    ff('-f', 'lavfi', '-i', 'testsrc2=s=480x864', '-frames:v', '1', img);
    ff('-f', 'lavfi', '-i', 'testsrc=s=480x864:r=24:d=1.04', '-c:v', 'libvpx-vp9', '-crf', '30', '-b:v', '0', anim);
    const p = {
      id: 'y', nome: 'anim', formato: '9:16', filtro: 'nenhum', grao: 0, vinheta: false, volumeMusica: 0, abaixarMusicaNaFala: false,
      legenda: { ativa: false, fonte: 'DejaVu Sans', tamanho: 78, cor: '#FFFFFF', destaque: '#FFD400', contorno: '#000000', espessura: 4, posicao: 'baixo', palavrasPorLinha: 2, maiusculas: true },
      cenas: [
        // clipe de 1,04 s numa cena de 2,5 s: fica em câmera lenta (1,25×) e congela o último quadro no resto
        { id: 'a', texto: '', prompt: '', transicao: 'corte', midia: img, midiaTipo: 'imagem', animacao: anim, animacaoDe: img, animacaoDur: 1.04, duracao: 2.5, movimento: 'zoom-in' },
        // clipe de outra imagem (imagem foi trocada): volta para a foto com movimento
        { id: 'b', texto: '', prompt: '', transicao: 'dissolver', midia: img, midiaTipo: 'imagem', animacao: anim, animacaoDe: join(dir, 'outra.png'), animacaoDur: 1.04, duracao: 1, movimento: 'parado' },
      ],
    } as never;
    const r = await exportar(p, () => undefined, 'saida-anim');
    expect(Math.abs((await duracaoMidia(r.arquivo)) - 3.5)).toBeLessThan(0.15);
  }, 120_000);
});

describe.skipIf(!temFfmpeg)('voz', () => {
  it('corta o silêncio das pontas e transforma [pausa] em silêncio real', async () => {
    const p = { id: 'x', voz: 'pt-BR-AntonioNeural', velocidade: 0, tom: 0, respiro: 0.1 } as never;
    const c = { id: 'c1', texto: 'Existe um *som* [pausa longa] tão baixo' } as never;
    const r = await gerarVoz(p, c);
    // 2 trechos de ~1,1 s (fala + pontas aparadas) + 1,2 s de pausa + 0,1 de respiro; sem cortar daria 2 × 2,2 + 1,2
    expect(r.duracao).toBeGreaterThan(3.2);
    expect(r.duracao).toBeLessThan(3.9);
    expect(r.palavras?.map((w) => w.t)).toEqual(['Existe', 'um', 'som', 'tão', 'baixo']);
    expect(r.palavras?.[0].s).toBeLessThan(0.1);
    expect(r.palavras?.find((w) => w.t === 'som')?.k).toBe(true);
    // a segunda frase começa depois da pausa longa
    expect(r.palavras![3].s).toBeGreaterThan(2.1);
  }, 60_000);
});

describe.skipIf(!temFfmpeg)('exportar cortes de jogador', () => {
  it('lance deitado vira faixa com fundo desfocado, começando no ponto escolhido', async () => {
    const jogo = join(dir, 'jogo.mp4');
    // "jogo" de 8 s, 16:9, com som (o som do lance fica mudo)
    ff('-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30:d=8', '-f', 'lavfi', '-i', 'sine=f=500:d=8', '-shortest', '-pix_fmt', 'yuv420p', jogo);
    const p = {
      id: 'z', nome: 'cortes', formato: '9:16', filtro: 'nenhum', grao: 0, vinheta: false, volumeMusica: 0, abaixarMusicaNaFala: false,
      legenda: { ativa: false, fonte: 'DejaVu Sans', tamanho: 78, cor: '#FFFFFF', destaque: '#FFD400', contorno: '#000000', espessura: 4, posicao: 'baixo', palavrasPorLinha: 2, maiusculas: true },
      cenas: [
        { id: 'l1', texto: '', prompt: '', visual: 'lance', transicao: 'corte', midia: jogo, midiaTipo: 'video', inicioVideo: 5.5, enquadramento: 'faixa', volumeVideo: 0, duracao: 2, movimento: 'parado' },
        // o trecho passa do fim do vídeo: congela o último quadro em vez de faltar imagem
        { id: 'l2', texto: '', prompt: '', visual: 'lance', transicao: 'flash', midia: jogo, midiaTipo: 'video', inicioVideo: 7, enquadramento: 'preencher', volumeVideo: 0, duracao: 2, movimento: 'parado' },
      ],
    } as never;
    const r = await exportar(p, () => undefined, 'saida-cortes');
    expect(Math.abs((await duracaoMidia(r.arquivo)) - 4)).toBeLessThan(0.15);
    // a faixa: topo da tela é o fundo desfocado (escuro), o meio é o vídeo
    const topo = execFileSync('ffmpeg', ['-v', 'error', '-ss', '1', '-i', r.arquivo, '-frames:v', '1', '-vf', 'crop=1080:200:0:0,scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-']);
    expect(topo.length).toBe(1);
  }, 120_000);
});
