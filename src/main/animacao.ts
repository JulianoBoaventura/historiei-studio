// Anima a imagem de cada cena com IA no próprio PC: LTX-Video 2B (distilled) rodando no ComfyUI portátil,
// usando a placa NVIDIA. Grátis e sem limite. Instalação só com o OK do usuário (são ~13,6 GB para baixar).
import { app } from 'electron';
import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { copyFileSync, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, statfsSync, writeFileSync, appendFileSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { path7za } from '7zip-bin';
import type { Cena, Projeto, StatusAnimacao } from '../shared/types';
import {
  COMFY_URL,
  COMFY_VERSAO,
  ESPACO_NECESSARIO_GB,
  FPS_ANIMACAO,
  MODELO_ARQ,
  MODELO_URL,
  NEGATIVO_ANIMACAO,
  TEXTO_ARQ,
  TEXTO_URL,
  VRAM_MINIMA_GB,
  fluxoComfy,
  lerPlaca,
  promptAnimacao,
  quadrosAnimacao,
  resolucaoAnimacao,
} from '../shared/animacao';
import { pastaProjeto } from './store';

const PORTA = 8189;
const URL_COMFY = `http://127.0.0.1:${PORTA}`;

// ---------- pastas ----------
/** Fica no disco local (não no perfil "Roaming"): são ~20 GB. */
export function pastaIa(): string {
  const local = process.env.LOCALAPPDATA;
  return local ? join(local, 'HISTORIEI Studio', 'ia-video') : join(app.getPath('userData'), 'ia-video');
}
const pastaComfy = (): string => join(pastaIa(), 'ComfyUI_windows_portable');
const python = (): string => join(pastaComfy(), 'python_embeded', process.platform === 'win32' ? 'python.exe' : 'python');
const raizComfy = (): string => join(pastaComfy(), 'ComfyUI');
const arqModelo = (): string => join(raizComfy(), 'models', 'checkpoints', MODELO_ARQ);
const arqTexto = (): string => join(raizComfy(), 'models', 'text_encoders', TEXTO_ARQ);
const marcaPronto = (): string => join(pastaIa(), 'pronto.json');
const arqLog = (): string => join(pastaIa(), 'comfyui.log');

export function instalado(): boolean {
  return existsSync(marcaPronto()) && existsSync(python()) && existsSync(arqModelo()) && existsSync(arqTexto());
}

// ---------- estado (vai para a interface) ----------
let aviso: (s: StatusAnimacao) => void = () => undefined;
export function aoMudar(fn: (s: StatusAnimacao) => void): void {
  aviso = fn;
}

let instalando = false;
let etapa: string | undefined;
let fracao: number | undefined;
let erroInstalacao: string | undefined;
let estadoServidor: StatusAnimacao['servidor'] = 'parado';
let placaCache: { nome: string; vramGB: number } | null | undefined;

function placa(): Promise<{ nome: string; vramGB: number } | null> {
  if (placaCache !== undefined) return Promise.resolve(placaCache);
  return new Promise((ok) => {
    execFile('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader'], { windowsHide: true, timeout: 15_000 }, (err, out) => {
      placaCache = err ? null : lerPlaca(String(out));
      ok(placaCache);
    });
  });
}

function espacoLivreGB(pasta: string): number {
  let d = pasta;
  while (!existsSync(d) && dirname(d) !== d) d = dirname(d);
  try {
    const s = statfsSync(d);
    return Math.round(((s.bavail * s.bsize) / 1024 ** 3) * 10) / 10;
  } catch {
    return 0;
  }
}

export async function status(): Promise<StatusAnimacao> {
  const pl = await placa();
  return {
    placa: pl?.nome ?? 'nenhuma placa NVIDIA encontrada',
    vramGB: pl?.vramGB ?? 0,
    compativel: !!pl && pl.vramGB >= VRAM_MINIMA_GB,
    instalado: instalado(),
    pasta: pastaIa(),
    espacoLivreGB: espacoLivreGB(pastaIa()),
    instalando,
    etapa,
    fracao,
    erro: erroInstalacao,
    servidor: estadoServidor,
  };
}

const avisar = (): void => void status().then(aviso);

