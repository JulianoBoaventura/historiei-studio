// Monta o vídeo final: um clipe por cena (movimento + filtro) e depois junta tudo com legenda e música.
import { mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Cena, Exportacao, Filtro, Movimento, Projeto, Transicao } from '../shared/types';
import { DIMENSOES } from '../shared/types';
import { executar, temGpu } from './ffmpeg';
import { gerarAss } from './legenda';
import { lerConfig, pastaProjeto } from './store';

export const FPS = 30;

export function movimentoFiltro(m: Movimento, n: number, w: number, h: number): string {
  const W = w * 2;
  const H = h * 2;
  const centroX = 'iw/2-(iw/zoom/2)';
  const centroY = 'ih/2-(ih/zoom/2)';
  const p = `on/${Math.max(1, n - 1)}`;
  let z = '1';
  let x = centroX;
  let y = centroY;
  switch (m) {
    case 'zoom-in':
      z = `1+0.18*${p}`;
      break;
    case 'zoom-out':
      z = `1.18-0.18*${p}`;
      break;
    case 'pan-esq':
      z = '1.15';
      x = `(iw-iw/zoom)*(1-${p})`;
      break;
    case 'pan-dir':
      z = '1.15';
      x = `(iw-iw/zoom)*${p}`;
      break;
    case 'sobe':
      z = '1.15';
      y = `(ih-ih/zoom)*(1-${p})`;
      break;
    case 'tremor':
      z = `1.12+0.04*${p}`;
      x = `${centroX}+sin(on*1.9)*7+sin(on*0.37)*12`;
      y = `${centroY}+cos(on*1.3)*6+sin(on*0.29)*10`;
      break;
    case 'parado':
      break;
  }
  return `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},zoompan=z='${z}':x='${x}':y='${y}':d=${n}:s=${w}x${h}:fps=${FPS}`;
}

export function filtroCor(f: Filtro, grao: number, vinheta: boolean): string[] {
  const out: string[] = [];
  switch (f) {
    case 'cinema':
      out.push("eq=contrast=1.08:saturation=0.88:gamma=0.98", "curves=r='0/0.02 0.5/0.52 1/1':b='0/0.07 0.5/0.49 1/0.92'");
      break;
    case 'quente':
      out.push('colortemperature=temperature=4800', 'eq=saturation=1.05');
      break;
    case 'frio':
      out.push('colortemperature=temperature=8500', 'eq=contrast=1.05');
      break;
    case 'pb':
      out.push('hue=s=0', 'eq=contrast=1.18');
      break;
    case 'vintage':
      out.push('curves=preset=vintage');
      break;
    case 'nenhum':
      break;
  }
  if (grao > 0) out.push(`noise=alls=${Math.round(grao)}:allf=t`);
  if (vinheta) out.push('vignette=PI/5');
  return out;
}

function transicaoFiltro(t: Transicao, dur: number): { v: string[]; a: string[] } {
  if (t === 'fade') {
    const d = Math.min(0.35, dur / 4);
    return { v: [`fade=t=in:st=0:d=${d}`, `fade=t=out:st=${(dur - d).toFixed(3)}:d=${d}`], a: [`afade=t=in:st=0:d=0.05`] };
  }
  if (t === 'flash') return { v: ['fade=t=in:st=0:d=0.18:color=white'], a: [] };
  return { v: [], a: [] };
}

export function quadros(dur: number): number {
  return Math.max(1, Math.round(dur * FPS));
}

export function argsCena(p: Projeto, c: Cena, saida: string, encoder: string[]): string[] {
  const [w, h] = DIMENSOES[p.formato];
  const n = quadros(c.duracao);
  const dur = n / FPS;
  const args: string[] = [];
  const isVideo = c.midiaTipo === 'video' && c.midia;
  if (!c.midia) args.push('-f', 'lavfi', '-i', `color=c=black:s=${w}x${h}:r=${FPS}`);
  else if (isVideo) args.push('-i', c.midia);
  else args.push('-loop', '1', '-framerate', String(FPS), '-i', c.midia);
  let ia = 1;
  const audios: string[] = [];
  if (c.audio) {
    args.push('-i', c.audio);
    audios.push(`[${ia}:a]aresample=48000,aformat=channel_layouts=stereo[narr]`);
    ia++;
  }
  args.push('-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo');
  const silencio = ia;

  const v: string[] = [];
  if (!c.midia) v.push(`trim=duration=${dur}`);
  else if (isVideo) v.push(`scale=${w}:${h}:force_original_aspect_ratio=increase`, `crop=${w}:${h}`, `fps=${FPS}`, `tpad=stop_mode=clone:stop_duration=${dur}`, `trim=duration=${dur}`, 'setpts=PTS-STARTPTS');
  else v.push(movimentoFiltro(c.movimento, n, w, h));
  v.push(...filtroCor(p.filtro, p.grao, p.vinheta));
  const tr = transicaoFiltro(c.transicao, dur);
  v.push(...tr.v, 'setsar=1', 'format=yuv420p');

  const partes = [`[0:v]${v.join(',')}[v]`];
  const mix: string[] = [];
  if (c.audio) {
    partes.push(audios[0]);
    mix.push('[narr]');
  }
  if (isVideo && (c.volumeVideo ?? 0) > 0) {
    partes.push(`[0:a]volume=${c.volumeVideo},aresample=48000,aformat=channel_layouts=stereo[orig]`);
    mix.push('[orig]');
  }
  mix.push(`[${silencio}:a]`);
  partes.push(`${mix.join('')}amix=inputs=${mix.length}:normalize=0:duration=longest${tr.a.length ? ',' + tr.a.join(',') : ''},apad,atrim=0:${dur}[a]`);
  args.push('-filter_complex', partes.join(';'), '-map', '[v]', '-map', '[a]', '-t', String(dur), '-r', String(FPS), ...encoder, '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', saida);
  return args;
}

