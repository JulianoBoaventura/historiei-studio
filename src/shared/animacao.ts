// Animação das cenas com IA no próprio PC (LTX-Video 2B distilled rodando no ComfyUI portátil).
// Funções puras: usadas no processo principal, na interface e nos testes.
import type { Cena, Formato } from './types';

/** Versões fixas: o app só baixa o que foi testado. */
export const COMFY_VERSAO = 'v0.47.0';
export const COMFY_URL = `https://github.com/Comfy-Org/ComfyUI/releases/download/${COMFY_VERSAO}/ComfyUI_windows_portable_nvidia.7z`;
export const MODELO_ARQ = 'ltxv-2b-0.9.8-distilled.safetensors';
export const MODELO_URL = `https://huggingface.co/Lightricks/LTX-Video/resolve/main/${MODELO_ARQ}`;
export const TEXTO_ARQ = 't5xxl_fp8_e4m3fn_scaled.safetensors';
export const TEXTO_URL = `https://huggingface.co/comfyanonymous/flux_text_encoders/resolve/main/${TEXTO_ARQ}`;

/** Tamanhos aproximados, mostrados antes de instalar (GB). */
export const TAMANHO_DOWNLOAD_GB = 13.6;
export const ESPACO_NECESSARIO_GB = 22;
/** Placa mínima: abaixo disso o LTX-Video não cabe nem com descarga para a RAM. */
export const VRAM_MINIMA_GB = 6;

/** O LTX-Video trabalha a 24 quadros por segundo. */
export const FPS_ANIMACAO = 24;
/** No máximo 6 s por clipe: mais que isso fica lento e pesado numa placa de 8 GB. */
export const QUADROS_MAX = 145;
export const QUADROS_MIN = 49;
/** Quanto o clipe pode ser esticado (câmera lenta) para cobrir uma cena mais longa. */
export const LENTIDAO_MAX = 1.25;

/** Tamanho gerado pela IA (múltiplos de 32, ~0,4 megapixel). O FFmpeg amplia para Full HD. */
export function resolucaoAnimacao(f: Formato): [number, number] {
  if (f === '16:9') return [864, 480];
  if (f === '1:1') return [640, 640];
  return [480, 864];
}

/** Quadros do clipe para uma cena de `dur` segundos: sempre 8k+1, entre 49 e 145. */
export function quadrosAnimacao(dur: number): number {
  const alvo = Math.ceil((Math.max(0.5, dur) / LENTIDAO_MAX) * FPS_ANIMACAO);
  const k = Math.ceil((alvo - 1) / 8);
  return Math.min(QUADROS_MAX, Math.max(QUADROS_MIN, k * 8 + 1));
}

/** Fator de câmera lenta aplicado ao clipe (1 = velocidade normal). */
export function fatorLento(durCena: number, durClipe: number): number {
  if (!durClipe || durClipe <= 0) return 1;
  return Math.min(LENTIDAO_MAX, Math.max(1, durCena / durClipe));
}

/** A cena tem um clipe animado feito a partir da imagem atual? */
export function animacaoValida(c: Cena): boolean {
  return c.midiaTipo !== 'video' && !!c.midia && !!c.animacao && c.animacaoDe === c.midia;
}

/** A cena precisa ser animada (tem imagem, mas não tem clipe da imagem atual). */
export function precisaAnimar(c: Cena): boolean {
  // só imagens de IA ganham animação: lance já é vídeo, card e foto do jogador ficam com movimento de câmera
  if (c.visual && c.visual !== 'ia') return false;
  return c.midiaTipo !== 'video' && !!c.midia && !animacaoValida(c);
}

const ACAO_PADRAO =
  'The characters move naturally and expressively with subtle gestures, breathing and blinking, hair and clothes sway gently, background elements come alive';