// ---------- instalação ----------
/** Baixa com retomada: se a internet cair, continua de onde parou (arquivo .parte). */
async function baixar(url: string, destino: string, aoProgresso: (feito: number, total: number) => void): Promise<void> {
  if (existsSync(destino)) return;
  mkdirSync(dirname(destino), { recursive: true });
  const parte = `${destino}.parte`;
  for (let tentativa = 0; tentativa < 6; tentativa++) {
    const ja = existsSync(parte) ? statSync(parte).size : 0;
    try {
      const r = await fetch(url, { headers: ja ? { Range: `bytes=${ja}-` } : {}, redirect: 'follow' });
      if (r.status === 416) break; // já estava completo
      if (!r.ok || !r.body) throw new Error(`erro ${r.status} ao baixar ${basename(destino)}`);
      const continuando = r.status === 206 && ja > 0;
      const resto = Number(r.headers.get('content-length') ?? 0);
      const total = (continuando ? ja : 0) + resto;
      let feito = continuando ? ja : 0;
      let ultimo = 0;
      const corpo = Readable.fromWeb(r.body as import('node:stream/web').ReadableStream);
      corpo.on('data', (b: Buffer) => {
        feito += b.length;
        if (Date.now() - ultimo > 500) {
          ultimo = Date.now();
          aoProgresso(feito, total);
        }
      });
      await pipeline(corpo, createWriteStream(parte, { flags: continuando ? 'a' : 'w' }));
      if (total && statSync(parte).size < total) throw new Error('download incompleto');
      break;
    } catch (e) {
      if (tentativa === 5) throw new Error(`Não consegui baixar ${basename(destino)}: ${e instanceof Error ? e.message : e}. Clique em "Instalar" de novo: o download continua de onde parou.`);
      await new Promise((ok) => setTimeout(ok, 3000 * (tentativa + 1)));
    }
  }
  renameSync(parte, destino);
}

function caminho7za(): string {
  return path7za.replace('app.asar', 'app.asar.unpacked');
}

function extrair(arquivo: string, destino: string, aoProgresso: (f: number) => void): Promise<void> {
  return new Promise((ok, falha) => {
    const p = spawn(caminho7za(), ['x', arquivo, `-o${destino}`, '-y', '-bsp1'], { windowsHide: true });
    let log = '';
    const ler = (d: Buffer): void => {
      const s = d.toString();
      log = (log + s).slice(-2000);
      const m = /(\d+)%/.exec(s);
      if (m) aoProgresso(Number(m[1]) / 100);
    };
    p.stdout.on('data', ler);
    p.stderr.on('data', ler);
    p.on('error', (e) => falha(new Error(`Não consegui abrir o 7-Zip do app: ${e.message}`)));
    p.on('close', (c) => (c === 0 ? ok() : falha(new Error(`Falha ao descompactar o ComfyUI (código ${c}): ${log.trim().split('\n').slice(-3).join(' | ')}`))));
  });
}

/** Instala tudo (ComfyUI portátil + modelo LTX-Video + codificador de texto). Chamado só depois do OK do usuário. */
export async function instalar(): Promise<void> {
  if (instalando || instalado()) return;
  const st = await status();
  if (!st.compativel) throw new Error(`Sua placa (${st.placa}, ${st.vramGB} GB) não aguenta animação local. Precisa de NVIDIA com ${VRAM_MINIMA_GB} GB ou mais.`);
  const temComfy = existsSync(python());
  const precisa = ESPACO_NECESSARIO_GB - (temComfy ? 8 : 0);
  if (st.espacoLivreGB < precisa) throw new Error(`Falta espaço no disco: precisa de ${precisa} GB livres e há ${st.espacoLivreGB} GB em ${pastaIa().slice(0, 3)}.`);
  instalando = true;
  erroInstalacao = undefined;
  // pesos de cada etapa na barra (aprox. pelo tamanho)
  const passos = [
    { nome: 'Baixando o ComfyUI (2,1 GB)', peso: 2.1 },
    { nome: 'Descompactando o ComfyUI', peso: 1 },
    { nome: 'Baixando o modelo de animação LTX-Video (6,3 GB)', peso: 6.34 },
    { nome: 'Baixando o leitor de texto T5 (5,2 GB)', peso: 5.16 },
  ];
  const soma = passos.reduce((s, p) => s + p.peso, 0);
  const marcar = (i: number, f: number): void => {
    etapa = passos[i].nome;
    fracao = (passos.slice(0, i).reduce((s, p) => s + p.peso, 0) + passos[i].peso * Math.min(1, f)) / soma;
    avisar();
  };
  try {
    mkdirSync(pastaIa(), { recursive: true });
    if (!temComfy) {
      const z = join(pastaIa(), 'ComfyUI_windows_portable_nvidia.7z');
      await baixar(COMFY_URL, z, (a, t) => marcar(0, t ? a / t : 0));
      marcar(1, 0);
      await extrair(z, pastaIa(), (f) => marcar(1, f));
      if (!existsSync(python())) throw new Error('O pacote do ComfyUI veio diferente do esperado (python_embeded não encontrado).');
      rmSync(z, { force: true });
    }
    await baixar(MODELO_URL, arqModelo(), (a, t) => marcar(2, t ? a / t : 0));
    await baixar(TEXTO_URL, arqTexto(), (a, t) => marcar(3, t ? a / t : 0));
    writeFileSync(marcaPronto(), JSON.stringify({ comfy: COMFY_VERSAO, modelo: MODELO_ARQ, texto: TEXTO_ARQ, em: new Date().toISOString() }, null, 2));
    etapa = 'Pronto';
    fracao = 1;
  } catch (e) {
    erroInstalacao = e instanceof Error ? e.message : String(e);
    throw e;
  } finally {
    instalando = false;
    avisar();
  }
}

