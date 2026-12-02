import type React from 'react';
import { useEffect, useState } from 'react';
import type { ContaZernio, Post } from '../../../shared/types';
import { chamar, urlMidia } from '../api';
import { useApp } from '../App';

const ICONE: Record<string, string> = { tiktok: '🎵', instagram: '📸', youtube: '▶️', facebook: '📘', twitter: '𝕏', threads: '🧵', linkedin: '💼', pinterest: '📌', bluesky: '🦋' };

function proximoHorario(h: number): string {
  const d = new Date();
  d.setHours(h, 0, 0, 0);
  if (d.getTime() < Date.now() + 10 * 60_000) d.setDate(d.getDate() + 1);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function Postar(): React.JSX.Element {
  const { projeto: p, mudar, config, tentar, avisar, irPara } = useApp();
  const [arquivo, setArquivo] = useState(p.exportacoes[0]?.arquivo ?? '');
  const [contas, setContas] = useState<ContaZernio[] | null>(null);
  const [escolhidas, setEscolhidas] = useState<string[]>([]);
  const [quando, setQuando] = useState<'agora' | 'agendar'>('agendar');
  const [data, setData] = useState(proximoHorario(19));
  const [confirmar, setConfirmar] = useState(false);
  const [enviando, setEnviando] = useState(false);

  async function carregarContas(): Promise<void> {
    const c = await tentar(() => chamar<ContaZernio[]>('zernio.contas'));
    if (c) setContas(c);
  }

  useEffect(() => {
    if (config.chaves.zernio) void carregarContas();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.chaves.zernio]);

  async function publicar(): Promise<void> {
    setConfirmar(false);
    setEnviando(true);
    const sel = (contas ?? []).filter((c) => escolhidas.includes(c.id));
    const r = await tentar(() =>
      chamar<Post>('zernio.postar', { arquivo, titulo: p.nome, legenda: p.legendaPost, hashtags: p.hashtags, contas: sel, agendarPara: quando === 'agendar' ? data : undefined }),
    );
    setEnviando(false);
    if (!r) return;
    mudar((x) => ({ ...x, posts: [r, ...x.posts] }));
    avisar(quando === 'agora' ? 'Enviado para publicação.' : `Agendado para ${new Date(data).toLocaleString('pt-BR')}.`, 'ok');
  }

  async function atualizar(post: Post): Promise<void> {
    const r = await tentar(() => chamar<{ status: string; erro?: string }>('zernio.status', post.id));
    if (r) mudar((x) => ({ ...x, posts: x.posts.map((y) => (y.id === post.id ? { ...y, ...r } : y)) }));
  }

  const legendaFinal = [p.legendaPost.trim(), p.hashtags.map((h) => (h.startsWith('#') ? h : `#${h}`)).join(' ')].filter(Boolean).join('\n\n');
  const pronto = arquivo && escolhidas.length && (quando === 'agora' || data);

  return (
    <div className="pagina">
      <div className="pagina-interna">
        {!config.chaves.zernio && (
          <div className="aviso">
            Cole a chave da Zernio na aba{' '}
            <a href="#" onClick={(e) => (e.preventDefault(), irPara('chaves'))}>
              Chaves
            </a>{' '}
            para postar e agendar.
          </div>
        )}
        <div className="postar">
          <div className="card">
            <h3 className="titulo">Vídeo</h3>
            {p.exportacoes.length ? (
              <>
                <select value={arquivo} onChange={(e) => setArquivo(e.target.value)} style={{ marginBottom: 10 }}>
                  {p.exportacoes.map((x) => (
                    <option key={x.arquivo + x.em} value={x.arquivo}>
                      {new Date(x.em).toLocaleString('pt-BR')} · {x.tamanhoMB} MB
                    </option>
                  ))}
                </select>
                {arquivo && <video src={urlMidia(arquivo)} controls style={{ width: '100%', borderRadius: 8, background: '#000', maxHeight: 520 }} />}
              </>
            ) : (
              <p className="fraco">
                Nenhum vídeo exportado neste projeto.{' '}
                <a href="#" onClick={(e) => (e.preventDefault(), irPara('edicao'))}>
                  Ir para a Edição
                </a>
              </p>
            )}
          </div>

          <div style={{ display: 'grid', gap: 14 }}>
            <div className="card">
              <h3 className="titulo">Legenda do post</h3>
              <textarea rows={6} value={p.legendaPost} onChange={(e) => mudar((x) => ({ ...x, legendaPost: e.target.value }))} placeholder="Gancho + 3 fatos + pergunta" />
              <label className="campo" style={{ marginTop: 10 }}>
                <span>Hashtags (separadas por espaço)</span>
                <input type="text" value={p.hashtags.join(' ')} onChange={(e) => mudar((x) => ({ ...x, hashtags: e.target.value.split(/\s+/).filter(Boolean) }))} />
              </label>
              <div className="fraco">{legendaFinal.length} / 2200 caracteres</div>
            </div>

            <div className="card">
              <div className="linha" style={{ marginBottom: 10 }}>
                <h3 className="titulo" style={{ margin: 0 }}>
                  Contas (Zernio)
                </h3>
                <div className="espaco" />
                <button className="btn peq" disabled={!config.chaves.zernio} onClick={() => void carregarContas()}>
                  ↻ Atualizar
                </button>
              </div>
              {contas === null ? (
                <p className="fraco">{config.chaves.zernio ? 'Carregando…' : '—'}</p>
              ) : contas.length ? (
                <div className="contas">
                  {contas.map((c) => {
                    const ativa = escolhidas.includes(c.id);
                    return (
                      <div key={c.id} className={`conta ${ativa ? 'sel' : ''}`} onClick={() => setEscolhidas((e) => (ativa ? e.filter((x) => x !== c.id) : [...e, c.id]))}>
                        <input type="checkbox" checked={ativa} readOnly /> {ICONE[c.plataforma] ?? '🌐'} {c.usuario} <span className="fraco">{c.plataforma}</span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="fraco">Nenhuma rede conectada. Conecte suas redes no painel da Zernio.</p>
              )}
            </div>

            <div className="card">
              <h3 className="titulo">Quando</h3>
              <div className="linha wrap" style={{ marginBottom: 10 }}>
                <label className="linha">
                  <input type="radio" checked={quando === 'agora'} onChange={() => setQuando('agora')} /> Publicar agora
                </label>
                <label className="linha">
                  <input type="radio" checked={quando === 'agendar'} onChange={() => setQuando('agendar')} /> Agendar
                </label>
              </div>
              {quando === 'agendar' && (
                <div className="linha wrap">
                  <input type="datetime-local" value={data} onChange={(e) => setData(e.target.value)} style={{ width: 230 }} />
                  <button className="chip" onClick={() => setData(proximoHorario(12))}>
                    12h
                  </button>
                  <button className="chip" onClick={() => setData(proximoHorario(19))}>
                    19h
                  </button>
                  <button className="chip" onClick={() => setData(proximoHorario(21))}>
                    21h
                  </button>
                  <span className="fraco">Melhores horários: 12–13h e 19–21h</span>
                </div>
              )}
              <div className="linha" style={{ marginTop: 14 }}>
                {confirmar ? (
                  <>
                    <span>
                      Confirma {quando === 'agora' ? 'publicar agora' : 'o agendamento'} em {escolhidas.length} conta(s)?
                    </span>
                    <button className="btn prim" onClick={() => void publicar()}>
                      Sim, enviar
                    </button>
                    <button className="btn" onClick={() => setConfirmar(false)}>
                      Cancelar
                    </button>
                  </>
                ) : (
                  <button className="btn prim" disabled={!pronto || enviando} onClick={() => setConfirmar(true)}>
                    {enviando ? '⏳ Enviando vídeo…' : quando === 'agora' ? '🚀 Publicar' : '📅 Agendar'}
                  </button>
                )}
              </div>
            </div>

            {p.posts.length > 0 && (
              <div className="card">
                <h3 className="titulo">Enviados</h3>
                <table className="tabela">
                  <tbody>
                    {p.posts.map((x) => (
                      <tr key={x.id}>
                        <td>{new Date(x.em).toLocaleString('pt-BR')}</td>
                        <td>{x.redes.map((r) => ICONE[r] ?? r).join(' ')}</td>
                        <td>{x.agendadoPara ? `para ${new Date(x.agendadoPara).toLocaleString('pt-BR')}` : 'agora'}</td>
                        <td>
                          <span className="tag">{x.status}</span> {x.erro && <span style={{ color: 'var(--erro)' }}>{x.erro}</span>}
                        </td>
                        <td>
                          <button className="btn peq" onClick={() => void atualizar(x)}>
                            ↻
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
