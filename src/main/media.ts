// Imagens (Pollinations / Cloudflare / Gemini), voz (Edge TTS grátis / ElevenLabs) e transcrição (Groq Whisper).
import { WHISPER_GROQ, erroDeModelo } from '../shared/groq';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import type { Cena, Palavra, Projeto } from '../shared/types';
import { DIMENSOES } from '../shared/types';
import { chave, exigirChave, lerConfig, pastaProjeto } from './store';
import { duracaoMidia, executar } from './ffmpeg';
import { ehChave, limparFala, palavrasChave, partesDaFala } from '../shared/estilo';

const midiaDir = (p: Projeto): string => {
  const d = join(pastaProjeto(p.id), 'midia');
  mkdirSync(d, { recursive: true });
  return d;
};

const stamp = (): string => Date.now().toString(36);

// ---------- imagens ----------
export function promptCompleto(p: Projeto, c: Cena, estilo = p.estiloVisual): string {
  const composicao = p.formato === '9:16' ? 'vertical composition, subject centered' : p.formato === '1:1' ? 'square composition' : 'widescreen composition';
  return [c.prompt || limparFala(c.texto), estilo, `${composicao}, sharp focus, no text, no letters, no watermark`].filter(Boolean).join(', ');
}

/** Cena usada na prévia dos estilos quando o projeto ainda não tem cenas. */
export const CENA_PREVIA = 'a young man with short brown hair, white shirt and dark tie, carrying a stack of papers, walking through a cozy office with a window, full body';

/** Semente fixa por projeto: as prévias de todos os estilos mostram a mesma cena. */
export function sementeDoProjeto(id: string): number {
  let h = 2166136261;
  for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (h >>> 0) % 1e9;
}

/** Gera uma imagem de amostra da cena num estilo (para comparar os estilos antes de usar). */
export async function previaEstilo(p: Projeto, c: Cena | null, estilo: string): Promise<string> {
  const cena: Cena = c && (c.prompt || c.texto) ? c : { id: 'previa', texto: '', prompt: CENA_PREVIA, duracao: 3, movimento: 'parado', transicao: 'corte' };
  return gerarImagem(p, cena, { estilo, seed: sementeDoProjeto(p.id), prefixo: 'previa' });
}

async function imagemCloudflare(conta: string, prompt: string, seed: number): Promise<Buffer> {
  const key = exigirChave('cloudflare', 'Cloudflare');
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${conta}/ai/run/@cf/black-forest-labs/flux-1-schnell`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: prompt.slice(0, 2000), steps: 8, seed }),
  });
  const d = await r.json();
  if (!r.ok || !d.result?.image) throw new Error(`Cloudflare: ${d.errors?.[0]?.message ?? r.status}`);
  return Buffer.from(d.result.image, 'base64');
}

/** O Pollinations grátis (sem chave) aceita 1 imagem a cada 45 s por internet. */
export const INTERVALO_POLLINATIONS_MS = 46_000;
export class LimitePollinations extends Error {}
let ultimaPollinations = 0;
const dormir = (ms: number): Promise<void> => new Promise((ok) => setTimeout(ok, ms));

/** Segundos a esperar quando o Pollinations responde 402/429 (cabeçalho Retry-After ou "Retry after 35s"). */
export function esperaPollinations(status: number, corpo: string, retryAfter: string | null): number | undefined {
  if (status !== 402 && status !== 429) return undefined;
  if (status === 402 && !/FREE_LIMIT|limit/i.test(corpo)) return undefined;
  const n = Number(retryAfter ?? NaN);
  if (Number.isFinite(n) && n > 0) return Math.min(n, 120);
  const m = /retry after (\d+)\s*s/i.exec(corpo);
  return m ? Math.min(Number(m[1]), 120) : 45;
}

let chaveRecusada = false;

async function imagemPollinations(prompt: string, w: number, h: number, seed: number, modelo: string): Promise<Buffer> {
  const q = new URLSearchParams({ width: String(w), height: String(h), model: modelo, seed: String(seed), nologo: 'true', private: 'true' });
  const p = encodeURIComponent(prompt.slice(0, 1500));
  const token = chaveRecusada ? undefined : chave('pollinations');
  if (token) {
    // Com chave: API nova, sem fila (gasta "pollen" da conta). Sem saldo ou chave recusada: volta ao modo grátis.
    const r = await fetch(`https://gen.pollinations.ai/image/${p}?${q}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(180_000) });
    const tipo = r.headers.get('content-type') ?? '';
    if (r.ok && tipo.startsWith('image/')) return Buffer.from(await r.arrayBuffer());
    if (r.status === 401 || r.status === 402 || r.status === 403) chaveRecusada = true;
  }
  const url = `https://image.pollinations.ai/prompt/${p}?${q}`;
  let ultimo = '';
  for (let i = 0; i < 4; i++) {
    const falta = ultimaPollinations + INTERVALO_POLLINATIONS_MS - Date.now();
    if (falta > 0) await dormir(falta);
    ultimaPollinations = Date.now();
    const r = await fetch(url, { signal: AbortSignal.timeout(180_000) });
    if (r.ok) {
      const tipo = r.headers.get('content-type') ?? '';
      const buf = Buffer.from(await r.arrayBuffer());
      if (tipo.startsWith('image/')) return buf;
      ultimo = `resposta inesperada (${tipo}): ${buf.toString('utf8').slice(0, 200)}`;
      continue;
    }
    const corpo = await r.text();
    const espera = esperaPollinations(r.status, corpo, r.headers.get('retry-after'));
    if (espera === undefined && r.status < 500) throw new Error(`Pollinations: erro ${r.status}: ${corpo.slice(0, 200)}`);
    ultimo = `erro ${r.status}: ${corpo.slice(0, 200)}`;
    if (espera !== undefined) {
      if (i === 0 && chave('cloudflare') && lerConfig().cloudflareConta.trim()) throw new LimitePollinations(ultimo);
      ultimaPollinations = Date.now() + espera * 1000 - INTERVALO_POLLINATIONS_MS + 2000;
    } else await dormir(4000 * (i + 1));
  }
  throw new LimitePollinations(`Pollinations está no limite grátis agora (${ultimo.slice(0, 120)}). Espere 1 minuto e clique em "Gerar o que falta" de novo.`);
}