/** Apaga tudo o que a animação instalou (libera ~20 GB). */
export async function desinstalar(): Promise<void> {
  await parar();
  rmSync(pastaIa(), { recursive: true, force: true });
  erroInstalacao = undefined;
  etapa = undefined;
  fracao = undefined;
  avisar();
}

// ---------- servidor ComfyUI ----------
let processo: ChildProcess | null = null;
let iniciando: Promise<void> | null = null;
let logServidor = '';

async function respondendo(): Promise<boolean> {
  try {
    const r = await fetch(`${URL_COMFY}/system_stats`, { signal: AbortSignal.timeout(2000) });
    return r.ok;
  } catch {
    return false;
  }
}

export function iniciar(): Promise<void> {
  if (iniciando) return iniciando;
  iniciando = (async () => {
    if (await respondendo()) {
      estadoServidor = 'pronto';
      return;
    }
    if (!instalado()) throw new ErroNaoInstalado();
    estadoServidor = 'iniciando';
    avisar();
    logServidor = '';
    writeFileSync(arqLog(), `--- ${new Date().toISOString()}\n`, { flag: 'a' });
    const p = spawn(python(), ['-s', join(raizComfy(), 'main.py'), '--port', String(PORTA), '--listen', '127.0.0.1', '--disable-auto-launch'], {
      cwd: pastaComfy(),
      windowsHide: true,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });
    processo = p;
    const guardar = (d: Buffer): void => {
      const s = d.toString();
      logServidor = (logServidor + s).slice(-8000);
      try {
        appendFileSync(arqLog(), s);
      } catch {
        /* sem log em disco */
      }
    };
    p.stdout?.on('data', guardar);
    p.stderr?.on('data', guardar);
    let saiu = false;
    p.on('exit', () => {
      saiu = true;
      if (processo === p) processo = null;
      estadoServidor = 'parado';
      iniciando = null;
      avisar();
    });
    const limite = Date.now() + 300_000;
    while (Date.now() < limite) {
      if (saiu) throw new Error(`O ComfyUI fechou ao iniciar: ${ultimasLinhas()}`);
      if (await respondendo()) {
        estadoServidor = 'pronto';
        avisar();
        return;
      }
      await new Promise((ok) => setTimeout(ok, 1500));
    }
    p.kill();
    throw new Error('O ComfyUI demorou demais para abrir (5 min). Veja o arquivo comfyui.log na pasta da animação.');
  })();
  iniciando.catch(() => {
    iniciando = null;
    estadoServidor = 'parado';
    avisar();
  });
  return iniciando;
}

const ultimasLinhas = (): string =>
  logServidor
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .slice(-4)
    .join(' | ')
    .slice(0, 600);

/** Tira o modelo da placa de vídeo (para o export com NVENC ter memória). */
export async function liberarMemoria(): Promise<void> {
  if (!processo) return;
  await fetch(`${URL_COMFY}/free`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ unload_models: true, free_memory: true }) }).catch(() => undefined);
}

export async function parar(): Promise<void> {
  const p = processo;
  processo = null;
  iniciando = null;
  if (p && !p.killed) p.kill();
  estadoServidor = 'parado';
}

export class ErroNaoInstalado extends Error {
  constructor() {
    super('A animação com IA ainda não está instalada. Abra a aba "Chaves" > "Animação com IA no seu PC" e clique em Instalar.');
  }
}

// ---------- animar uma cena ----------
let fila: Promise<unknown> = Promise.resolve();

/** Anima a imagem da cena e devolve o clipe (uma cena por vez: a placa só aguenta uma). */
export function animarCena(p: Projeto, c: Cena): Promise<Partial<Cena>> {
  const tarefa = fila.then(() => animarAgora(p, c));
  fila = tarefa.catch(() => undefined);
  return tarefa;
}

