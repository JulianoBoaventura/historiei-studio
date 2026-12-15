// Cortes de jogador: busca vídeos de melhores momentos, baixa (720p), acha os trechos bons e distribui nas cenas.
import { spawn } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { app } from 'electron';
import type { Cena, Lance, Projeto, VideoBusca } from '../shared/types';
import { escolherMomentos, momentosDasTrocas, type QuadroCandidato } from '../shared/cortes';
import { binario, duracaoMidia, executar } from './ffmpeg';
import { escolherLancesComIa } from './ai';
import { pastaProjeto } from './store';

/** ID de vídeo do YouTube (nunca começa com "-", então não vira opção do yt-dlp). */
const ID_YT = /^[\w-]{6,20}$/;

const YTDLP_URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe';

/** Roda um programa com tempo máximo. aoLinha recebe cada linha do stdout (e do stderr, se linhasErro). */
function rodar(exe: string, args: string[], op: { aoLinha?: (l: string) => void; linhasErro?: boolean; limiteMs?: number } = {}): Promise<string> {
  return new Promise((ok, falha) => {
    const p = spawn(exe, args, { windowsHide: true });
    let out = '';
    let err = '';
    const timer = setTimeout(() => p.kill(), op.limiteMs ?? 10 * 60_000);
    const linhas = (s: string): void => s.split(/\r?\n|\r/).filter(Boolean).forEach((l) => op.aoLinha?.(l));
    p.stdout.on('data', (d: Buffer) => {
      const s = d.toString();
      if (op.aoLinha) linhas(s);
      else out += s;
    });
    p.stderr.on('data', (d: Buffer) => {
      const s = d.toString();
      if (op.linhasErro) linhas(s);
      err = (err + s).slice(-3000);
    });
    p.on('error', (e) => (clearTimeout(timer), falha(e)));
    p.on('close', (c, sinal) => {
      clearTimeout(timer);
      if (c === 0) ok(out);
      else falha(new Error(sinal ? 'demorou demais e foi cancelado' : err.split('\n').filter(Boolean).slice(-2).join(' | ') || `código ${c}`));
    });
  });
}

let ytdlpCache = '';

/** yt-dlp: o baixado pelo app, o do PC (PATH) ou baixa uma vez para a pasta do app. */
export async function ytdlp(): Promise<string> {
  if (ytdlpCache) return ytdlpCache;
  const local = join(app.getPath('userData'), 'bin', 'yt-dlp.exe');
  if (existsSync(local)) return (ytdlpCache = local);
  try {
    await rodar('yt-dlp', ['--version'], { limiteMs: 20_000 });
    return (ytdlpCache = 'yt-dlp');
  } catch {
    /* não está no PATH: baixa */
  }
  if (process.platform !== 'win32') throw new Error('Instale o yt-dlp (https://github.com/yt-dlp/yt-dlp) para baixar os lances.');
  mkdirSync(dirname(local), { recursive: true });
  const r = await fetch(YTDLP_URL, { signal: AbortSignal.timeout(180_000) });
  if (!r.ok || !r.body) throw new Error(`Não consegui baixar o yt-dlp (erro ${r.status}).`);
  const tmp = `${local}.baixando`;
  await pipeline(Readable.fromWeb(r.body as never), createWriteStream(tmp));
  renameSync(tmp, local);
  return (ytdlpCache = local);
}

/** Busca no YouTube vídeos de melhores momentos (sem chave). */
export async function buscarVideos(consulta: string, quantos = 8): Promise<VideoBusca[]> {
  const q = consulta.trim();
  if (!q) throw new Error('Escreva o que buscar (ex.: "Yuri Alberto gols 2026").');
  const out = await rodar(await ytdlp(), [`ytsearch${quantos}:${q}`, '--flat-playlist', '--no-warnings', '--print', '%(id)s\x1f%(title)s\x1f%(channel)s\x1f%(duration)s'], { limiteMs: 90_000 });
  return out
    .split(/\r?\n/)
    .map((l) => l.split('\x1f'))
    .filter((c) => c.length >= 4 && ID_YT.test(c[0]))
    .map(([id, titulo, canal, dur]) => ({ id, titulo, canal: canal === 'NA' ? '' : canal, duracao: Number(dur) || 0, url: `https://www.youtube.com/watch?v=${id}` }));
}

const pastaLances = (p: Projeto): string => {
  const d = join(pastaProjeto(p.id), 'lances');
  mkdirSync(d, { recursive: true });
  return d;
};