export async function gerarImagem(p: Projeto, c: Cena, op: { estilo?: string; seed?: number; prefixo?: string } = {}): Promise<string> {
  const cfg = lerConfig();
  const [w, h] = DIMENSOES[p.formato];
  const prompt = promptCompleto(p, c, op.estilo ?? p.estiloVisual);
  const seed = op.seed ?? Math.floor(Math.random() * 1e9);
  let buf: Buffer;
  if (cfg.provedorImagem === 'cloudflare') {
    const conta = cfg.cloudflareConta.trim();
    if (!conta) throw new Error('Informe o ID da conta Cloudflare na aba Chaves.');
    buf = await imagemCloudflare(conta, prompt, seed);
  } else if (cfg.provedorImagem === 'gemini') {
    const key = exigirChave('gemini', 'Google Gemini');
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent', {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: `${prompt}. Vertical aspect ratio ${p.formato}, no text.` }] }],
        generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: p.formato } },
      }),
    });
    const d = await r.json();
    const parte = d.candidates?.[0]?.content?.parts?.find((x: { inlineData?: { data: string } }) => x.inlineData);
    if (!r.ok || !parte) throw new Error(`Gemini imagem: ${d.error?.message ?? 'sem imagem na resposta'}`);
    buf = Buffer.from(parte.inlineData.data, 'base64');
  } else {
    try {
      buf = await imagemPollinations(prompt, w, h, seed, cfg.modeloPollinations || 'flux');
    } catch (e) {
      // Pollinations sem chave tem limite (1 imagem a cada 45 s por internet). Se o Cloudflare estiver configurado, usa ele de reserva.
      if (!(e instanceof LimitePollinations) || !chave('cloudflare') || !cfg.cloudflareConta.trim()) throw e;
      buf = await imagemCloudflare(cfg.cloudflareConta.trim(), prompt, seed);
    }
  }
  const ext = buf.subarray(0, 4).toString('hex') === '89504e47' ? '.png' : '.jpg';
  const arq = join(midiaDir(p), `${op.prefixo ?? 'img'}-${c.id}-${stamp()}${ext}`);
  writeFileSync(arq, buf);
  return arq;
}

/** Copia uma imagem/vídeo do usuário para dentro do projeto. */
export function importarArquivo(p: Projeto, origem: string): { arquivo: string; tipo: 'imagem' | 'video' | 'audio' } {
  const ext = extname(origem).toLowerCase();
  const tipo = ['.mp4', '.mov', '.webm', '.mkv', '.avi'].includes(ext) ? 'video' : ['.mp3', '.wav', '.m4a', '.ogg', '.aac', '.flac'].includes(ext) ? 'audio' : 'imagem';
  const destino = join(midiaDir(p), `imp-${stamp()}-${basename(origem).replace(/[^\w.-]/g, '_')}`);
  copyFileSync(origem, destino);
  return { arquivo: destino, tipo };
}

