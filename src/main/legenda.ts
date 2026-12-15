// Gera o arquivo .ASS com legenda palavra por palavra e carimbos de data/local.
import type { Cena, EstiloLegenda, Palavra } from '../shared/types';
import { comPontuacao, estiloLegenda, type EstiloCompleto } from '../shared/estilo';

/** #RRGGBB -> &H00BBGGRR (formato de cor do ASS) */
export function corAss(hex: string, alfa = '00'): string {
  const h = (hex || '#FFFFFF').replace('#', '').padEnd(6, 'F');
  return `&H${alfa}${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`.toUpperCase();
}

/** opacidade 0..1 -> alfa do ASS (00 = opaco, FF = invisível) */
const alfaAss = (opacidade: number): string =>
  Math.round((1 - Math.max(0, Math.min(1, opacidade))) * 255)
    .toString(16)
    .padStart(2, '0')
    .toUpperCase();

function tempo(s: number): string {
  const t = Math.max(0, s);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const seg = t % 60;
  return `${h}:${String(m).padStart(2, '0')}:${seg.toFixed(2).padStart(5, '0')}`;
}

const limpar = (t: string): string => t.replace(/[{}\\]/g, '').replace(/\n/g, ' ');

/** Grupos de N palavras com o tempo em que cada grupo fica na tela (mesma regra da prévia). */
export function gruposLegenda(palavras: Palavra[] | undefined, n: number, dur: number): Array<{ palavras: Palavra[]; fim: number }> {
  const ws = (palavras ?? []).filter((p) => p.t.trim());
  const k = Math.max(1, n);
  const out: Array<{ palavras: Palavra[]; fim: number }> = [];
  for (let g = 0; g < ws.length; g += k) {
    const grupo = ws.slice(g, g + k);
    const fim = Math.min(dur, g + k < ws.length ? ws[g + k].s : grupo[grupo.length - 1].e + 0.35);
    out.push({ palavras: grupo, fim });
  }
  return out;
}

/** Texto ASS de um grupo com a palavra i falada. modo 'caixa' desenha só a caixa atrás da palavra falada. */
export function textoGrupo(grupo: Palavra[], ativa: number, est: EstiloCompleto, modo: 'texto' | 'caixa' = 'texto'): string {
  const esc = est.escalaDestaque;
  const anim = est.fundo === 'caixa' ? '' :
    est.animacao === 'pop'
      ? `\\fscx${Math.round(esc * 0.82)}\\fscy${Math.round(esc * 0.82)}\\t(0,90,\\fscx${esc}\\fscy${esc})`
      : est.animacao === 'pulo'
        ? `\\fscx${esc + 18}\\fscy${esc + 18}\\t(0,120,\\fscx${esc}\\fscy${esc})`
        : `\\fscx${esc}\\fscy${esc}`;
  return grupo
    .map((q, j) => {
      const t = limpar(est.maiusculas ? q.t.toUpperCase() : q.t);
      const futura = j > ativa && est.revelar;
      if (modo === 'caixa') {
        // tudo transparente; só a caixa da palavra falada aparece
        const caixa = j === ativa ? `{\\1a&HFF&\\3a&H${alfaAss(est.opacidadeFundo)}&\\4a&HFF&${anim}}` : `{\\alpha&HFF&\\fscx100\\fscy100}`;
        return caixa + t;
      }
      const base = q.k ? corAss(est.corChave) : corAss(est.cor);
      if (futura) return `{\\alpha&HFF&\\fscx100\\fscy100}${t}`;
      const vis = `\\1a&H00&\\3a&H00&\\4a&H60&`;
      if (j === ativa) return `{${vis}\\c${corAss(est.destaque)}&${anim}}${t}`;
      return `{${vis}\\c${base}&\\fscx100\\fscy100}${t}`;
    })
    .join(' ');
}

