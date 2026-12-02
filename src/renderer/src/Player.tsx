import type React from 'react';
// Prévia ao vivo: imagem com movimento, narração, música, legenda palavra por palavra e carimbo.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Cena, Filtro, Palavra, Projeto } from '../../shared/types';
import { DIMENSOES } from '../../shared/types';
import { urlMidia } from './api';

export function inicios(cenas: Cena[]): number[] {
  const out: number[] = [];
  let t = 0;
  for (const c of cenas) {
    out.push(t);
    t += c.duracao;
  }
  return out;
}

export function cenaNoTempo(cenas: Cena[], t: number): { i: number; local: number } {
  const ini = inicios(cenas);
  for (let i = cenas.length - 1; i >= 0; i--) if (t >= ini[i]) return { i, local: t - ini[i] };
  return { i: 0, local: 0 };
}

export function transformar(c: Cena, local: number): string {
  const q = Math.min(1, Math.max(0, local / Math.max(0.1, c.duracao)));
  const f = local * 30;
  switch (c.movimento) {
    case 'zoom-in':
      return `scale(${1 + 0.18 * q})`;
    case 'zoom-out':
      return `scale(${1.18 - 0.18 * q})`;
    case 'pan-esq':
      return `scale(1.15) translateX(${(q - 0.5) * 13}%)`;
    case 'pan-dir':
      return `scale(1.15) translateX(${(0.5 - q) * 13}%)`;
    case 'sobe':
      return `scale(1.15) translateY(${(q - 0.5) * 13}%)`;
    case 'tremor':
      return `scale(${1.12 + 0.04 * q}) translate(${Math.sin(f * 1.9) * 0.3 + Math.sin(f * 0.37) * 0.5}%, ${Math.cos(f * 1.3) * 0.25 + Math.sin(f * 0.29) * 0.4}%)`;
    default:
      return 'none';
  }
}

export const FILTRO_CSS: Record<Filtro, string> = {
  nenhum: 'none',
  cinema: 'contrast(1.08) saturate(0.88) sepia(0.08) hue-rotate(-6deg)',
  quente: 'sepia(0.25) saturate(1.1)',
  frio: 'saturate(0.9) hue-rotate(12deg) brightness(1.02)',
  pb: 'grayscale(1) contrast(1.18)',
  vintage: 'sepia(0.4) contrast(0.95) brightness(1.05)',
};

/** Mesmo agrupamento da legenda exportada: grupos de N palavras, destaca a falada. */
export function legendaNoTempo(palavras: Palavra[] | undefined, n: number, local: number, dur: number): { grupo: string[]; ativa: number } | null {
  if (!palavras?.length) return null;
  const ws = palavras.filter((p) => p.t.trim());
  const k = Math.max(1, n);
  for (let g = 0; g < ws.length; g += k) {
    const grupo = ws.slice(g, g + k);
    const fim = Math.min(dur, g + k < ws.length ? ws[g + k].s : grupo[grupo.length - 1].e + 0.25);
    if (local >= grupo[0].s && local < fim) {
      let ativa = 0;
      grupo.forEach((p, i) => local >= p.s && (ativa = i));
      return { grupo: grupo.map((p) => p.t), ativa };
    }
  }
  return null;
}

interface Props {
  projeto: Projeto;
  tempo: number;
  tocando: boolean;
}