// ---------- voz ----------
function escaparXml(t: string): string {
  return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

/** Converte os metadados de "WordBoundary" do Edge (unidades de 100 ns) em palavras com tempo. */
export function palavrasDoEdge(meta: unknown): Palavra[] {
  const itens = (meta as { Metadata?: Array<{ Type: string; Data: { Offset: number; Duration: number; text: { Text: string } } }> })?.Metadata ?? [];
  return itens
    .filter((m) => m.Type === 'WordBoundary' && m.Data?.text?.Text)
    .map((m) => ({ t: m.Data.text.Text, s: m.Data.Offset / 1e7, e: (m.Data.Offset + m.Data.Duration) / 1e7 }));
}

async function vozEdge(p: Projeto, texto: string, arqFinal: string): Promise<Palavra[]> {
  const tmp = mkdtempSync(join(tmpdir(), 'hs-tts-'));
  const tts = new MsEdgeTTS({ synthesisTimeoutMs: 90_000 });
  try {
    await tts.setMetadata(p.voz, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3, { wordBoundaryEnabled: true });
    const r = await tts.toFile(tmp, escaparXml(texto), {
      rate: `${p.velocidade >= 0 ? '+' : ''}${p.velocidade}%`,
      pitch: `${p.tom >= 0 ? '+' : ''}${p.tom}Hz`,
    });
    renameSync(r.audioFilePath, arqFinal);
    return r.metadataFilePath && existsSync(r.metadataFilePath) ? palavrasDoEdge(JSON.parse(readFileSync(r.metadataFilePath, 'utf8'))) : [];
  } finally {
    tts.close();
    rmSync(tmp, { recursive: true, force: true });
  }
}

async function vozElevenLabs(texto: string, arqFinal: string): Promise<Palavra[]> {
  const key = exigirChave('elevenlabs', 'ElevenLabs');
  const voz = lerConfig().vozElevenLabs.trim();
  if (!voz) throw new Error('Informe o ID da voz da ElevenLabs na aba Chaves.');
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voz}/with-timestamps?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: texto, model_id: 'eleven_multilingual_v2' }),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(`ElevenLabs: ${d.detail?.message ?? d.detail ?? r.status}`);
  writeFileSync(arqFinal, Buffer.from(d.audio_base64, 'base64'));
  // monta palavras a partir dos tempos por caractere
  const a = d.alignment ?? d.normalized_alignment;
  const out: Palavra[] = [];
  if (a?.characters) {
    let atual: Palavra | null = null;
    a.characters.forEach((ch: string, i: number) => {
      if (/\s/.test(ch)) {
        if (atual) out.push(atual);
        atual = null;
      } else if (!atual) atual = { t: ch, s: a.character_start_times_seconds[i], e: a.character_end_times_seconds[i] };
      else {
        atual.t += ch;
        atual.e = a.character_end_times_seconds[i];
      }
    });
    if (atual) out.push(atual);
  }
  return out;
}

/** Segundos de silêncio no começo (ou no fim) de um áudio, pelo silencedetect do FFmpeg. */
export async function silencioNaPonta(arquivo: string, fim: boolean): Promise<number> {
  const log = await executar(['-i', arquivo, '-af', `${fim ? 'areverse,' : ''}atrim=0:6,silencedetect=n=-42dB:d=0.03`, '-f', 'null', '-']);
  return lerSilencioInicial(log);
}

/** Lê do log do silencedetect quanto silêncio há logo no início (0 se a fala começa direto). */
export function lerSilencioInicial(log: string): number {
  const m = /silence_start: (-?[\d.e-]+)[\s\S]*?silence_end: ([\d.]+)/.exec(log);
  return m && Math.abs(parseFloat(m[1])) < 0.03 ? Math.max(0, parseFloat(m[2])) : 0;
}

type Trecho = { arq: string; palavras: Palavra[]; pausa: number; ini: number; fim: number };

/**
 * Gera a narração de uma cena e ajusta a duração da cena ao áudio.
 * - corta o silêncio que a voz traz no começo e no fim (deixa a troca de cena fluida);
 * - [pausa], [pausa curta], [pausa longa] e [pausa 1.5s] viram silêncio de verdade;
 * - *palavras* entre asteriscos ficam marcadas como palavra-chave na legenda.
 */
