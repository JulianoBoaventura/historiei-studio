// Monta o vídeo final: um clipe por cena (movimento + filtro) e depois junta tudo com legenda e música.
import { mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Cena, Exportacao, Filtro, Movimento, Projeto } from '../shared/types';
import { XFADE, duracaoTransicao } from '../shared/estilo';
import { animacaoValida, fatorLento } from '../shared/animacao';
import { trechoVideo } from '../shared/trecho';
import { DIMENSOES } from '../shared/types';
import { executar, temGpu } from './ffmpeg';
import { gerarAss } from './legenda';
import { lerConfig, pastaProjeto } from './store';

export const FPS = 30;

/** d = quadros por imagem de entrada: n para foto parada, 1 para vídeo (clipe animado). */
export function movimentoFiltro(m: Movimento, n: number, w: number, h: number, d = n): string {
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
  return `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},zoompan=z='${z}':x='${x}':y='${y}':d=${d}:s=${w}x${h}:fps=${FPS}`;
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

export function quadros(dur: number): number {
  return Math.max(1, Math.round(dur * FPS));
}

/** Arquivos que o render de uma cena produz. */
export interface SaidasCena {
  /** parte principal (depois da transição de entrada até o fim da cena) */
  meio: string;
  /** primeiros quadros, que serão misturados com o fim da cena anterior */
  inicio?: string;
  /** quadros extras depois do fim, usados na transição para a próxima cena */
  fim?: string;
  /** voz + som da cena, com a duração exata da cena */
  audio: string;
}

/**
 * Renderiza uma cena (movimento + filtro) e já a separa nos pedaços da transição.
 * qEntrada/qSaida: quadros da transição de entrada e de saída (0 = corte seco).
 */
export function argsCena(p: Projeto, c: Cena, saidas: SaidasCena, encoder: string[], qEntrada = 0, qSaida = 0): string[] {
  const [w, h] = DIMENSOES[p.formato];
  const nCena = quadros(c.duracao);
  const durAudio = nCena / FPS;
  const n = nCena + qSaida;
  const dur = n / FPS;
  const args: string[] = [];
  const isVideo = c.midiaTipo === 'video' && c.midia;
  const trecho = isVideo ? trechoVideo(c) : undefined;
  // clipe animado pela IA: entra no lugar da foto, com um movimento de câmera suave por cima
  const anim = !isVideo && animacaoValida(c) && c.animacao ? c.animacao : undefined;
  if (!c.midia) args.push('-f', 'lavfi', '-i', `color=c=black:s=${w}x${h}:r=${FPS}`);
  else if (isVideo) {
    // lance: começa no ponto escolhido dentro do vídeo baixado
    // vídeo: só o trecho escolhido (do início ao fim marcados no editor)
    if (trecho!.inicio > 0) args.push('-ss', trecho!.inicio.toFixed(3));
    if (trecho!.fim !== undefined) args.push('-t', (trecho!.fim - trecho!.inicio).toFixed(3));
    args.push('-i', c.midia);
  }
  else if (anim) args.push('-i', anim);
  else args.push('-loop', '1', '-framerate', String(FPS), '-i', c.midia);
  let ia = 1;
  if (c.audio) {
    args.push('-i', c.audio);
    ia++;
  }
  args.push('-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo');
  const silencio = ia;

  // vídeo deitado num vídeo em pé: inteiro no meio, com o próprio vídeo desfocado atrás
  const faixa = !!isVideo && c.enquadramento === 'faixa';
  const v: string[] = [];
  if (!c.midia) v.push(`trim=duration=${dur}`);
  else if (isVideo) {
    if (!faixa) v.push(`scale=${w}:${h}:force_original_aspect_ratio=increase`, `crop=${w}:${h}`);
    // trecho mais curto que a fala: câmera lenta (até 2×) e depois o último quadro parado
    v.push(`setpts=${trecho!.lento.toFixed(4)}*(PTS-STARTPTS)`, `fps=${FPS}`, `tpad=stop_mode=clone:stop_duration=${dur}`, `trim=duration=${dur}`, 'setpts=PTS-STARTPTS');
  }
  else if (anim) {
    const lento = fatorLento(c.duracao, c.animacaoDur ?? 0);
    v.push(
      `setpts=${lento.toFixed(4)}*(PTS-STARTPTS)`,
      `fps=${FPS}`,
      `tpad=stop_mode=clone:stop_duration=${dur}`,
      `trim=duration=${dur}`,
      'setpts=PTS-STARTPTS',
      movimentoFiltro(c.movimento, n, w, h, 1),
    );
  } else v.push(movimentoFiltro(c.movimento, n, w, h));
  v.push(...filtroCor(p.filtro, p.grao, p.vinheta));
  v.push('setsar=1', 'format=yuv420p');

  // pedaços: [0, qEntrada) início · [qEntrada, nCena) meio · [nCena, n) fim
  const pedacos: Array<[string, number, number]> = [];
  if (qEntrada > 0 && saidas.inicio) pedacos.push([saidas.inicio, 0, qEntrada]);
  pedacos.push([saidas.meio, qEntrada, nCena]);
  if (qSaida > 0 && saidas.fim) pedacos.push([saidas.fim, nCena, n]);
  const partes: string[] = faixa ? [filtroFaixa(w, h)] : [];
  partes.push(`${faixa ? '[base]' : '[0:v]'}${v.join(',')}${pedacos.length > 1 ? `,split=${pedacos.length}${pedacos.map((_, k) => `[s${k}]`).join('')}` : '[s0]'}`);
  pedacos.forEach(([, a, b], k) => partes.push(`[s${k}]trim=start_frame=${a}:end_frame=${b},setpts=PTS-STARTPTS[v${k}]`));

  const mix: string[] = [];
  // async=1 preenche com silêncio qualquer buraco no tempo do áudio (assim nenhuma fala some na emenda)
  const ajustar = 'aresample=48000:async=1:first_pts=0,aformat=sample_fmts=fltp:channel_layouts=stereo';
  if (c.audio) {
    partes.push(`[1:a]${ajustar}[narr]`);
    mix.push('[narr]');
  }
  if (isVideo && (c.volumeVideo ?? 0) > 0) {
    const tempo = trecho && trecho.lento > 1 ? `atempo=${(1 / trecho.lento).toFixed(4)},` : '';
    partes.push(`[0:a]${tempo}volume=${c.volumeVideo},${ajustar}[orig]`);
    mix.push('[orig]');
  }
  partes.push(`[${silencio}:a]${ajustar}[sil]`);
  mix.push('[sil]');
  // duração exata em amostras: a soma das cenas bate com o vídeo, sem sobra nem falta
  const amostras = Math.round(durAudio * 48000);
  partes.push(`${mix.join('')}amix=inputs=${mix.length}:normalize=0:duration=longest,asetpts=N/SR/TB,apad,atrim=end_sample=${amostras},asetpts=N/SR/TB[a]`);
  args.push('-filter_complex', partes.join(';'));
  pedacos.forEach(([arq, a, b], k) => args.push('-map', `[v${k}]`, '-frames:v', String(b - a), '-r', String(FPS), ...encoder, '-an', arq));
  args.push('-map', '[a]', '-c:a', 'pcm_s16le', '-ar', '48000', saidas.audio);
  return args;
}

/** Enquadramento "faixa": o vídeo inteiro no meio e uma cópia ampliada e desfocada no fundo. Termina no rótulo [base]. */
export function filtroFaixa(w: number, h: number): string {
  return `[0:v]split[fx_bg][fx_fg];[fx_bg]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},boxblur=24:2,eq=brightness=-0.12[fx_b];[fx_fg]scale=${w}:${h}:force_original_aspect_ratio=decrease:force_divisible_by=2[fx_f];[fx_b][fx_f]overlay=(W-w)/2:(H-h)/2[base]`;
}

/** Mistura o fim da cena anterior com o começo da próxima (transição cruzada). */
export function argsTransicao(fimAnterior: string, inicioAtual: string, efeito: string, quadrosTransicao: number, saida: string, encoder: string[]): string[] {
  const d = (quadrosTransicao / FPS).toFixed(4);
  return [
    '-i',
    fimAnterior,
    '-i',
    inicioAtual,
    '-filter_complex',
    `[0:v]fps=${FPS},settb=1/${FPS},setpts=PTS-STARTPTS[a];[1:v]fps=${FPS},settb=1/${FPS},setpts=PTS-STARTPTS[b];[a][b]xfade=transition=${efeito}:duration=${d}:offset=0,format=yuv420p[v]`,
    '-map',
    '[v]',
    '-frames:v',
    String(quadrosTransicao),
    ...encoder,
    saida,
  ];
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
  const cenasReais = p.cenas.map((c) => ({ ...c, duracao: quadros(c.duracao) / FPS }));
  const qTrans = cenasReais.map((_, i) => Math.round(duracaoTransicao(p, cenasReais, i, FPS) * FPS));
  const arq = (i: number, parte: string): string => join(tmp, `c${String(i).padStart(3, '0')}-${parte}`);
  const n = p.cenas.length;
  let feitas = 0;
  const total = n + 1;
  await emParalelo(p.cenas, 3, async (c, i) => {
    const saidas: SaidasCena = { meio: arq(i, 'meio.mp4'), inicio: arq(i, 'inicio.mp4'), fim: arq(i, 'fim.mp4'), audio: arq(i, 'voz.wav') };
    await executar(argsCena(p, c, saidas, enc, qTrans[i], qTrans[i + 1] ?? 0));
    aoProgresso('Montando cenas', ++feitas, total);
  });
  // transições: cada uma só mexe em poucos quadros (pouca memória, mesmo com muitas cenas)
  const transicoes = cenasReais.map((_, i) => i).filter((i) => qTrans[i] > 0);
  await emParalelo(transicoes, 3, async (i) => {
    const efeito = XFADE[p.cenas[i].transicao as keyof typeof XFADE] ?? 'fade';
    await executar(argsTransicao(arq(i - 1, 'fim.mp4'), arq(i, 'inicio.mp4'), efeito, qTrans[i], arq(i, 'trans.mp4'), enc));
  });
  const ordem: string[] = [];
  cenasReais.forEach((_, i) => {
    if (qTrans[i] > 0) ordem.push(arq(i, 'trans.mp4'));
    ordem.push(arq(i, 'meio.mp4'));
  });
  const lista = (arquivos: string[]): string => arquivos.map((f) => `file '${f.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n');
  writeFileSync(join(tmp, 'video.txt'), lista(ordem));
  writeFileSync(join(tmp, 'voz.txt'), lista(cenasReais.map((_, i) => arq(i, 'voz.wav'))));

  const duracaoTotal = cenasReais.reduce((s, c) => s + c.duracao, 0);
  writeFileSync(join(tmp, 'legenda.ass'), gerarAss(p.semCarimbo ? cenasReais.map((c) => ({ ...c, carimbo: undefined })) : cenasReais, p.legenda, w, h));

  const saidaDir = lerConfig().pastaSaida;
  mkdirSync(saidaDir, { recursive: true });
  const nome = (nomeArquivo || `${p.nome}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}`).replace(/[<>:"/\\|?*]/g, '_');
  const saida = join(saidaDir, `${nome}.mp4`);

  const args = ['-f', 'concat', '-safe', '0', '-i', 'video.txt', '-f', 'concat', '-safe', '0', '-i', 'voz.txt'];
  // tempos refeitos pela contagem de amostras/quadros: o FFmpeg não vê buracos nas emendas das cenas
  let filtroAudio = '[1:a]asetpts=N/SR/TB[voz]';
  if (p.musica) {
    args.push('-stream_loop', '-1', '-i', p.musica);
    const m = `[2:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,asetpts=N/SR/TB,volume=${p.volumeMusica}[m]`;
    filtroAudio = p.abaixarMusicaNaFala
      ? `[1:a]asetpts=N/SR/TB,asplit[voz0][chave];${m};[m][chave]sidechaincompress=threshold=0.03:ratio=8:attack=30:release=500[md];[voz0][md]amix=inputs=2:normalize=0:duration=first[voz]`
      : `${m};[1:a]asetpts=N/SR/TB[voz1];[voz1][m]amix=inputs=2:normalize=0:duration=first[voz]`;
  }
  const encFinal = await escolherEncoder(true);
  args.push(
    '-filter_complex',
    `[0:v]setpts=N/(${FPS}*TB),ass=legenda.ass[v];${filtroAudio};[voz]asetpts=N/SR/TB,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,asetpts=N/SR/TB[a]`,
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