export function Player({ projeto, tempo, tocando }: Props): React.JSX.Element {
  const caixa = useRef<HTMLDivElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const musica = useRef<HTMLAudioElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [tam, setTam] = useState({ w: 300, h: 500 });
  const [w, h] = DIMENSOES[projeto.formato];
  const { i, local } = cenaNoTempo(projeto.cenas, tempo);
  const c = projeto.cenas[i];

  useLayoutEffect(() => {
    const el = caixa.current?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      const escala = Math.min(r.width / w, (r.height - 4) / h);
      setTam({ w: Math.floor(w * escala), h: Math.floor(h * escala) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [w, h]);

  // narração da cena atual
  useEffect(() => {
    const a = audio.current;
    if (!a) return;
    if (tocando && c?.audio) {
      const src = urlMidia(c.audio);
      if (a.dataset.src !== src) {
        a.src = src;
        a.dataset.src = src;
        a.currentTime = local;
      }
      void a.play().catch(() => undefined);
    } else a.pause();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tocando, i, c?.audio]);

  // quando parado, ao arrastar a agulha, reposiciona
  useEffect(() => {
    if (tocando) return;
    if (audio.current) audio.current.dataset.src = '';
    if (video.current) video.current.currentTime = Math.min(local, (video.current.duration || 1e9) - 0.05);
  }, [tempo, tocando, local]);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    v.volume = c?.volumeVideo ?? 0;
    if (tocando) {
      v.currentTime = local;
      void v.play().catch(() => undefined);
    } else v.pause();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tocando, i]);

  // música de fundo com "abaixar na fala"
  useEffect(() => {
    const m = musica.current;
    if (!m) return;
    m.volume = Math.min(1, projeto.volumeMusica * (projeto.abaixarMusicaNaFala && c?.audio ? 0.35 : 1));
    if (tocando && projeto.musica) void m.play().catch(() => undefined);
    else m.pause();
  }, [tocando, projeto.musica, projeto.volumeMusica, projeto.abaixarMusicaNaFala, c?.audio]);

  useEffect(() => {
    if (!tocando && musica.current) {
      const d = musica.current.duration;
      if (d) musica.current.currentTime = tempo % d;
    }
  }, [tempo, tocando]);

  const escala = tam.h / h;
  const est = projeto.legenda;
  const leg = c && est.ativa ? legendaNoTempo(c.palavras, est.palavrasPorLinha, local, c.duracao) : null;
  const fonte = est.tamanho * (h / 1920) * (w > h ? 1.3 : 1) * escala;
  const posLeg: React.CSSProperties = est.posicao === 'baixo' ? { bottom: '14%' } : est.posicao === 'cima' ? { top: '14%' } : { top: '50%', transform: 'translateY(-50%)' };
  let opacidade = 1;
  if (c?.transicao === 'fade') opacidade = Math.max(0, Math.min(1, local / 0.35, (c.duracao - local) / 0.35));
  const flash = c?.transicao === 'flash' ? Math.max(0, 1 - local / 0.18) : 0;
  const carimbo = c?.carimbo?.trim().toUpperCase() ?? '';
  const passo = carimbo ? Math.min(0.05, (c.duracao * 0.4) / carimbo.length) : 1;
  const letras = carimbo ? Math.max(0, Math.min(carimbo.length, Math.floor((local - 0.15) / passo) + 1)) : 0;

  return (
    <div ref={caixa} className="player" style={{ width: tam.w, height: tam.h }}>
      <div style={{ position: 'absolute', inset: 0, opacity: opacidade, filter: FILTRO_CSS[projeto.filtro] }}>
        {c?.midia && c.midiaTipo === 'video' ? (
          <video ref={video} src={urlMidia(c.midia)} muted={!c.volumeVideo} playsInline />
        ) : c?.midia ? (
          <img src={urlMidia(c.midia)} style={{ transform: transformar(c, local) }} alt="" />
        ) : (
          <div className="semimg">{c ? `Cena ${i + 1} sem imagem.\nUse "Gerar imagem" ou "Importar".` : 'Sem cenas ainda. Crie no Chat ou clique em "+ Cena".'}</div>
        )}
      </div>
      {projeto.vinheta && <div className="vinheta" />}
      {flash > 0 && <div style={{ position: 'absolute', inset: 0, background: '#fff', opacity: flash }} />}
      {letras > 0 && (
        <div className="carimbo" style={{ fontSize: 40 * (h / 1920) * (w > h ? 1.4 : 1) * escala }}>
          {carimbo.slice(0, letras)}
        </div>
      )}
      {leg && (
        <div className="leg" style={{ ...posLeg, fontFamily: est.fonte, fontSize: fonte, color: est.cor, WebkitTextStroke: `${est.espessura * escala * 1.6}px ${est.contorno}`, paintOrder: 'stroke fill' }}>
          {leg.grupo.map((p, k) => (
            <span key={k} style={k === leg.ativa ? { color: est.destaque, display: 'inline-block', transform: 'scale(1.08)' } : undefined}>
              {(est.maiusculas ? p.toUpperCase() : p) + (k < leg.grupo.length - 1 ? ' ' : '')}
            </span>
          ))}
        </div>
      )}
      <audio ref={audio} />
      {projeto.musica && <audio ref={musica} src={urlMidia(projeto.musica)} loop />}
    </div>
  );
}
