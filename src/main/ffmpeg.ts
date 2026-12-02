// Localiza e executa o FFmpeg (usa a placa de vídeo NVIDIA quando existir).
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const exe = (n: string): string => (process.platform === 'win32' ? `${n}.exe` : n);

export function binario(nome: 'ffmpeg' | 'ffprobe'): string {
  const rp = (process as { resourcesPath?: string }).resourcesPath;
  if (rp) {
    const emb = join(rp, 'ffmpeg', exe(nome));
    if (existsSync(emb)) return emb;
  }
  return nome;
}

export function executar(args: string[], opcoes: { cwd?: string; aoProgresso?: (seg: number) => void } = {}): Promise<string> {
  return new Promise((ok, falha) => {
    const p = spawn(binario('ffmpeg'), ['-hide_banner', '-y', ...args], { cwd: opcoes.cwd, windowsHide: true });
    let err = '';
    p.stderr.on('data', (d: Buffer) => {
      const s = d.toString();
      err = (err + s).slice(-6000);
      const m = /time=(\d+):(\d+):(\d+\.\d+)/.exec(s);
      if (m && opcoes.aoProgresso) opcoes.aoProgresso(Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]));
    });
    p.on('error', (e) => falha(new Error(`FFmpeg não encontrado. Instale com "winget install Gyan.FFmpeg" e reabra o app. (${e.message})`)));
    p.on('close', (c) => (c === 0 ? ok(err) : falha(new Error(`FFmpeg falhou (código ${c}): ${err.split('\n').filter(Boolean).slice(-4).join(' | ')}`))));
  });
}

export function duracaoMidia(arquivo: string): Promise<number> {
  return new Promise((ok, falha) => {
    const p = spawn(binario('ffprobe'), ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', arquivo], { windowsHide: true });
    let out = '';
    p.stdout.on('data', (d: Buffer) => (out += d.toString()));
    p.on('error', (e) => falha(new Error(`ffprobe não encontrado (${e.message}).`)));
    p.on('close', () => {
      const n = parseFloat(out);
      if (Number.isFinite(n)) ok(n);
      else falha(new Error('Não consegui ler a duração do arquivo.'));
    });
  });
}

let gpuCache: boolean | null = null;
export async function temGpu(): Promise<boolean> {
  if (gpuCache !== null) return gpuCache;
  try {
    await executar(['-f', 'lavfi', '-i', 'color=s=256x256:d=0.2', '-c:v', 'h264_nvenc', '-f', 'null', '-']);
    gpuCache = true;
  } catch {
    gpuCache = false;
  }
  return gpuCache;
}

export async function versaoFfmpeg(): Promise<string> {
  const out = await new Promise<string>((ok) => {
    const p = spawn(binario('ffmpeg'), ['-version'], { windowsHide: true });
    let s = '';
    p.stdout.on('data', (d: Buffer) => (s += d.toString()));
    p.on('error', () => ok(''));
    p.on('close', () => ok(s));
  });
  return out.split('\n')[0] ?? '';
}