export async function gerarVoz(p: Projeto, c: Cena): Promise<Pick<Cena, 'audio' | 'palavras' | 'duracao'>> {
  const partes = partesDaFala(c.texto);
  if (!partes.some((x) => x.texto)) throw new Error('A cena não tem fala.');
  const chaves = palavrasChave(c.texto);
  const tmp = mkdtempSync(join(tmpdir(), 'hs-voz-'));
  const eleven = lerConfig().provedorVoz === 'elevenlabs';
  try {
    const trechos: Trecho[] = [];
    for (const [i, parte] of partes.entries()) {
      if (!parte.texto) {
        trechos.push({ arq: '', palavras: [], pausa: parte.pausa, ini: 0, fim: 0 });
        continue;
      }
      const arq = join(tmp, `parte${i}.mp3`);
      const palavras = eleven ? await vozElevenLabs(parte.texto, arq) : await vozEdge(p, parte.texto, arq);
      const dur = await duracaoMidia(arq);
      let ini = 0;
      let fim = dur;
      try {
        ini = Math.max(0, (await silencioNaPonta(arq, false)) - 0.03);
        fim = Math.max(ini + 0.2, dur - (await silencioNaPonta(arq, true)) + 0.06);
      } catch {
        /* sem silencedetect: usa o áudio inteiro */
      }
      trechos.push({ arq, palavras: palavras.length ? palavras : distribuir(parte.texto, dur), pausa: parte.pausa, ini, fim: Math.min(dur, fim) });
    }
    const saida = join(midiaDir(p), `voz-${c.id}-${stamp()}.wav`);
    const comAudio = trechos.filter((t) => t.arq);
    const args: string[] = [];
    comAudio.forEach((t) => args.push('-i', t.arq));
    const filtros: string[] = [];
    const rotulos: string[] = [];
    let k = 0;
    // pausa antes da primeira fala ([pausa] no começo do texto)
    const pausaInicial = trechos[0].arq ? 0 : trechos[0].pausa;
    for (const t of trechos) {
      if (!t.arq) continue;
      filtros.push(`[${k}:a]atrim=start=${t.ini.toFixed(3)}:end=${t.fim.toFixed(3)},asetpts=PTS-STARTPTS,aresample=44100,aformat=sample_fmts=s16:channel_layouts=mono${t.pausa > 0 ? `,apad=pad_dur=${t.pausa.toFixed(3)}` : ''}${k === 0 && pausaInicial > 0 ? `,adelay=${Math.round(pausaInicial * 1000)}` : ''}[p${k}]`);
      rotulos.push(`[p${k}]`);
      k++;
    }
    filtros.push(`${rotulos.join('')}concat=n=${rotulos.length}:v=0:a=1[a]`);
    await executar([...args, '-filter_complex', filtros.join(';'), '-map', '[a]', '-c:a', 'pcm_s16le', saida]);

    // tempos das palavras no áudio final
    const palavras: Palavra[] = [];
    let base = pausaInicial;
    for (const t of trechos) {
      if (!t.arq) continue;
      for (const w of t.palavras) {
        const s = Math.max(0, Math.min(t.fim, w.s) - t.ini) + base;
        const e = Math.max(s + 0.05, Math.min(t.fim, w.e) - t.ini + base);
        palavras.push({ t: w.t, s: Math.round(s * 1000) / 1000, e: Math.round(e * 1000) / 1000, ...(ehChave(chaves, w.t) ? { k: true } : {}) });
      }
      base += t.fim - t.ini + t.pausa;
    }
    const dur = await duracaoMidia(saida);
    const respiro = Math.max(0, Math.min(1.5, p.respiro ?? 0.12));
    return { audio: saida, palavras, duracao: Math.max(1, Math.round((dur + respiro) * 100) / 100) };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** Sem tempos reais: distribui as palavras igualmente pela duração. */
export function distribuir(texto: string, dur: number): Palavra[] {
  const ws = limparFala(texto).split(/\s+/).filter(Boolean);
  const passo = dur / Math.max(1, ws.length);
  return ws.map((t, i) => ({ t, s: i * passo, e: (i + 1) * passo }));
}

// ---------- transcrição ----------
export async function transcrever(arquivo: string): Promise<{ texto: string; palavras: Palavra[] }> {
  const key = exigirChave('groq', 'Groq (transcrição grátis)');
  const enviar = async (modelo: string): Promise<{ r: Response; d: any }> => {
    const fd = new FormData();
    fd.append('file', new Blob([readFileSync(arquivo)]), basename(arquivo));
    fd.append('model', modelo);
    fd.append('language', 'pt');
    fd.append('response_format', 'verbose_json');
    fd.append('timestamp_granularities[]', 'word');
    const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: fd });
    return { r, d: await r.json().catch(() => ({})) };
  };
  // Tenta o Whisper turbo; se o Groq tiver desligado esse modelo, usa o próximo da lista.
  let { r, d } = await enviar(WHISPER_GROQ[0]);
  for (const alt of WHISPER_GROQ.slice(1)) {
    if (r.ok || !erroDeModelo(r.status, String(d.error?.message ?? ''))) break;
    ({ r, d } = await enviar(alt));
  }
  if (!r.ok) throw new Error(`Transcrição: ${d.error?.message ?? r.status}`);
  return { texto: String(d.text ?? '').trim(), palavras: (d.words ?? []).map((w: { word: string; start: number; end: number }) => ({ t: w.word.trim(), s: w.start, e: w.end })) };
}