export function gerarAss(cenas: Array<Pick<Cena, 'palavras' | 'carimbo' | 'duracao'> & { texto?: string }>, estBruto: EstiloLegenda, w: number, h: number): string {
  const est = estiloLegenda(estBruto);
  const escala = h / 1920;
  const tam = Math.round(est.tamanho * escala * (w > h ? 1.3 : 1));
  const carimboTam = Math.round(40 * escala * (w > h ? 1.4 : 1));
  const x = Math.round(w / 2);
  const y = Math.round((h * Math.max(5, Math.min(95, est.altura))) / 100);
  const pos = `{\\an5\\pos(${x},${y})}`;
  const pad = Math.max(4, Math.round(tam * (est.fundo === 'caixaPalavra' ? 0.12 : 0.2)));
  const corSombra = corAss('#000000', '60');
  const contorno = est.fundo === 'caixa' ? 0 : est.espessura * escala;
  const sombra = est.fundo === 'caixa' ? 0 : est.sombra * escala;
  const alfaCaixa = est.fundo === 'caixa' ? alfaAss(est.opacidadeFundo) : '00';
  const linhas: string[] = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${w}`,
    `PlayResY: ${h}`,
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Leg,${est.fonte},${tam},${corAss(est.cor)},${corAss(est.destaque)},${corAss(est.contorno)},${corSombra},-1,0,0,0,100,100,${est.espacoLetras},0,1,${contorno},${sombra},5,60,60,0,1`,
    // BorderStyle 3 = caixa opaca atrás do texto (a cor da caixa é a OutlineColour)
    `Style: Caixa,${est.fonte},${tam},${corAss(est.cor, 'FF')},${corAss(est.cor, 'FF')},${corAss(est.corFundo, alfaCaixa)},${corSombra},-1,0,0,0,100,100,${est.espacoLetras},0,3,${pad},0,5,60,60,0,1`,
    `Style: Carimbo,Courier New,${carimboTam},&H00FFFFFF,&H00FFFFFF,&H00000000,&H99000000,-1,0,0,0,100,100,2,0,3,10,0,7,${Math.round(w * 0.06)},60,${Math.round(h * 0.09)},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];
  let inicio = 0;
  for (const c of cenas) {
    const fimCena = inicio + c.duracao;
    const palavras = comPontuacao(c.texto, c.palavras);
    if (est.ativa && palavras?.length) {
      for (const g of gruposLegenda(palavras, est.palavrasPorLinha, c.duracao)) {
        g.palavras.forEach((p, i) => {
          const ini = p.s + inicio;
          const fim = (i + 1 < g.palavras.length ? g.palavras[i + 1].s : g.fim) + inicio;
          if (fim <= ini) return;
          if (est.fundo === 'caixa' && i === 0) {
            // uma caixa só para o grupo inteiro (desenhada uma vez, sem sobreposição)
            const txt = g.palavras.map((q) => limpar(est.maiusculas ? q.t.toUpperCase() : q.t)).join(' ');
            linhas.push(`Dialogue: 0,${tempo(ini)},${tempo(g.fim + inicio)},Caixa,,0,0,0,,${pos}${txt}`);
          }
          if (est.fundo === 'caixaPalavra') linhas.push(`Dialogue: 0,${tempo(ini)},${tempo(fim)},Caixa,,0,0,0,,${pos}${textoGrupo(g.palavras, i, est, 'caixa')}`);
          linhas.push(`Dialogue: 1,${tempo(ini)},${tempo(fim)},Leg,,0,0,0,,${pos}${textoGrupo(g.palavras, i, est)}`);
        });
      }
    }
    if (c.carimbo?.trim()) {
      // efeito máquina de escrever: revela uma letra por vez
      const t = limpar(c.carimbo.trim()).toUpperCase();
      const passo = Math.min(0.05, (c.duracao * 0.4) / t.length);
      for (let k = 1; k <= t.length; k++) {
        const ini = inicio + 0.15 + (k - 1) * passo;
        const fim = k === t.length ? fimCena - 0.05 : ini + passo;
        linhas.push(`Dialogue: 2,${tempo(ini)},${tempo(fim)},Carimbo,,0,0,0,,${t.slice(0, k)}`);
      }
    }
    inicio = fimCena;
  }
  return linhas.join('\n') + '\n';
}
