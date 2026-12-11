// Transforma o HTML dos cards e da thumbnail em PNG (janela escondida do próprio Electron).
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { BrowserWindow } from 'electron';
import type { Cena, Projeto } from '../shared/types';
import { DIMENSOES } from '../shared/types';
import { htmlCard, htmlThumbnail } from '../shared/cards';
import { executar } from './ffmpeg';
import { pastaProjeto } from './store';

const midiaDir = (p: Projeto): string => {
  const d = join(pastaProjeto(p.id), 'midia');
  mkdirSync(d, { recursive: true });
  return d;
};

/** Renderiza um HTML em PNG no tamanho pedido. */
export async function htmlParaPng(html: string, w: number, h: number, saida: string): Promise<string> {
  const tmpHtml = `${saida}.html`;
  const win = new BrowserWindow({
    show: false,
    width: w,
    height: h,
    useContentSize: true,
    enableLargerThanScreen: true,
    frame: false,
    webPreferences: { offscreen: true, javascript: false, sandbox: true },
  });
  try {
    win.setContentSize(w, h);
    // arquivo temporário (data: URL tem limite de tamanho e falha com a foto de fundo)
    writeFileSync(tmpHtml, html, 'utf8');
    await win.loadFile(tmpHtml);
    // espera as fontes e a imagem de fundo
    await new Promise((ok) => setTimeout(ok, 350));
    const img = await win.webContents.capturePage({ x: 0, y: 0, width: w, height: h });
    if (img.isEmpty()) throw new Error('Não consegui desenhar o card (imagem vazia). Tente de novo.');
    const sz = img.getSize();
    const final = sz.width === w && sz.height === h ? img : img.resize({ width: w, height: h, quality: 'best' });
    writeFileSync(saida, final.toPNG());
    return saida;
  } finally {
    win.destroy();
    rmSync(tmpHtml, { force: true });
  }
}

/** Imagem como data URI (jpg menor, para não pesar o HTML). Vídeo: tira um quadro antes. */
async function dataUri(p: Projeto, arquivo?: string, t = 0): Promise<string | undefined> {
  if (!arquivo || !existsSync(arquivo)) return undefined;
  const ext = extname(arquivo).toLowerCase();
  const tmp = join(midiaDir(p), `tmp-fundo-${Date.now().toString(36)}.jpg`);
  try {
    if (['.mp4', '.mov', '.webm', '.mkv', '.avi'].includes(ext)) await executar(['-ss', t.toFixed(2), '-i', arquivo, '-frames:v', '1', '-vf', 'scale=1280:-2', '-q:v', '3', tmp]);
    else await executar(['-i', arquivo, '-vf', 'scale=1280:-2', '-q:v', '3', tmp]);
    return `data:image/jpeg;base64,${readFileSync(tmp).toString('base64')}`;
  } catch {
    return undefined;
  } finally {
    rmSync(tmp, { force: true });
  }
}

/** Foto de fundo: a da própria cena, senão a primeira foto/lance do projeto. */
function fundoDoProjeto(p: Projeto, c?: Cena): { arquivo?: string; t: number } {
  const da = (x?: Cena): { arquivo?: string; t: number } | undefined => (x?.midia && (x.visual === 'foto' || x.visual === 'lance') ? { arquivo: x.midia, t: (x.inicioVideo ?? 0) + 1 } : undefined);
  return da(c) ?? da(p.cenas.find((x) => x.visual === 'foto' && x.midia)) ?? da(p.cenas.find((x) => x.visual === 'lance' && x.midia)) ?? { t: 0 };
}

/** Gera o PNG do card de uma cena. */
export async function gerarCard(p: Projeto, c: Cena): Promise<Partial<Cena>> {
  if (!c.card) throw new Error('Essa cena não tem card. Escolha o visual "Card" e preencha o texto.');
  const [w, h] = DIMENSOES[p.formato];
  const f = fundoDoProjeto(p);
  const html = htmlCard(c.card, w, h, await dataUri(p, f.arquivo, f.t));
  const arq = await htmlParaPng(html, w, h, join(midiaDir(p), `card-${c.id}-${Date.now().toString(36)}.png`));
  return { midia: arq, midiaTipo: 'imagem', visual: 'card', movimento: c.movimento === 'tremor' ? 'tremor' : 'zoom-in', animacao: undefined, animacaoDe: undefined };
}

/** Gera as duas thumbnails (em pé 1080x1920 e deitada 1280x720). */
export async function gerarThumbnail(p: Projeto, texto: string, selo?: string, cor?: string, fotoArq?: string): Promise<{ vertical: string; horizontal: string }> {
  if (!texto.trim()) throw new Error('Escreva o texto da thumbnail.');
  const f = fotoArq ? { arquivo: fotoArq, t: 0 } : fundoDoProjeto(p);
  const img = await dataUri(p, f.arquivo, f.t);
  const d = midiaDir(p);
  const s = Date.now().toString(36);
  const vertical = await htmlParaPng(htmlThumbnail(texto, 1080, 1920, { img, selo, cor }), 1080, 1920, join(d, `thumb-v-${s}.png`));
  const horizontal = await htmlParaPng(htmlThumbnail(texto, 1280, 720, { img, selo, cor }), 1280, 720, join(d, `thumb-h-${s}.png`));
  return { vertical, horizontal };
}