async function animarAgora(p: Projeto, c: Cena): Promise<Partial<Cena>> {
  if (!c.midia || c.midiaTipo === 'video') throw new Error('A cena precisa de uma imagem para animar.');
  if (!existsSync(c.midia)) throw new Error('A imagem da cena não existe mais. Gere a imagem de novo.');
  await iniciar();
  const stamp = Date.now().toString(36);
  // 1) envia a imagem
  const fd = new FormData();
  fd.append('image', new Blob([readFileSync(c.midia)]), `historiei-${p.id}-${c.id}${extname(c.midia) || '.png'}`);
  fd.append('overwrite', 'true');
  const up = await fetch(`${URL_COMFY}/upload/image`, { method: 'POST', body: fd });
  if (!up.ok) throw new Error(`ComfyUI não aceitou a imagem (erro ${up.status}).`);
  const enviado = (await up.json()) as { name: string; subfolder?: string };
  const imagem = enviado.subfolder ? `${enviado.subfolder}/${enviado.name}` : enviado.name;
  // 2) pede o vídeo
  const [largura, altura] = resolucaoAnimacao(p.formato);
  const quadros = quadrosAnimacao(c.duracao);
  const prefixoArq = `${p.id}-${c.id}-${stamp}`;
  const fluxo = fluxoComfy({
    imagem,
    prompt: promptAnimacao(c, p.estiloVisual),
    negativo: NEGATIVO_ANIMACAO,
    largura,
    altura,
    quadros,
    semente: Math.floor(Math.random() * 1e9),
    prefixo: `historiei/${prefixoArq}`,
  });
  const r = await fetch(`${URL_COMFY}/prompt`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: fluxo, client_id: 'historiei-studio' }) });
  const d = (await r.json().catch(() => ({}))) as { prompt_id?: string; error?: { message?: string }; node_errors?: Record<string, { errors?: Array<{ message?: string; details?: string }> }> };
  if (!r.ok || !d.prompt_id) {
    const det = Object.values(d.node_errors ?? {})
      .flatMap((n) => n.errors ?? [])
      .map((e) => `${e.message ?? ''} ${e.details ?? ''}`.trim())
      .join('; ');
    throw new Error(`ComfyUI recusou o pedido: ${d.error?.message ?? r.status}${det ? ` (${det})` : ''}`);
  }
  // 3) espera terminar (até 20 min por cena)
  const limite = Date.now() + 20 * 60_000;
  while (Date.now() < limite) {
    await new Promise((ok) => setTimeout(ok, 2000));
    if (!processo && !(await respondendo())) throw new Error(`O ComfyUI fechou no meio da animação: ${ultimasLinhas()}`);
    const h = await fetch(`${URL_COMFY}/history/${d.prompt_id}`).then((x) => x.json() as Promise<Record<string, HistoricoComfy>>).catch(() => ({}) as Record<string, HistoricoComfy>);
    const item = h[d.prompt_id];
    if (!item) continue;
    if (item.status?.status_str === 'error') throw new Error(`A animação falhou: ${erroDoHistorico(item)}`);
    if (!item.status?.completed && item.status?.status_str !== 'success') continue;
    const pasta = join(raizComfy(), 'output', 'historiei');
    const arq = existsSync(pasta) ? readdirSync(pasta).find((f) => f.startsWith(prefixoArq) && f.endsWith('.webm')) : undefined;
    if (!arq) throw new Error('O ComfyUI terminou, mas o vídeo não apareceu na pasta output.');
    const destino = join(pastaProjeto(p.id), 'midia', `anim-${c.id}-${stamp}.webm`);
    mkdirSync(dirname(destino), { recursive: true });
    copyFileSync(join(pasta, arq), destino);
    rmSync(join(pasta, arq), { force: true });
    return { animacao: destino, animacaoDe: c.midia, animacaoDur: Math.round((quadros / FPS_ANIMACAO) * 1000) / 1000 };
  }
  throw new Error('A animação passou de 20 minutos. Feche outros programas pesados e tente de novo.');
}

interface HistoricoComfy {
  status?: { status_str?: string; completed?: boolean; messages?: Array<[string, { exception_message?: string; node_type?: string }]> };
}

function erroDoHistorico(h: HistoricoComfy): string {
  const m = h.status?.messages?.find(([tipo]) => tipo === 'execution_error')?.[1];
  const msg = m?.exception_message?.trim() ?? 'erro desconhecido';
  if (/out of memory|CUDA error|allocation/i.test(msg)) return 'a placa de vídeo ficou sem memória. Feche jogos/navegador pesado e tente de novo.';
  return `${m?.node_type ? `${m.node_type}: ` : ''}${msg.slice(0, 300)}`;
}
