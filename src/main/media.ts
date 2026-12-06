// Imagens (Pollinations / Cloudflare / Gemini), voz (Edge TTS grátis / ElevenLabs) e transcrição (Groq Whisper).
import { WHISPER_GROQ, erroDeModelo } from '../shared/groq';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import type { Cena, Palavra, Projeto } from '../shared/types';
import { DIMENSOES } from '../shared/types';
import { chave, exigirChave, lerConfig, pastaProjeto } from './store';
import { duracaoMidia } from './ffmpeg';

const midiaDir = (p: Projeto): string => {
  const d = join(pastaProjeto(p.id), 'midia');
  mkdirSync(d, { recursive: true });
  return d;
};

const stamp = (): string => Date.now().toString(36);

// ---------- imagens ----------
export function promptCompleto(p: Projeto, c: Cena): string {
  return [c.prompt || c.texto, p.estiloVisual].filter(Boolean).join(', ');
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

export async function gerarImagem(p: Projeto, c: Cena): Promise<string> {
  const cfg = lerConfig();
  const [w, h] = DIMENSOES[p.formato];
  const prompt = promptCompleto(p, c);
  const seed = Math.floor(Math.random() * 1e9);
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
  const arq = join(midiaDir(p), `img-${c.id}-${stamp()}${ext}`);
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

/** Gera a narração de uma cena e ajusta a duração da cena ao áudio. */
export async function gerarVoz(p: Projeto, c: Cena): Promise<Pick<Cena, 'audio' | 'palavras' | 'duracao'>> {
  if (!c.texto.trim()) throw new Error('A cena não tem fala.');
  const arq = join(midiaDir(p), `voz-${c.id}-${stamp()}.mp3`);
  const palavras = lerConfig().provedorVoz === 'elevenlabs' ? await vozElevenLabs(c.texto, arq) : await vozEdge(p, c.texto, arq);
  const dur = await duracaoMidia(arq);
  return { audio: arq, palavras: palavras.length ? palavras : distribuir(c.texto, dur), duracao: Math.max(1.5, Math.round((dur + 0.35) * 100) / 100) };
}

/** Sem tempos reais: distribui as palavras igualmente pela duração. */
export function distribuir(texto: string, dur: number): Palavra[] {
  const ws = texto.split(/\s+/).filter(Boolean);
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
