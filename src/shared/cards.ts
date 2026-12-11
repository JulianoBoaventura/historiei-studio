// HTML dos cards (manchete, números, frase) e da thumbnail. O processo principal transforma em PNG.
import type { Card } from './types';

export const esc = (t: string): string => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const COR_SELO: Record<string, string> = { RUMOR: '#FFD400', OFICIAL: '#22C55E', URGENTE: '#FF3B30', EXCLUSIVO: '#A855F7', BOMBA: '#FF3B30' };
export const corDoSelo = (s?: string): string => COR_SELO[(s ?? '').toUpperCase()] ?? '#FF3B30';

/** Cor válida (#rrggbb) ou a padrão. */
export const corOuPadrao = (c: string | undefined, padrao = '#E11D48'): string => (/^#[0-9a-f]{6}$/i.test(c ?? '') ? c! : padrao);

/** Tamanho de fonte que cabe: textos longos encolhem. */
export function tamanhoTexto(texto: string, base: number, min: number, porLetra = 18): number {
  const n = texto.length;
  return Math.round(Math.max(min, Math.min(base, base - (n - porLetra) * (base - min) / 60)));
}

function fundo(img?: string): string {
  return img
    ? `<div class="bg" style="background-image:url('${img}')"></div><div class="escuro"></div>`
    : `<div class="bg liso"></div>`;
}

const CSS_BASE = (w: number, h: number, cor: string): string => `
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:${w}px;height:${h}px;overflow:hidden;background:#0b0b0f;font-family:'Segoe UI','Arial',sans-serif;color:#fff}
.bg{position:absolute;inset:-40px;background-size:cover;background-position:center;filter:blur(12px) saturate(1.3) brightness(1.15)}
.bg.liso{filter:none;background:radial-gradient(circle at 30% 20%, ${cor}55, transparent 60%),linear-gradient(160deg,#151522,#07070b)}
.escuro{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.15),rgba(0,0,0,.55))}
.selo{display:inline-block;font-family:'Arial Black','Segoe UI Black',sans-serif;font-weight:900;letter-spacing:2px;padding:10px 26px;border-radius:12px;color:#111;transform:rotate(-3deg);box-shadow:0 8px 30px rgba(0,0,0,.5)}
`;

/** HTML de um card no tamanho do vídeo. img = data URI opcional para o fundo (desfocado). */
export function htmlCard(card: Card, w: number, h: number, img?: string): string {
  const cor = corOuPadrao(card.cor);
  const u = w / 1080; // escala (cards pensados para 1080 de largura)
  const px = (n: number): string => `${Math.round(n * u)}px`;
  const selo = card.selo ? `<div class="selo" style="background:${corDoSelo(card.selo)};font-size:${px(44)}">${esc(card.selo)}</div>` : '';
  let corpo = '';
  if (card.tipo === 'manchete') {
    corpo = `
<div class="caixa" style="position:absolute;left:${px(60)};right:${px(60)};top:50%;transform:translateY(-50%);background:#fff;color:#111;border-radius:${px(28)};overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.6)">
  <div style="background:${cor};color:#fff;padding:${px(22)} ${px(36)};font-weight:800;font-size:${px(36)};display:flex;justify-content:space-between;align-items:center">
    <span>${esc(card.fonte || 'NOTÍCIA')}</span><span style="opacity:.85;font-size:${px(28)}">● AO VIVO</span>
  </div>
  <div style="padding:${px(44)} ${px(40)} ${px(50)}">
    <div style="font-family:Georgia,'Times New Roman',serif;font-weight:700;line-height:1.12;font-size:${px(tamanhoTexto(card.titulo, 76, 50, 40))}">${esc(card.titulo)}</div>
    ${card.linhas.length ? `<div style="margin-top:${px(26)};font-size:${px(34)};color:#444;line-height:1.35">${card.linhas.map(esc).join('<br>')}</div>` : ''}
  </div>
</div>
<div style="position:absolute;left:${px(80)};top:calc(50% - ${px(420)})">${selo}</div>`;
  } else if (card.tipo === 'numeros') {
    const linhas = card.linhas.slice(0, 4).map((l) => {
      // "20 JOGOS" → 20 | JOGOS · "€ 50 mi VALOR" → € 50 mi | VALOR (sem cortar "MILHÕES")
      const m = /^((?:[R$€£]+\s?)?[\d.,+%]+(?:\s?(?:mi|mil|bi|M|K)\b)?)\s*(.*)$/i.exec(l.trim());
      const num = m ? m[1].trim() : '';
      const rot = m ? m[2] : l;
      return `<div style="display:flex;align-items:baseline;gap:${px(24)};padding:${px(18)} 0;border-bottom:${px(3)} solid rgba(255,255,255,.15)">
        <span style="font-family:'Arial Black','Segoe UI Black',sans-serif;font-size:${px(120)};color:${cor};text-shadow:0 6px 24px rgba(0,0,0,.5);min-width:${px(260)}">${esc(num)}</span>
        <span style="font-family:'Arial Black','Segoe UI Black',sans-serif;font-size:${px(54)};text-transform:uppercase">${esc(rot)}</span></div>`;
    });
    corpo = `
<div style="position:absolute;left:${px(70)};right:${px(70)};top:50%;transform:translateY(-50%)">
  ${selo ? `<div style="margin-bottom:${px(30)}">${selo}</div>` : ''}
  <div style="font-family:'Arial Black','Segoe UI Black',sans-serif;font-size:${px(tamanhoTexto(card.titulo, 92, 58))};text-transform:uppercase;line-height:1.05;margin-bottom:${px(30)};text-shadow:0 6px 24px rgba(0,0,0,.6)">${esc(card.titulo)}</div>
  <div style="width:${px(160)};height:${px(12)};background:${cor};border-radius:${px(6)};margin-bottom:${px(20)}"></div>
  ${linhas.join('')}
  ${card.fonte ? `<div style="margin-top:${px(26)};font-size:${px(30)};opacity:.7">Fonte: ${esc(card.fonte)}</div>` : ''}
</div>`;
  } else {
    corpo = `
<div style="position:absolute;left:${px(80)};right:${px(80)};top:50%;transform:translateY(-50%);text-align:center">
  ${selo ? `<div style="margin-bottom:${px(40)}">${selo}</div>` : ''}
  <div style="font-family:Georgia,serif;font-size:${px(220)};line-height:.6;color:${cor}">“</div>
  <div style="font-family:'Arial Black','Segoe UI Black',sans-serif;font-size:${px(tamanhoTexto(card.titulo, 96, 60, 24))};line-height:1.12;text-transform:uppercase;text-shadow:0 8px 30px rgba(0,0,0,.7)">${esc(card.titulo)}</div>
  ${card.linhas.length ? `<div style="margin-top:${px(34)};font-size:${px(40)};opacity:.85">${card.linhas.map(esc).join('<br>')}</div>` : ''}
  ${card.fonte ? `<div style="margin-top:${px(30)};font-size:${px(32)};opacity:.7">— ${esc(card.fonte)}</div>` : ''}
</div>`;
  }
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${CSS_BASE(w, h, cor)}</style></head><body>${fundo(img)}${corpo}</body></html>`;
}

/** HTML da thumbnail: foto do jogador grande, texto enorme com contorno, selo e faixa na cor do time. */
export function htmlThumbnail(texto: string, w: number, h: number, op: { img?: string; selo?: string; cor?: string } = {}): string {
  const cor = corOuPadrao(op.cor, '#FFD400');
  const vertical = h > w;
  const u = Math.min(w, h) / 720;
  const px = (n: number): string => `${Math.round(n * u)}px`;
  const palavras = texto.trim().toUpperCase().split(/\s+/).filter(Boolean);
  // a última palavra (ou as 2 últimas) ganha a cor de destaque
  const corte = Math.max(1, palavras.length - (palavras.length > 3 ? 2 : 1));
  const linha = `${esc(palavras.slice(0, corte).join(' '))} <span style="color:${cor}">${esc(palavras.slice(corte).join(' '))}</span>`;
  const tam = tamanhoTexto(texto, vertical ? 150 : 128, vertical ? 92 : 76, 14);
  // a palavra mais longa tem que caber na largura (Arial Black: ~0,78 da altura por letra)
  const maiorPalavra = Math.max(1, ...palavras.map((p) => p.length));
  const largura = vertical ? w - 100 * u : w * 0.62;
  const fontePx = Math.round(Math.min(tam * u, largura / (maiorPalavra * 0.78)));
  const selo = op.selo ? `<div class="selo" style="background:${corDoSelo(op.selo)};font-size:${px(46)};position:absolute;${vertical ? `top:${px(140)};left:${px(50)}` : `top:${px(40)};left:${px(40)}`}">${esc(op.selo.toUpperCase())}</div>` : '';
  const foto = op.img
    ? `<div style="position:absolute;inset:0;background-image:url('${op.img}');background-size:cover;background-position:center ${vertical ? '30%' : 'center'};filter:saturate(1.4) contrast(1.12) brightness(1.2)"></div>
       <div style="position:absolute;inset:0;background:${vertical ? 'linear-gradient(180deg,rgba(0,0,0,0) 45%,rgba(0,0,0,.8) 80%)' : 'linear-gradient(90deg,rgba(0,0,0,.75) 0%,rgba(0,0,0,.3) 50%,rgba(0,0,0,0) 70%)'}"></div>`
    : `<div class="bg liso"></div>`;
  const pos = vertical ? `left:${px(50)};right:${px(50)};bottom:${px(260)}` : `left:${px(50)};top:50%;transform:translateY(-50%);width:62%`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${CSS_BASE(w, h, cor)}
.titulo{position:absolute;${pos};font-family:'Arial Black','Segoe UI Black',Impact,sans-serif;font-weight:900;font-size:${fontePx}px;line-height:1.02;color:#fff;-webkit-text-stroke:${px(5)} #000;paint-order:stroke fill;text-shadow:0 ${px(8)} ${px(28)} rgba(0,0,0,.8)}
</style></head><body>${foto}<div style="position:absolute;left:0;right:0;bottom:0;height:${px(18)};background:${cor}"></div>${selo}<div class="titulo">${linha}</div></body></html>`;
}