async function escolherEncoder(final: boolean): Promise<string[]> {
  const pref = lerConfig().encoder;
  const gpu = pref === 'gpu' || (pref === 'auto' && (await temGpu()));
  if (gpu) return ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', final ? '21' : '18', '-b:v', '0', '-pix_fmt', 'yuv420p'];
  return ['-c:v', 'libx264', '-preset', final ? 'medium' : 'veryfast', '-crf', final ? '20' : '17', '-pix_fmt', 'yuv420p'];
}

async function emParalelo<T>(itens: T[], limite: number, fn: (item: T, i: number) => Promise<void>): Promise<void> {
  let prox = 0;
  const trabalhadores = Array.from({ length: Math.min(limite, itens.length) }, async () => {
    while (prox < itens.length) {
      const i = prox++;
      await fn(itens[i], i);
    }
  });
  await Promise.all(trabalhadores);
}

export async function exportar(p: Projeto, aoProgresso: (etapa: string, atual: number, total: number) => void, nomeArquivo?: string): Promise<Exportacao> {
  if (!p.cenas.length) throw new Error('O projeto não tem cenas.');
  const [w, h] = DIMENSOES[p.formato];
  const tmp = join(pastaProjeto(p.id), 'render');
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  const enc = await escolherEncoder(false);
  let feitas = 0;
  const total = p.cenas.length + 1;
  await emParalelo(p.cenas, 3, async (c, i) => {
    await executar(argsCena(p, c, join(tmp, `cena${String(i).padStart(3, '0')}.mp4`), enc));
    aoProgresso('Montando cenas', ++feitas, total);
  });

  const cenasReais = p.cenas.map((c) => ({ ...c, duracao: quadros(c.duracao) / FPS }));
  const duracaoTotal = cenasReais.reduce((s, c) => s + c.duracao, 0);
  writeFileSync(join(tmp, 'lista.txt'), p.cenas.map((_, i) => `file 'cena${String(i).padStart(3, '0')}.mp4'`).join('\n'));
  writeFileSync(join(tmp, 'legenda.ass'), gerarAss(cenasReais, p.legenda, w, h));

  const saidaDir = lerConfig().pastaSaida;
  mkdirSync(saidaDir, { recursive: true });
  const nome = (nomeArquivo || `${p.nome}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}`).replace(/[<>:"/\\|?*]/g, '_');
  const saida = join(saidaDir, `${nome}.mp4`);

  const args = ['-f', 'concat', '-safe', '0', '-i', 'lista.txt'];
  let filtroAudio = '[0:a]anull[voz]';
  if (p.musica) {
    args.push('-stream_loop', '-1', '-i', p.musica);
    filtroAudio = p.abaixarMusicaNaFala
      ? `[0:a]asplit[voz0][chave];[1:a]aresample=48000,aformat=channel_layouts=stereo,volume=${p.volumeMusica}[m];[m][chave]sidechaincompress=threshold=0.03:ratio=8:attack=30:release=500[md];[voz0][md]amix=inputs=2:normalize=0:duration=first[voz]`
      : `[1:a]aresample=48000,aformat=channel_layouts=stereo,volume=${p.volumeMusica}[m];[0:a][m]amix=inputs=2:normalize=0:duration=first[voz]`;
  }
  const encFinal = await escolherEncoder(true);
  args.push(
    '-filter_complex',
    `[0:v]ass=legenda.ass[v];${filtroAudio};[voz]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]`,
    '-map',
    '[v]',
    '-map',
    '[a]',
    '-t',
    duracaoTotal.toFixed(3),
    ...encFinal,
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-movflags',
    '+faststart',
    saida,
  );
  await executar(args, { cwd: tmp, aoProgresso: (s) => aoProgresso(`Finalizando (${Math.round((s / duracaoTotal) * 100)}%)`, feitas, total) });
  aoProgresso('Pronto', total, total);
  rmSync(tmp, { recursive: true, force: true });
  return { arquivo: saida, em: new Date().toISOString(), duracao: duracaoTotal, tamanhoMB: Math.round((statSync(saida).size / 1048576) * 10) / 10 };
}