/** Baixa um vídeo (até 720p e 25 min) e acha os trechos bons pelas trocas de câmera. */
export async function baixarLance(p: Projeto, v: Pick<VideoBusca, 'id' | 'titulo' | 'url'>, aoProgresso?: (pct: number) => void): Promise<Lance> {
  if (!ID_YT.test(v.id) || v.id.startsWith('-')) throw new Error('Vídeo inválido.');
  const pasta = pastaLances(p);
  const id = v.id;
  // a URL é montada aqui a partir do ID (nunca usa texto vindo de fora como argumento)
  const url = `https://www.youtube.com/watch?v=${id}`;
  const destino = join(pasta, `${id}.mp4`);
  if (!existsSync(destino)) {
    const ff = binario('ffmpeg');
    const args = [
      '-f',
      'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/bv*[height<=720]+ba/b',
      '--merge-output-format',
      'mp4',
      '--no-playlist',
      '--match-filter',
      'duration < 1500',
      '--newline',
      '--no-warnings',
      '-o',
      join(pasta, `${id}.%(ext)s`),
    ];
    if (isAbsolute(ff)) args.push('--ffmpeg-location', dirname(ff));
    args.push('--', url);
    const aoLinha = (l: string): void => {
      const m = /\[download\]\s+([\d.]+)%/.exec(l);
      if (m && aoProgresso) aoProgresso(Number(m[1]));
    };
    try {
      await rodar(await ytdlp(), args, { aoLinha });
    } catch (e) {
      // o YouTube muda e o yt-dlp velho para de funcionar: atualiza uma vez e tenta de novo
      const exe = await ytdlp();
      let atualizou = false;
      if (exe !== 'yt-dlp') atualizou = await rodar(exe, ['-U'], { limiteMs: 120_000 }).then(() => true, () => false);
      try {
        if (!atualizou) throw e;
        await rodar(exe, args, { aoLinha });
      } catch (e2) {
        for (const f of readdirSync(pasta)) if (f.startsWith(`${id}.`)) rmSync(join(pasta, f), { force: true });
        throw new Error(`Não consegui baixar "${v.titulo}": ${(e2 as Error).message.slice(0, 200)}`);
      }
    }
    if (!existsSync(destino)) {
      const outro = readdirSync(pasta).find((f) => f.startsWith(`${id}.`) && /\.(mp4|mkv|webm)$/.test(f) && !/\.f\d+\.|\.temp\./.test(f));
      if (!outro) throw new Error(`O vídeo "${v.titulo}" foi pulado (mais de 25 min ou indisponível).`);
      renameSync(join(pasta, outro), destino);
    }
  }
  const duracao = await duracaoMidia(destino);
  const momentos = await detectarMomentos(destino, duracao);
  return { id, titulo: v.titulo, url, arquivo: destino, duracao, momentos };
}

/** Trocas de câmera (filtro "scene" do FFmpeg) viram trechos de 2,5 a 6 s. */
export async function detectarMomentos(arquivo: string, duracao: number): Promise<Lance['momentos']> {
  const trocas: number[] = [];
  const pretos: Array<[number, number]> = [];
  try {
    // lê linha a linha (o log inteiro de um vídeo longo é grande demais para guardar)
    // blackdetect marca as telas pretas/fades (entre um gol e outro) para não virarem lance
    await rodar(
      binario('ffmpeg'),
      ['-hide_banner', '-nostats', '-i', arquivo, '-an', '-vf', "scale=320:-2,blackdetect=d=0.15:pix_th=0.12:pic_th=0.9,select='gt(scene,0.32)',showinfo", '-f', 'null', '-'],
      {
        linhasErro: true,
        limiteMs: 5 * 60_000,
        aoLinha: (l) => {
          const t = /pts_time:([\d.]+)/.exec(l);
          if (t) trocas.push(Number(t[1]));
          const b = /black_start:([\d.]+)\s+black_end:([\d.]+)/.exec(l);
          if (b) pretos.push([Number(b[1]), Number(b[2])]);
        },
      },
    );
  } catch {
    /* sem detecção: usa trechos fixos */
  }
  return momentosDasTrocas(trocas.filter(Number.isFinite), duracao, pretos);
}

/** Tira um quadro do vídeo (jpg). */
async function quadro(arquivo: string, t: number, saida: string, largura?: number): Promise<string> {
  await executar(['-ss', t.toFixed(2), '-i', arquivo, '-frames:v', '1', ...(largura ? ['-vf', `scale=${largura}:-2`] : []), '-q:v', '3', saida]);
  return saida;
}

const enquadramentoPadrao = (p: Projeto, c: Cena): Cena['enquadramento'] => c.enquadramento ?? (p.formato === '16:9' ? 'preencher' : 'faixa');

