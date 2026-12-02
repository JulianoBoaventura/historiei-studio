// Gera o arquivo .ASS com legenda palavra por palavra e carimbos de data/local.
import type { Cena, EstiloLegenda, Palavra } from '../shared/types';

/** #RRGGBB -> &H00BBGGRR (formato de cor do ASS) */
export function corAss(hex: string, alfa = '00'): string {
  const h = (hex || '#FFFFFF').replace('#', '').padEnd(6, 'F');
  return `&H${alfa}${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`.toUpperCase();
}

function tempo(s: number): string {
  const t = Math.max(0, s);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const seg = t % 60;
  return `${h}:${String(m).padStart(2, '0')}:${seg.toFixed(2).padStart(5, '0')}`;
}

const limpar = (t: string): string => t.replace(/[{}\\]/g, '').replace(/\n/g, ' ');

export function gerarAss(cenas: Array<Pick<Cena, 'palavras' | 'carimbo' | 'duracao'>>, est: EstiloLegenda, w: number, h: number): string {
  const escala = h / 1920;
  const tam = Math.round(est.tamanho * escala * (w > h ? 1.3 : 1));
  const alin = est.posicao === 'baixo' ? 2 : est.posicao === 'cima' ? 8 : 5;
  const margem = Math.round(h * (est.posicao === 'meio' ? 0 : 0.14));
  const carimboTam = Math.round(40 * escala * (w > h ? 1.4 : 1));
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
    `Style: Leg,${est.fonte},${tam},${corAss(est.cor)},${corAss(est.destaque)},${corAss(est.contorno)},&H80000000,-1,0,0,0,100,100,0,0,1,${est.espessura},2,${alin},60,60,${margem},1`,
    `Style: Carimbo,Courier New,${carimboTam},&H00FFFFFF,&H00FFFFFF,&H00000000,&H99000000,-1,0,0,0,100,100,2,0,3,10,0,7,${Math.round(w * 0.06)},60,${Math.round(h * 0.09)},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];
  let inicio = 0;
  for (const c of cenas) {
    const fimCena = inicio + c.duracao;
    if (est.ativa && c.palavras?.length) {
      const ws = c.palavras.filter((p) => p.t.trim());
      const n = Math.max(1, est.palavrasPorLinha);
      for (let g = 0; g < ws.length; g += n) {
        const grupo = ws.slice(g, g + n);
        const fimGrupo = Math.min(fimCena, g + n < ws.length ? ws[g + n].s + inicio : Math.max(grupo[grupo.length - 1].e + inicio + 0.25, grupo[grupo.length - 1].e + inicio));
        grupo.forEach((p: Palavra, i: number) => {
          const ini = p.s + inicio;
          const fim = i + 1 < grupo.length ? grupo[i + 1].s + inicio : fimGrupo;
          if (fim <= ini) return;
          const txt = grupo
            .map((q, j) => {
              const t = limpar(est.maiusculas ? q.t.toUpperCase() : q.t);
              return j === i ? `{\\c${corAss(est.destaque)}\\fscx108\\fscy108}${t}{\\c${corAss(est.cor)}\\fscx100\\fscy100}` : t;
            })
            .join(' ');
          linhas.push(`Dialogue: 1,${tempo(ini)},${tempo(fim)},Leg,,0,0,0,,${txt}`);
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
