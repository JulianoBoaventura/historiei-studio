import type React from 'react';
// Prévia ao vivo: imagem com movimento, narração, música, legenda palavra por palavra e carimbo.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Cena, Filtro, Palavra, Projeto } from '../../shared/types';
import { DIMENSOES } from '../../shared/types';
import { comPontuacao, duracaoTransicao, estiloLegenda } from '../../shared/estilo';
import { urlMidia } from './api';
import { animacaoValida, fatorLento } from '../../shared/animacao';
import { trechoVideo } from '../../shared/trecho';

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
export function legendaNoTempo(palavras: Palavra[] | undefined, n: number, local: number, dur: number): { grupo: Palavra[]; ativa: number } | null {
  if (!palavras?.length) return null;
  const ws = palavras.filter((p) => p.t.trim());
  const k = Math.max(1, n);
  for (let g = 0; g < ws.length; g += k) {
    const grupo = ws.slice(g, g + k);
    const fim = Math.min(dur, g + k < ws.length ? ws[g + k].s : grupo[grupo.length - 1].e + 0.35);
    if (local >= grupo[0].s && local < fim) {
      let ativa = 0;
      grupo.forEach((p, i) => local >= p.s && (ativa = i));
      return { grupo, ativa };
    }
  }
  return null;
}

