// Editor de lance: mostra o vídeo baixado inteiro, com a marcação do trecho que entra na cena.
// Tudo o que muda aqui já vale na hora (a edição salva sozinha); "Voltar como estava" desfaz.
import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import type { Cena, Projeto } from '../../../shared/types';
import { urlMidia } from '../api';

interface Props {
  p: Projeto;
  cenaId: string;
  aoMudar: (id: string, patch: Partial<Cena>) => void;
  aoTrocarCena: (id: string) => void;
  aoFechar: () => void;
}

const CAMPOS = ['midia', 'midiaTipo', 'inicioVideo', 'duracao', 'enquadramento', 'volumeVideo', 'visual', 'movimento', 'animacao', 'animacaoDe'] as const;
type Guardado = Pick<Cena, (typeof CAMPOS)[number]>;

const fmt = (s: number): string => {
  const m = Math.floor(Math.max(0, s) / 60);
  const r = Math.max(0, s) - m * 60;
  return `${m}:${r.toFixed(1).padStart(4, '0')}`;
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
  // como a cena estava ao abrir (para "Voltar como estava")
  const original = useRef<Record<string, Guardado>>({});
  if (c && !original.current[c.id]) original.current[c.id] = Object.fromEntries(CAMPOS.map((k) => [k, c[k]])) as Guardado;

  const lances = p.lances ?? [];
  const arquivo = c?.midiaTipo === 'video' ? c.midia : undefined;
  const lance = lances.find((l) => l.arquivo === arquivo);
  const inicio = c?.inicioVideo ?? 0;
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

  useEffect(() => {
    const tecla = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') aoFechar();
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
      volumeVideo: 0,
      movimento: 'parado',
      animacao: undefined,
      animacaoDe: undefined,
      enquadramento: c.enquadramento ?? (p.formato === '16:9' ? 'preencher' : 'faixa'),
    });
  };
  const marcarInicio = (t: number): void => mudar({ inicioVideo: Math.round(Math.max(0, Math.min(t, (dur || t + 1) - 0.5)) * 100) / 100 });
  const marcarFim = (): void => {
    const t = video.current?.currentTime ?? 0;
    if (t - inicio < 0.5) return;
    mudar({ duracao: Math.round((t - inicio) * 10) / 10 });
  };
  const verTrecho = (): void => {
    const v = video.current;
    if (!v) return;
    v.currentTime = inicio;
    fimTrecho.current = inicio + c.duracao;
    void v.play();
  };
  const tocarPausar = (): void => {
    const v = video.current;
    if (!v) return;
    fimTrecho.current = null;
    if (v.paused) void v.play();
    else v.pause();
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
  const dentro = agora >= inicio && agora <= inicio + c.duracao;

  return (
    <div className="modal-fundo" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
      <div className="modal editor-lance">
        <div className="linha" style={{ marginBottom: 10 }}>
          <b>✂️ Editar lance · Cena {p.cenas.indexOf(c) + 1}</b>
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
                    fimTrecho.current = null;
                  }
                }}
              />
            ) : (
              <div className="semimg">Escolha ao lado um vídeo baixado para esta cena.</div>
            )}
            {arquivo && (
              <>
                <div className="barra-lance" onMouseDown={clicarBarra} title="Clique para ir · Shift + clique marca o começo do trecho">
                  {(lance?.momentos ?? []).map((m) => (
                    <i key={m.t} className="marca-momento" style={{ left: pos(m.t) }} />
                  ))}
                  <div className="trecho" style={{ left: pos(inicio), width: dur ? `${Math.min(100, (c.duracao / dur) * 100)}%` : 0 }} />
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
                  <button className="btn peq" onClick={() => ir(agora - 1 / 30)} title="Volta um quadro">
                    −1 quadro
                  </button>
                  <button className="btn peq" onClick={() => ir(agora + 1 / 30)} title="Avança um quadro">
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
                <div className="linha wrap" style={{ marginTop: 8 }}>
                  <button className="btn prim" onClick={() => marcarInicio(agora)}>
                    📍 Começar o trecho aqui
                  </button>
                  <button className="btn" onClick={marcarFim} disabled={agora - inicio < 0.5} title="Muda a duração da cena para terminar neste ponto">
                    🏁 Terminar aqui
                  </button>
                  <button className="btn" onClick={verTrecho}>
                    👁 Ver só o trecho
                  </button>
                  <span className="fraco">
                    Trecho: {fmt(inicio)} até {fmt(inicio + c.duracao)} ({c.duracao.toFixed(1)} s)
                  </span>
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
              Pause no lance e clique em <b>📍 Começar o trecho aqui</b> (ou Shift + clique na barra). A faixa laranja é o pedaço que entra no vídeo. As mudanças já ficam salvas.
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
