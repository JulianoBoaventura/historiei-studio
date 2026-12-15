// Editor de trecho: mostra o vídeo inteiro (lance baixado ou vídeo importado), com a marcação do trecho que entra na cena.
// Início e fim podem ser escolhidos quadro a quadro, pela tira de quadros ou pelo teclado.
// Tudo o que muda aqui já vale na hora (a edição salva sozinha); "Voltar como estava" desfaz.
import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import type { Cena, Projeto } from '../../../shared/types';
import { trechoVideo } from '../../../shared/trecho';
import { urlMidia } from '../api';

/** passo de um quadro (o vídeo final tem 30 quadros por segundo) */
const QUADRO = 1 / 30;
const arred = (t: number): number => Math.round(t * 1000) / 1000;

/** Tira de miniaturas: desenha o quadro de cada tempo num vídeo escondido, um de cada vez. */
function TiraQuadros({ arquivo, tempos, marcado, aoClicar, altura }: { arquivo: string; tempos: number[]; marcado: (t: number) => string; aoClicar: (t: number) => void; altura: number }): React.JSX.Element {
  const telas = useRef<Array<HTMLCanvasElement | null>>([]);
  const chave = tempos.map((t) => t.toFixed(3)).join(',');
  useEffect(() => {
    let cancelado = false;
    const v = document.createElement('video');
    v.muted = true;
    v.preload = 'auto';
    v.src = urlMidia(arquivo);
    const ir = (t: number): Promise<void> =>
      new Promise((ok) => {
        const pronto = (): void => ok();
        v.addEventListener('seeked', pronto, { once: true });
        v.currentTime = Math.max(0, Math.min(t, (v.duration || t + 1) - 0.05));
      });
    const desenhar = async (): Promise<void> => {
      if (v.readyState < 1) await new Promise((ok) => v.addEventListener('loadedmetadata', ok, { once: true }));
      for (let k = 0; k < tempos.length && !cancelado; k++) {
        await ir(tempos[k]);
        const tela = telas.current[k];
        if (cancelado || !tela || !v.videoWidth) continue;
        tela.width = Math.round((altura * v.videoWidth) / v.videoHeight);
        tela.height = altura;
        tela.getContext('2d')?.drawImage(v, 0, 0, tela.width, tela.height);
      }
    };
    void desenhar().catch(() => undefined);
    return () => {
      cancelado = true;
      v.removeAttribute('src');
      v.load();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arquivo, chave, altura]);
  return (
    <div className="tira-quadros">
      {tempos.map((t, k) => (
        <button key={k} className={`quadro ${marcado(t)}`} onClick={() => aoClicar(t)} title={`${t.toFixed(2)} s`}>
          <canvas ref={(el) => void (telas.current[k] = el)} style={{ height: altura }} />
        </button>
      ))}
    </div>
  );
}

interface Props {
  p: Projeto;
  cenaId: string;
  aoMudar: (id: string, patch: Partial<Cena>) => void;
  aoTrocarCena: (id: string) => void;
  aoFechar: () => void;
}

const CAMPOS = ['midia', 'midiaTipo', 'inicioVideo', 'fimVideo', 'duracao', 'enquadramento', 'volumeVideo', 'visual', 'movimento', 'animacao', 'animacaoDe'] as const;
type Guardado = Pick<Cena, (typeof CAMPOS)[number]>;

const fmt = (s: number): string => {
  const m = Math.floor(Math.max(0, s) / 60);
  const r = Math.max(0, s) - m * 60;
  return `${m}:${r.toFixed(2).padStart(5, '0')}`;
};

/** Cenas que dá para editar aqui: as de lance e as que já têm um vídeo. */
export const cenaDeLance = (c: Cena): boolean => c.visual === 'lance' || c.midiaTipo === 'video';

export function EditorLance({ p, cenaId, aoMudar, aoTrocarCena, aoFechar }: Props): React.JSX.Element | null {
  const c = p.cenas.find((x) => x.id === cenaId);
  const video = useRef<HTMLVideoElement>(null);
  const fimTrecho = useRef<number | null>(null);
  const [agora, setAgora] = useState(0);
  const [dur, setDur] = useState(0);
  const [tocando, setTocando] = useState(false);
  // centro da tira quadro a quadro (só muda com o vídeo parado, para não redesenhar enquanto toca)
  const centroTira = useRef(0);
  // como a cena estava ao abrir (para "Voltar como estava")
  const original = useRef<Record<string, Guardado>>({});
  if (c && !original.current[c.id]) original.current[c.id] = Object.fromEntries(CAMPOS.map((k) => [k, c[k]])) as Guardado;

  const lances = p.lances ?? [];
  const arquivo = c?.midiaTipo === 'video' ? c.midia : undefined;
  const lance = lances.find((l) => l.arquivo === arquivo);
  const trecho = c ? trechoVideo(c) : { inicio: 0, fim: undefined, lento: 1 };
  const inicio = trecho.inicio;
  // sem fim marcado, o trecho vai até a fala da cena acabar
  const fim = trecho.fim ?? inicio + (c?.duracao ?? 0);
  const cenasLance = p.cenas.map((x, i) => ({ x, i })).filter(({ x }) => cenaDeLance(x));

  // ao trocar de cena ou de vídeo, vai para o começo do trecho
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const irInicio = (): void => {
      v.currentTime = Math.min(inicio, Math.max(0, (v.duration || 1e9) - 0.1));
      setDur(v.duration || 0);
    };
    if (v.readyState >= 1) irInicio();
    else v.addEventListener('loadedmetadata', irInicio, { once: true });
    return () => v.removeEventListener('loadedmetadata', irInicio);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cenaId, arquivo]);

  // teclado: ← → um quadro, Shift + ← → um segundo, I marca o início, O marca o fim, espaço toca/pausa
  const teclas = useRef<(e: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    const tecla = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') aoFechar();
      else if (!(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement)) teclas.current(e);
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [aoFechar]);

  if (!c) return null;

  const mudar = (patch: Partial<Cena>): void => aoMudar(c.id, patch);
  const ir = (t: number): void => {
    const v = video.current;
    if (!v) return;
    fimTrecho.current = null;
    v.currentTime = Math.max(0, Math.min(t, (v.duration || t) - 0.05));
  };
  const usarVideo = (arq: string): void => {
    const l = lances.find((x) => x.arquivo === arq);
    mudar({
      midia: arq,
      midiaTipo: 'video',
      visual: 'lance',
      inicioVideo: l?.momentos[0]?.t ?? 0,
      fimVideo: undefined,
      volumeVideo: 0,
      movimento: 'parado',
      animacao: undefined,
      animacaoDe: undefined,
      enquadramento: c.enquadramento ?? (p.formato === '16:9' ? 'preencher' : 'faixa'),
    });
  };
  const marcarInicio = (t: number): void => {
    const ini = arred(Math.max(0, Math.min(t, (dur || t + 1) - 0.2)));
    // o fim marcado antes do novo começo deixa de valer
    const patch: Partial<Cena> = { inicioVideo: ini };
    if (trecho.fim !== undefined) {
      if (trecho.fim <= ini + 0.2) patch.fimVideo = undefined;
      else if (!c.audio) patch.duracao = arred(trecho.fim - ini);
    }
    mudar(patch);
  };
  const marcarFim = (t: number): void => {
    if (t - inicio < 0.2) return;
    const f = arred(Math.min(t, dur || t));
    // sem narração, a cena passa a durar exatamente o trecho
    mudar(c.audio ? { fimVideo: f } : { fimVideo: f, duracao: arred(f - inicio) });
  };
  const verTrecho = (): void => {
    const v = video.current;
    if (!v) return;
    // toca como vai ficar no vídeo: na velocidade certa e parando no fim
    v.playbackRate = 1 / trecho.lento;
    v.currentTime = inicio;
    fimTrecho.current = Math.min(fim, inicio + c.duracao / trecho.lento);
    void v.play();
  };
  const tocarPausar = (): void => {
    const v = video.current;
    if (!v) return;
    fimTrecho.current = null;
    v.playbackRate = 1;
    if (v.paused) void v.play();
    else v.pause();
  };
  teclas.current = (e: KeyboardEvent): void => {
    const passo = e.shiftKey ? 1 : QUADRO;
    if (e.key === 'ArrowLeft') ir(agora - passo);
    else if (e.key === 'ArrowRight') ir(agora + passo);
    else if (e.key === 'i' || e.key === 'I') marcarInicio(agora);
    else if (e.key === 'o' || e.key === 'O') marcarFim(agora);
    else if (e.key === ' ') tocarPausar();
    else return;
    e.preventDefault();
  };
  const pos = (t: number): string => `${dur ? Math.min(100, (t / dur) * 100) : 0}%`;
  const clicarBarra = (e: React.MouseEvent<HTMLDivElement>): void => {
    const r = e.currentTarget.getBoundingClientRect();
    const t = Math.max(0, ((e.clientX - r.left) / r.width) * dur);
    if (e.shiftKey) marcarInicio(t);
    ir(t);
  };
  const idx = cenasLance.findIndex(({ x }) => x.id === c.id);
  const vizinha = (d: number): void => {
    const n = cenasLance[idx + d];
    if (n) aoTrocarCena(n.x.id);
  };
  const desfazer = (): void => {
    const o = original.current[c.id];
    if (o) mudar({ ...o });
  };
  const dentro = agora >= inicio && agora <= fim;
  const durTrecho = fim - inicio;
  // miniaturas: o vídeo inteiro (para achar o lance) e os quadros vizinhos da agulha (para escolher o quadro exato)
  const temposGeral = dur ? Array.from({ length: 12 }, (_, k) => ((k + 0.5) * dur) / 12) : [];
  if (!tocando) centroTira.current = Math.round(agora / QUADRO) * QUADRO;
  const base = centroTira.current;
  const temposPerto = dur ? Array.from({ length: 9 }, (_, k) => base + (k - 4) * QUADRO).filter((t) => t >= 0 && t <= dur) : [];
  const marcaQuadro = (t: number): string =>
    !tocando && Math.abs(t - agora) < QUADRO / 2 ? 'atual' : Math.abs(t - inicio) < QUADRO / 2 ? 'inicio' : Math.abs(t - fim) < QUADRO / 2 ? 'fim' : t > inicio && t < fim ? 'dentro' : '';
  const aviso = !trecho.fim
    ? 'Sem fim marcado: o trecho vai até a fala da cena acabar.'
    : trecho.lento > 1.001
      ? `O trecho (${durTrecho.toFixed(2)} s) é mais curto que a fala (${c.duracao.toFixed(1)} s): ele toca em câmera lenta (${(1 / trecho.lento).toFixed(2).replace('.', ',')}×)${durTrecho * trecho.lento < c.duracao - 0.05 ? ' e o último quadro fica parado no resto' : ''}.`
      : durTrecho > c.duracao + 0.05
        ? `O trecho (${durTrecho.toFixed(2)} s) é mais longo que a fala (${c.duracao.toFixed(1)} s): ele é cortado quando a fala acaba.`
        : 'O trecho tem o mesmo tempo da cena.';

  return (
    <div className="modal-fundo" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
      <div className="modal editor-lance">
        <div className="linha" style={{ marginBottom: 10 }}>
          <b>✂️ Escolher trecho · Cena {p.cenas.indexOf(c) + 1}</b>
          <span className="fraco" style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {c.texto.replace(/\[[^\]]*\]|\*/g, '').slice(0, 120)}
          </span>
          <button className="btn peq" disabled={idx <= 0} onClick={() => vizinha(-1)}>
            ◀ Cena anterior
          </button>
          <button className="btn peq" disabled={idx < 0 || idx >= cenasLance.length - 1} onClick={() => vizinha(1)}>
            Próxima cena ▶
          </button>
          <button className="btn peq" onClick={aoFechar}>
            ✕ Fechar
          </button>
        </div>

        <div className="editor-lance-corpo">
          <div className="editor-lance-video">
            {arquivo ? (
              <video
                ref={video}
                src={urlMidia(arquivo)}
                muted={!c.volumeVideo}
                playsInline
                onClick={tocarPausar}
                onPlay={() => setTocando(true)}
                onPause={() => setTocando(false)}
                onLoadedMetadata={(e) => setDur(e.currentTarget.duration || 0)}
                onTimeUpdate={(e) => {
                  const t = e.currentTarget.currentTime;
                  setAgora(t);
                  if (fimTrecho.current !== null && t >= fimTrecho.current) {
                    e.currentTarget.pause();
                    e.currentTarget.playbackRate = 1;
                    fimTrecho.current = null;
                  }
                }}
              />
            ) : (
              <div className="semimg">Escolha ao lado um vídeo baixado para esta cena.</div>
            )}
            {arquivo && (
              <>
                <TiraQuadros arquivo={arquivo} tempos={temposGeral} altura={54} marcado={(t) => (t >= inicio && t <= fim ? 'dentro' : '')} aoClicar={ir} />
                <div className="barra-lance" onMouseDown={clicarBarra} title="Clique para ir · Shift + clique marca o começo do trecho">
                  {(lance?.momentos ?? []).map((m) => (
                    <i key={m.t} className="marca-momento" style={{ left: pos(m.t) }} />
                  ))}
                  <div className="trecho" style={{ left: pos(inicio), width: dur ? `${Math.min(100, (durTrecho / dur) * 100)}%` : 0 }} />
                  <div className="agulha" style={{ left: pos(agora) }} />
                </div>
                <div className="linha wrap" style={{ marginTop: 8 }}>
                  <button className="btn" onClick={tocarPausar}>
                    {tocando ? '⏸ Pausar' : '▶ Tocar'}
                  </button>
                  <button className="btn peq" onClick={() => ir(agora - 5)}>
                    −5 s
                  </button>
                  <button className="btn peq" onClick={() => ir(agora - 1)}>
                    −1 s
                  </button>
                  <button className="btn peq" onClick={() => ir(agora - QUADRO)} title="Volta um quadro (seta ←)">
                    −1 quadro
                  </button>
                  <button className="btn peq" onClick={() => ir(agora + QUADRO)} title="Avança um quadro (seta →)">
                    +1 quadro
                  </button>
                  <button className="btn peq" onClick={() => ir(agora + 1)}>
                    +1 s
                  </button>
                  <button className="btn peq" onClick={() => ir(agora + 5)}>
                    +5 s
                  </button>
                  <span className="fraco" style={{ marginLeft: 'auto', color: dentro ? 'var(--acento)' : undefined }}>
                    {fmt(agora)} / {fmt(dur)} {dentro ? '· dentro do trecho' : ''}
                  </span>
                </div>
                <div className="fraco" style={{ marginTop: 8 }}>
                  Quadro a quadro (clique num quadro para ir até ele)
                </div>
                <TiraQuadros arquivo={arquivo} tempos={temposPerto} altura={78} marcado={marcaQuadro} aoClicar={ir} />
                <div className="linha wrap" style={{ marginTop: 8 }}>
                  <button className="btn prim" onClick={() => marcarInicio(agora)} title="Tecla I">
                    📍 Começar aqui
                  </button>
                  <button className="btn prim" onClick={() => marcarFim(agora)} disabled={agora - inicio < 0.2} title="Tecla O">
                    🏁 Terminar aqui
                  </button>
                  {trecho.fim !== undefined && (
                    <button className="btn peq" onClick={() => mudar({ fimVideo: undefined })} title="Volta a seguir até a fala acabar">
                      ✕ Tirar o fim
                    </button>
                  )}
                  <button className="btn" onClick={verTrecho}>
                    👁 Ver só o trecho
                  </button>
                  <span className="fraco">
                    Trecho: {fmt(inicio)} até {fmt(fim)} ({durTrecho.toFixed(2)} s)
                  </span>
                </div>
                <div className="dica" style={{ marginTop: 6 }}>
                  {aviso}
                </div>
              </>
            )}
          </div>

          <div className="editor-lance-lado">
            <div className="fraco" style={{ marginBottom: 4 }}>
              Vídeo usado nesta cena
            </div>
            {lances.length ? (
              <select value={arquivo ?? ''} onChange={(e) => e.target.value && usarVideo(e.target.value)} style={{ width: '100%', marginBottom: 10 }}>
                {!lance && <option value={arquivo ?? ''}>{arquivo ? 'Vídeo importado' : 'Escolha…'}</option>}
                {lances.map((l) => (
                  <option key={l.id} value={l.arquivo}>
                    {l.titulo} ({fmt(l.duracao)})
                  </option>
                ))}
              </select>
            ) : (
              <div className="dica">Nenhum vídeo baixado ainda. Baixe na aba ⚽ Lances.</div>
            )}

            {!!lance?.momentos.length && (
              <>
                <div className="fraco" style={{ marginBottom: 4 }}>
                  Trocas de câmera achadas ({lance.momentos.length}) · clique para ver, duplo clique para usar
                </div>
                <div className="momentos">
                  {lance.momentos.map((m) => (
                    <button key={m.t} className={`btn peq${Math.abs(m.t - inicio) < 0.05 ? ' ativo' : ''}`} onClick={() => ir(m.t)} onDoubleClick={() => marcarInicio(m.t)}>
                      {fmt(m.t)}
                    </button>
                  ))}
                </div>
              </>
            )}

            <label className="campo" style={{ marginTop: 10 }}>
              <span>Duração da cena: {c.duracao.toFixed(1)} s</span>
              <input type="range" min={1} max={20} step={0.1} value={c.duracao} onChange={(e) => mudar({ duracao: Number(e.target.value) })} />
            </label>
            <label className="campo">
              <span>Enquadramento</span>
              <select value={c.enquadramento ?? 'preencher'} onChange={(e) => mudar({ enquadramento: e.target.value as Cena['enquadramento'] })}>
                <option value="faixa">Vídeo inteiro com fundo desfocado</option>
                <option value="preencher">Preencher a tela (corta as laterais)</option>
              </select>
            </label>
            <label className="campo">
              <span>Som original do vídeo: {Math.round((c.volumeVideo ?? 0) * 100)}%</span>
              <input type="range" min={0} max={1} step={0.05} value={c.volumeVideo ?? 0} onChange={(e) => mudar({ volumeVideo: Number(e.target.value) })} />
            </label>
            <div className="dica">
              Ache o lance na tira de cima, ajuste quadro a quadro (setas ← →) e marque <b>📍 Começar aqui</b> (tecla I) e <b>🏁 Terminar aqui</b> (tecla O). A faixa laranja é o pedaço que entra no vídeo final. As mudanças já ficam salvas.
            </div>
            <button className="btn peq" onClick={desfazer}>
              ↩ Voltar como estava
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