/** Prompt de movimento: o que se mexe primeiro, depois a cena e o estilo. */
export function promptAnimacao(c: Cena, estilo = ''): string {
  const acao = (c.acao || '').trim() || ACAO_PADRAO;
  const partes = [acao.replace(/[.\s]+$/, ''), (c.prompt || '').trim().replace(/[.\s]+$/, ''), estilo.trim().replace(/[.\s]+$/, ''), 'Smooth fluid motion, gentle cinematic camera movement, consistent characters and faces, high quality, detailed'];
  return partes.filter(Boolean).join('. ').slice(0, 1800) + '.';
}

export const NEGATIVO_ANIMACAO =
  'worst quality, low quality, blurry, jittery, flickering, distorted, deformed face, morphing, extra limbs, inconsistent motion, static image, frozen, text, letters, subtitles, watermark, logo';

/** Passos do LTX-Video 0.9.8 distilled (configuração oficial da Lightricks, uma passada). */
export const SIGMAS_DISTILLED = '1.0, 0.9937, 0.9875, 0.9812, 0.975, 0.9094, 0.725, 0.4219, 0.0';

export interface PedidoAnimacao {
  imagem: string; // nome da imagem já enviada ao ComfyUI
  prompt: string;
  negativo: string;
  largura: number;
  altura: number;
  quadros: number;
  semente: number;
  prefixo: string; // prefixo do arquivo de saída (pasta output do ComfyUI)
}

/** Fluxo do ComfyUI (formato API) para imagem → vídeo com o LTX-Video. Só usa nós do próprio ComfyUI. */
export function fluxoComfy(r: PedidoAnimacao): Record<string, { class_type: string; inputs: Record<string, unknown> }> {
  return {
    '1': { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: MODELO_ARQ } },
    '2': { class_type: 'CLIPLoader', inputs: { clip_name: TEXTO_ARQ, type: 'ltxv', device: 'default' } },
    '3': { class_type: 'CLIPTextEncode', inputs: { text: r.prompt, clip: ['2', 0] } },
    '4': { class_type: 'CLIPTextEncode', inputs: { text: r.negativo, clip: ['2', 0] } },
    '5': { class_type: 'LoadImage', inputs: { image: r.imagem } },
    '6': { class_type: 'LTXVPreprocess', inputs: { image: ['5', 0], img_compression: 35 } },
    '7': {
      class_type: 'LTXVImgToVideo',
      inputs: { positive: ['3', 0], negative: ['4', 0], vae: ['1', 2], image: ['6', 0], width: r.largura, height: r.altura, length: r.quadros, batch_size: 1, strength: 1 },
    },
    '8': { class_type: 'LTXVConditioning', inputs: { positive: ['7', 0], negative: ['7', 1], frame_rate: FPS_ANIMACAO } },
    '9': { class_type: 'KSamplerSelect', inputs: { sampler_name: 'euler' } },
    '10': { class_type: 'ManualSigmas', inputs: { sigmas: SIGMAS_DISTILLED } },
    '11': {
      class_type: 'SamplerCustom',
      inputs: { model: ['1', 0], add_noise: true, noise_seed: r.semente, cfg: 1, positive: ['8', 0], negative: ['8', 1], sampler: ['9', 0], sigmas: ['10', 0], latent_image: ['7', 2] },
    },
    '12': { class_type: 'VAEDecode', inputs: { samples: ['11', 0], vae: ['1', 2] } },
    '13': { class_type: 'SaveWEBM', inputs: { images: ['12', 0], filename_prefix: r.prefixo, codec: 'vp9', fps: FPS_ANIMACAO, crf: 12 } },
  };
}

/** Lê "NVIDIA GeForce RTX 3060 Ti, 8192 MiB" (saída do nvidia-smi). */
export function lerPlaca(saida: string): { nome: string; vramGB: number } | null {
  const linha = saida.split(/\r?\n/).map((l) => l.trim()).find(Boolean);
  if (!linha) return null;
  const m = /^(.*?),\s*(\d+)\s*MiB/i.exec(linha);
  if (!m) return null;
  return { nome: m[1].trim(), vramGB: Math.round((Number(m[2]) / 1024) * 10) / 10 };
}