/** Opacidade/transformação das duas imagens durante a transição (mesmo efeito do vídeo exportado). */
export function efeitoTransicao(tipo: Cena['transicao'], q: number): { anterior: React.CSSProperties; atual: React.CSSProperties; cor?: string; corOpacidade?: number } {
  switch (tipo) {
    case 'preto':
    case 'fade':
      return { anterior: { opacity: 1 }, atual: { opacity: q }, cor: '#000', corOpacidade: 1 - Math.abs(2 * q - 1) };
    case 'flash':
      return { anterior: { opacity: 1 }, atual: { opacity: q }, cor: '#fff', corOpacidade: 1 - Math.abs(2 * q - 1) };
    case 'deslizar':
      return { anterior: { transform: `translateX(${-q * 100}%)` }, atual: { transform: `translateX(${(1 - q) * 100}%)` } };
    case 'zoom':
      return { anterior: { transform: `scale(${1 + q})`, opacity: 1 - q }, atual: { opacity: q } };
    default:
      return { anterior: { opacity: 1 }, atual: { opacity: q } };
  }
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
  const fundo = useRef<HTMLVideoElement>(null);
  const [tam, setTam] = useState({ w: 300, h: 500 });
  const [w, h] = DIMENSOES[projeto.formato];
  const { i, local } = cenaNoTempo(projeto.cenas, tempo);
  const c = projeto.cenas[i];
  // lance: o trecho começa no meio do vídeo baixado
  const trecho = c && c.midiaTipo === 'video' ? trechoVideo(c) : { inicio: 0, fim: undefined, lento: 1 };
  const inicioV = trecho.inicio;
  // fator de lentidão: clipe animado pela IA ou trecho de vídeo mais curto que a fala
  const lentoDe = (x: Cena | undefined): number => (!x ? 1 : animacaoValida(x) ? fatorLento(x.duracao, x.animacaoDur ?? 0) : x.midiaTipo === 'video' ? trechoVideo(x).lento : 1);
  /** posição no arquivo de vídeo para o tempo t da cena (para no fim do trecho) */
  const posVideo = (t: number, dur: number): number => Math.min(inicioV + t / lentoDe(c), trecho.fim ?? 1e9, (dur || 1e9) - 0.05);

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
    if (video.current) video.current.currentTime = posVideo(local, video.current.duration);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tempo, tocando, local, inicioV, trecho.fim, trecho.lento]);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const anim = c && animacaoValida(c);
    v.volume = anim ? 0 : (c?.volumeVideo ?? 0);
    v.playbackRate = 1 / lentoDe(c);
    if (tocando) {
      v.currentTime = posVideo(local, v.duration);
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
  const est = estiloLegenda(projeto.legenda);
  const leg = c && est.ativa ? legendaNoTempo(comPontuacao(c.texto, c.palavras), est.palavrasPorLinha, local, c.duracao) : null;
  const fonte = est.tamanho * (h / 1920) * (w > h ? 1.3 : 1) * escala;
  // transição de entrada: nos primeiros instantes a cena anterior ainda aparece por baixo
  const dTrans = c ? duracaoTransicao(projeto, projeto.cenas, i) : 0;
  const ant = dTrans > 0 && local < dTrans ? projeto.cenas[i - 1] : null;
  const efeito = ant ? efeitoTransicao(c.transicao, local / dTrans) : null;
  const carimbo = projeto.semCarimbo ? '' : (c?.carimbo?.trim().toUpperCase() ?? '');
  const passo = carimbo ? Math.min(0.05, (c.duracao * 0.4) / carimbo.length) : 1;
  const letras = carimbo ? Math.max(0, Math.min(carimbo.length, Math.floor((local - 0.15) / passo) + 1)) : 0;
  const px = (v: number): number => v * (h / 1920) * escala;
  const contorno = est.fundo === 'caixa' ? 0 : est.espessura * escala * 1.6;
  const sombra = est.fundo !== 'caixa' && est.sombra > 0 ? `0 ${px(est.sombra * 1.5)}px ${px(est.sombra * 2)}px #000c` : 'none';
  const corFundo = (hex: string, op: number): string => `${hex}${Math.round(op * 255).toString(16).padStart(2, '0')}`;
  const ativa = leg?.grupo[leg.ativa];
  const chaveAnim = ativa ? `${i}-${ativa.s}` : '';

  const camada = (cena: Cena, t: number, estilo: React.CSSProperties = {}, comRef = true): React.JSX.Element => (
    <div style={{ position: 'absolute', inset: 0, filter: FILTRO_CSS[projeto.filtro], ...estilo }}>
      {cena.midia && cena.midiaTipo === 'video' ? (
        comRef ? (
          <>
            {/* faixa: o mesmo vídeo desfocado atrás, como no vídeo exportado */}
            {cena.enquadramento === 'faixa' && <video ref={fundo} src={urlMidia(cena.midia)} muted playsInline style={{ filter: 'blur(18px) brightness(0.85)', transform: 'scale(1.15)' }} />}
            <video
              ref={video}
              src={urlMidia(cena.midia)}
              muted={!cena.volumeVideo}
              playsInline
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                v.playbackRate = 1 / lentoDe(cena);
                v.currentTime = cena.id === c?.id ? posVideo(local, v.duration) : (cena.inicioVideo ?? 0);
              }}
              onPlay={() => void fundo.current?.play().catch(() => undefined)}
              onPause={() => fundo.current?.pause()}
              onSeeked={(e) => fundo.current && (fundo.current.currentTime = e.currentTarget.currentTime)}
              onTimeUpdate={(e) => {
                // fim do trecho escolhido: para no último quadro (como no vídeo exportado)
                const fimT = cena.midiaTipo === 'video' ? trechoVideo(cena).fim : undefined;
                if (fimT !== undefined && e.currentTarget.currentTime >= fimT) e.currentTarget.pause();
                const f = fundo.current;
                if (f && Math.abs(f.currentTime - e.currentTarget.currentTime) > 0.3) f.currentTime = e.currentTarget.currentTime;
              }}
              style={cena.enquadramento === 'faixa' ? { objectFit: 'contain', background: 'transparent' } : undefined}
            />
          </>
        ) : (
          <div style={{ position: 'absolute', inset: 0, background: '#000' }} />
        )
      ) : cena.midia && animacaoValida(cena) ? (
        comRef ? (
          <video key={cena.animacao} ref={video} src={urlMidia(cena.animacao)} muted playsInline style={{ transform: transformar(cena, t) }} />
        ) : (
          <img src={urlMidia(cena.midia)} style={{ transform: transformar(cena, t) }} alt="" />
        )
      ) : cena.midia ? (
        <img src={urlMidia(cena.midia)} style={{ transform: transformar(cena, t) }} alt="" />
      ) : (
        <div className="semimg">{comRef ? `Cena ${i + 1} sem imagem.\nUse "Gerar imagem" ou "Importar".` : ''}</div>
      )}
    </div>
  );

  return (
    <div ref={caixa} className="player" style={{ width: tam.w, height: tam.h }}>
      {ant && camada(ant, ant.duracao + local, efeito!.anterior, false)}
      {c ? camada(c, local, efeito?.atual) : <div className="semimg">Sem cenas ainda. Crie no Chat ou clique em "+ Cena".</div>}
      {efeito?.cor && <div style={{ position: 'absolute', inset: 0, background: efeito.cor, opacity: efeito.corOpacidade }} />}
      {projeto.vinheta && <div className="vinheta" />}
      {letras > 0 && (
        <div className="carimbo" style={{ fontSize: 40 * (h / 1920) * (w > h ? 1.4 : 1) * escala }}>
          {carimbo.slice(0, letras)}
        </div>
      )}
      {leg && (
        <div className="leg" style={{ top: `${Math.max(5, Math.min(95, est.altura))}%`, transform: 'translateY(-50%)' }}>
          <span
            className="leg-linha"
            style={{
              fontFamily: est.fonte,
              fontSize: fonte,
              color: est.cor,
              letterSpacing: px(est.espacoLetras),
              WebkitTextStroke: contorno ? `${contorno}px ${est.contorno}` : undefined,
              paintOrder: 'stroke fill',
              textShadow: sombra,
              background: est.fundo === 'caixa' ? corFundo(est.corFundo, est.opacidadeFundo) : undefined,
              padding: est.fundo === 'caixa' ? `${fonte * 0.12}px ${fonte * 0.25}px` : undefined,
              boxDecorationBreak: 'clone',
              WebkitBoxDecorationBreak: 'clone',
            }}
          >
            {leg.grupo.map((p, k) => {
              const texto = est.maiusculas ? p.t.toUpperCase() : p.t;
              const falada = k === leg.ativa;
              const estilo: React.CSSProperties = falada
                ? {
                    color: est.destaque,
                    // aumenta a fonte (e não "scale"), para empurrar as vizinhas igual ao vídeo exportado
                    fontSize: est.fundo === 'caixa' ? undefined : `${est.escalaDestaque}%`,
                    animation: est.fundo !== 'caixa' && est.animacao !== 'nenhuma' ? `leg-${est.animacao} ${est.animacao === 'pop' ? 90 : 120}ms ease-out` : undefined,
                    ['--esc' as string]: est.escalaDestaque / 100,
                    background: est.fundo === 'caixaPalavra' ? corFundo(est.corFundo, est.opacidadeFundo) : undefined,
                    padding: est.fundo === 'caixaPalavra' ? `0 ${fonte * 0.12}px` : undefined,
                    borderRadius: est.fundo === 'caixaPalavra' ? fonte * 0.12 : undefined,
                  }
                : { color: p.k ? est.corChave : undefined, visibility: est.revelar && k > leg.ativa ? 'hidden' : undefined };
              // o espaço fica FORA do span: dentro de um inline-block ele some e as palavras grudam
              return (
                <span key={k}>
                  {k > 0 && ' '}
                  <span key={falada ? chaveAnim : k} style={estilo}>
                    {texto}
                  </span>
                </span>
              );
            })}
          </span>
        </div>
      )}
      <audio ref={audio} />
      {projeto.musica && <audio ref={musica} src={urlMidia(projeto.musica)} loop />}
    </div>
  );
}