/** Coloca lances e fotos nas cenas que pedem (visual "lance" ou "foto"). Claude escolhe olhando os quadros, se tiver chave. */
export async function distribuirLances(p: Projeto, so?: string[]): Promise<Cena[]> {
  const lances = (p.lances ?? []).filter((l) => existsSync(l.arquivo) && l.momentos.length);
  if (!lances.length) throw new Error('Baixe pelo menos um vídeo de lances primeiro (botão "Buscar lances").');
  const alvo = p.cenas.map((c, i) => ({ c, i })).filter(({ c }) => (c.visual === 'lance' || c.visual === 'foto') && (!so || so.includes(c.id)));
  if (!alvo.length) return p.cenas;
  // candidatos: até 30 trechos, espalhados entre os vídeos
  const cand: QuadroCandidato[] = [];
  // vez de cada vídeo (round-robin), andando pelo vídeo todo, até 30 candidatos
  const porVideo = Math.max(1, Math.ceil(30 / lances.length));
  const passos = lances.map((l) => Math.max(1, Math.floor(l.momentos.length / porVideo)));
  for (let r = 0; cand.length < 30 && r < porVideo; r++)
    lances.forEach((l, li) => {
      const k = r * passos[li];
      if (cand.length < 30 && k < l.momentos.length) cand.push({ n: cand.length + 1, lance: li, momento: k });
    });
  // uma cena só ("outra foto"/"outro lance"): começa de um ponto aleatório para não repetir a mesma escolha
  if (so?.length === 1 && cand.length > 1) {
    const k = 1 + Math.floor(Math.random() * (cand.length - 1));
    cand.push(...cand.splice(0, k));
  }
  const tmp = join(pastaLances(p), 'quadros');
  mkdirSync(tmp, { recursive: true });
  let escolha: Record<number, number> | null = null;
  try {
    const quadros: Array<{ n: number; arquivo: string }> = [];
    for (const q of cand) {
      const l = lances[q.lance];
      const m = l.momentos[q.momento];
      quadros.push({ n: q.n, arquivo: await quadro(l.arquivo, m.t + m.d / 2, join(tmp, `q${q.n}.jpg`), 320) });
    }
    escolha = await escolherLancesComIa(
      p.personagem ?? '',
      alvo.map(({ c, i }) => ({ i: i + 1, texto: c.texto, pedido: c.prompt, visual: c.visual ?? 'lance' })),
      quadros,
    );
  } catch {
    escolha = null;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  const usados = escolherMomentos(
    alvo.map(({ i }) => i + 1),
    cand,
    escolha,
  );
  const cenas = [...p.cenas];
  const midia = join(pastaProjeto(p.id), 'midia');
  mkdirSync(midia, { recursive: true });
  for (const { c, i } of alvo) {
    const q = usados[i + 1];
    if (!q) continue;
    const l = lances[q.lance];
    const m = l.momentos[q.momento];
    if (c.visual === 'foto') {
      const arq = await quadro(l.arquivo, m.t + m.d / 2, join(midia, `foto-${c.id}-${Date.now().toString(36)}.jpg`));
      cenas[i] = { ...c, midia: arq, midiaTipo: 'imagem', inicioVideo: undefined, fimVideo: undefined, animacao: undefined, animacaoDe: undefined };
    } else {
      cenas[i] = {
        ...c,
        midia: l.arquivo,
        midiaTipo: 'video',
        inicioVideo: Math.round(m.t * 100) / 100,
        fimVideo: undefined,
        volumeVideo: 0,
        enquadramento: enquadramentoPadrao(p, c),
        movimento: 'parado',
        animacao: undefined,
        animacaoDe: undefined,
      };
    }
  }
  return cenas;
}

/** Troca o lance de uma cena pelo próximo trecho ainda não usado. */
export function trocarLance(p: Projeto, cenaId: string): Cena {
  const c = p.cenas.find((x) => x.id === cenaId);
  if (!c) throw new Error('Cena não encontrada.');
  const lances = (p.lances ?? []).filter((l) => existsSync(l.arquivo) && l.momentos.length);
  if (!lances.length) throw new Error('Baixe os lances primeiro.');
  const chave = (arq: string | undefined, t: number | undefined): string => `${arq}@${Math.round((t ?? -1) * 100) / 100}`;
  const usados = new Set(p.cenas.filter((x) => x.midiaTipo === 'video' && x.id !== c.id).map((x) => chave(x.midia, x.inicioVideo)));
  const todos = lances.flatMap((l) => l.momentos.map((m) => ({ l, m })));
  const atual = todos.findIndex(({ l, m }) => chave(l.arquivo, m.t) === chave(c.midia, c.inicioVideo));
  for (let k = 1; k <= todos.length; k++) {
    const { l, m } = todos[(atual + k + todos.length) % todos.length];
    if (usados.has(chave(l.arquivo, m.t)) || chave(l.arquivo, m.t) === chave(c.midia, c.inicioVideo)) continue;
    return { ...c, visual: 'lance', midia: l.arquivo, midiaTipo: 'video', inicioVideo: Math.round(m.t * 100) / 100, volumeVideo: 0, enquadramento: enquadramentoPadrao(p, c), movimento: 'parado', animacao: undefined, animacaoDe: undefined };
  }
  throw new Error('Não há outro trecho livre. Baixe mais um vídeo de lances.');
}

/** Apaga o vídeo baixado de um lance (só dentro da pasta de lances do projeto). */
export function apagarLance(p: Projeto, l: Lance): void {
  const pasta = resolve(pastaLances(p));
  const alvo = resolve(l.arquivo);
  if (!alvo.startsWith(pasta + sep)) throw new Error('Esse arquivo não é um lance deste projeto.');
  rmSync(alvo, { force: true });
}
