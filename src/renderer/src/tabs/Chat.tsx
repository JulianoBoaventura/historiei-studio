import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import type { Cena, MensagemChat, Pergunta, PlanoVideo, VideoMetrica } from '../../../shared/types';
import { ANIMACOES, aplicarBriefing, perguntasFixas, textoBriefing } from '../../../shared/briefing';
import { chamar, novoId } from '../api';
import { useApp } from '../App';
import { Markdown } from '../Markdown';
import { estiloPorNome } from '../../../shared/estilos-animacao';

const SUGESTOES = ['Histórias reais que ninguém conhece', 'Mistérios não resolvidos', 'Curiosidades de história do Brasil', 'Finanças pessoais', 'Fatos sobre o espaço', 'Crimes reais'];

const fmt = (n: number): string => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} mi` : n >= 1e3 ? `${(n / 1e3).toFixed(0)} mil` : String(n));

function Metricas({ lista }: { lista: VideoMetrica[] }): React.JSX.Element {
  return (
    <div className="metricas">
      {lista.slice(0, 8).map((v) => (
        <div key={v.url} className="metrica" onClick={() => void chamar('abrirLink', v.url)} title="Abrir no YouTube">
          {v.thumb && <img src={v.thumb} alt="" />}
          <div>
            <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v.titulo}</div>
            <div className="fraco">{v.canal}</div>
            <div>
              <b>{fmt(v.views)}</b> views · <b>{fmt(v.viewsPorDia)}</b>/dia
            </div>
            <div className="fraco">
              ❤ {fmt(v.likes)} · 💬 {fmt(v.comentarios)} · {v.duracaoSeg}s · há {v.diasNoAr}d
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

const PADRAO_RESPOSTA: Record<string, string> = {
  entonacao: 'Grave e misteriosa',
  voz: 'Masculina (Antonio)',
  imagens: 'Documentário realista',
  animacao: 'Dinâmica, variando bastante',
  ritmo: 'Fluido (dissolver entre as cenas)',
  legenda: 'Viral amarelo',
  duracao: '60 a 75 s',
};

/** Perguntas da IA antes de escrever o roteiro: escolha por botões ou escreva outra resposta. */
function CartaoPerguntas({ perguntas, ocupado, aoEnviar }: { perguntas: Pergunta[]; ocupado: boolean; aoEnviar: (r: Record<string, string>) => void }): React.JSX.Element {
  const [resp, setResp] = useState<Record<string, string>>(() => Object.fromEntries(perguntas.map((q) => [q.id, PADRAO_RESPOSTA[q.id] ?? q.opcoes[0] ?? ''])));
  const [outra, setOutra] = useState<Record<string, boolean>>({});
  return (
    <div className="perguntas">
      <div className="perguntas-tit">Antes de escrever, me responda:</div>
      {perguntas.map((q) => (
        <div key={q.id} className="pergunta">
          <div className="pergunta-txt">{q.pergunta}</div>
          <div className="chips">
            {q.opcoes.map((o) => (
              <button key={o} className={`chip ${!outra[q.id] && resp[q.id] === o ? 'ativa' : ''}`} onClick={() => (setOutra((x) => ({ ...x, [q.id]: false })), setResp((r) => ({ ...r, [q.id]: o })))}>
                {o}
              </button>
            ))}
            <button className={`chip ${outra[q.id] ? 'ativa' : ''}`} onClick={() => (setOutra((x) => ({ ...x, [q.id]: true })), setResp((r) => ({ ...r, [q.id]: '' })))}>
              Outra…
            </button>
          </div>
          {outra[q.id] && <input type="text" autoFocus placeholder="Escreva a sua resposta" value={resp[q.id] ?? ''} onChange={(e) => setResp((r) => ({ ...r, [q.id]: e.target.value }))} />}
        </div>
      ))}
      <div className="linha wrap" style={{ marginTop: 10 }}>
        <button className="btn prim" disabled={ocupado} onClick={() => aoEnviar(resp)}>
          ✍️ Escrever o roteiro
        </button>
        <span className="fraco">A voz, o estilo das imagens, a legenda e o ritmo já ficam ajustados na Edição.</span>
      </div>
    </div>
  );
}

export function Chat(): React.JSX.Element {
  const { projeto, mudar, config, tentar, irPara, avisar } = useApp();
  const [texto, setTexto] = useState('');
  const [dias, setDias] = useState(30);
  const [curtos, setCurtos] = useState(true);
  const [pesquisar, setPesquisar] = useState(true);
  const [ocupado, setOcupado] = useState('');
  const fim = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fim.current?.scrollIntoView({ behavior: 'smooth' });
  }, [projeto.chat.length, ocupado]);

  async function enviar(msg = texto, briefing = false): Promise<void> {
    const t = msg.trim();
    if (!t || ocupado) return;
    setTexto('');
    const nicho = projeto.nicho || t;
    let metricas: VideoMetrica[] = [];
    if (pesquisar && config.chaves.youtube && !briefing) {
      setOcupado('Buscando métricas no YouTube…');
      metricas = (await tentar(() => chamar<VideoMetrica[]>('chat.metricas', nicho, dias, curtos))) ?? [];
    }
    const historico = projeto.chat;
    const minha: MensagemChat = { papel: 'user', texto: t, em: new Date().toISOString(), metricas: metricas.length ? metricas : undefined, ...(briefing ? { briefing: true } : {}) };
    mudar((p) => ({ ...p, nicho: p.nicho || t.slice(0, 60), chat: [...p.chat, minha] }));
    setOcupado(briefing ? 'Escrevendo o roteiro com as suas respostas…' : 'A IA está pesquisando e escrevendo…');
    const resp = await tentar(() => chamar<{ texto: string; perguntas?: Pergunta[] }>('chat.enviar', historico, t, metricas));
    if (resp) {
      // tema novo: a IA pergunta antes de montar (perguntas do tema + as fixas do app)
      const perguntas = resp.perguntas ? [...resp.perguntas, ...perguntasFixas(projeto)] : undefined;
      mudar((p) => ({ ...p, chat: [...p.chat, { papel: 'ia', texto: resp.texto, em: new Date().toISOString(), ...(perguntas ? { perguntas } : {}) }] }));
    }
    setOcupado('');
  }

  async function paraEdicao(): Promise<void> {
    setOcupado('Separando o roteiro em cenas…');
    const plano = await tentar(() => chamar<PlanoVideo>('chat.plano', projeto.chat));
    setOcupado('');
    if (!plano) return;
    if (projeto.cenas.length && !confirm(`Substituir as ${projeto.cenas.length} cenas atuais pelo novo roteiro?`)) return;
    const anim = ANIMACOES.find((a) => a.nome === projeto.briefing?.animacao);
    const cenas: Cena[] = plano.cenas.map((c, i) => ({
      id: novoId(),
      parte: c.parte,
      texto: c.texto,
      prompt: c.prompt,
      acao: c.acao,
      duracao: Math.max(2.5, Math.min(8, c.texto.split(/\s+/).length / 2.4)),
      movimento: c.movimento ?? anim?.movimentos[i % anim.movimentos.length] ?? 'zoom-in',
      carimbo: c.carimbo,
      transicao: i === 0 ? 'corte' : (c.transicao ?? 'dissolver'),
    }));
    mudar((p) => ({
      ...p,
      nome: p.nome === 'Novo vídeo' || p.nome === 'Meu primeiro vídeo' ? plano.titulo : p.nome,
      roteiro: plano.roteiro,
      // o estilo escolhido nas perguntas vale mais que o sugerido pela IA
      estiloVisual: estiloPorNome(p.briefing?.imagens) ? p.estiloVisual : (estiloPorNome(plano.estiloVisual)?.prompt ?? (plano.estiloVisual || p.estiloVisual)),
      skills: plano.skills,
      legendaPost: plano.legendaPost,
      hashtags: plano.hashtags,
      cenas,
    }));
    avisar(`${cenas.length} cenas criadas. Agora gere as imagens e as vozes.`, 'ok');
    irPara('edicao');
  }

  const temIa = config.chaves.gemini || config.chaves.groq || config.chaves.extra;

  return (
    <div className="chat">
      <div className="chat-cab">
        <label className="campo" style={{ flex: 1, minWidth: 220, margin: 0 }}>
          <span>Nicho que você quer pesquisar</span>
          <input type="text" value={projeto.nicho} placeholder="ex.: histórias reais de naufrágios" onChange={(e) => mudar((p) => ({ ...p, nicho: e.target.value }))} />
        </label>
        <label className="campo" style={{ margin: 0, width: 130 }}>
          <span>Período</span>
          <select value={dias} onChange={(e) => setDias(Number(e.target.value))}>
            <option value={7}>7 dias</option>
            <option value={30}>30 dias</option>
            <option value={90}>90 dias</option>
            <option value={365}>1 ano</option>
          </select>
        </label>
        <label className="linha" title={config.chaves.youtube ? '' : 'Cole a chave do YouTube na aba Chaves para ver métricas reais'}>
          <input type="checkbox" checked={pesquisar && config.chaves.youtube} disabled={!config.chaves.youtube} onChange={(e) => setPesquisar(e.target.checked)} /> Métricas do YouTube
        </label>
        <label className="linha">
          <input type="checkbox" checked={curtos} onChange={(e) => setCurtos(e.target.checked)} /> Só vídeos curtos
        </label>
        {projeto.chat.length > 0 && (
          <button className="btn peq" onClick={() => confirm('Limpar a conversa?') && mudar((p) => ({ ...p, chat: [] }))}>
            Limpar
          </button>
        )}
      </div>

      <div className="msgs">
        {!projeto.chat.length && (
          <div className="vazio">
            <h2>Sobre o que vai ser o vídeo?</h2>
            <p>Diga o tema. A IA mostra o que está em alta e 3 ideias, faz algumas perguntas (voz, imagens, legenda, ritmo e o que mais precisar) e só então escreve o roteiro completo, cena por cena.</p>
            {!temIa && (
              <p>
                Primeiro cole uma chave grátis do Gemini na aba{' '}
                <a href="#" onClick={(e) => (e.preventDefault(), irPara('chaves'))}>
                  Chaves
                </a>
                .
              </p>
            )}
            <div className="sugestoes">
              {SUGESTOES.map((s) => (
                <button key={s} className="chip" onClick={() => (mudar((p) => ({ ...p, nicho: s })), void enviar(`Pesquise o nicho "${s}" e monte o vídeo.`))}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {projeto.chat.map((m, i) => (
          <div key={i} className={`msg ${m.papel}`}>
            {m.papel === 'ia' ? <Markdown texto={m.texto} /> : <div style={{ whiteSpace: 'pre-wrap' }}>{m.texto}</div>}
            {m.metricas && <Metricas lista={m.metricas} />}
            {m.papel === 'ia' && i === projeto.chat.length - 1 && m.perguntas?.length ? (
              <CartaoPerguntas
                perguntas={m.perguntas}
                ocupado={!!ocupado}
                aoEnviar={(r) => {
                  mudar((p) => aplicarBriefing(p, r));
                  void enviar(textoBriefing(m.perguntas!, r), true);
                }}
              />
            ) : m.papel === 'ia' && i === projeto.chat.length - 1 && (
              <div className="linha wrap" style={{ marginTop: 10 }}>
                <button className="btn prim" disabled={!!ocupado} onClick={() => void paraEdicao()}>
                  🎬 Mandar para a Edição
                </button>
                <button className="btn" disabled={!!ocupado} onClick={() => void enviar('Deixe o gancho mais forte e mais chocante, sem mudar o resto.')}>
                  Gancho mais forte
                </button>
                <button className="btn" disabled={!!ocupado} onClick={() => void enviar('Mais suspense: mais loops abertos e pausas dramáticas nos momentos certos.')}>
                  Mais suspense
                </button>
                <button className="btn" disabled={!!ocupado} onClick={() => void enviar('Encurte o roteiro em 20% sem perder os fatos principais.')}>
                  Encurtar 20%
                </button>
                <button className="btn" disabled={!!ocupado} onClick={() => void enviar('Faça o roteiro com outra das 3 ideias, com o mesmo briefing.')}>
                  Outra ideia
                </button>
                <button className="btn" onClick={() => void navigator.clipboard.writeText(m.texto).then(() => avisar('Copiado.', 'ok'))}>
                  Copiar
                </button>
              </div>
            )}
          </div>
        ))}
        {ocupado && <div className="msg ia fraco">⏳ {ocupado}</div>}
        <div ref={fim} />
      </div>

      <div className="chat-pe">
        <textarea
          value={texto}
          placeholder="Escreva aqui… (Enter envia, Shift+Enter quebra linha)"
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void enviar();
            }
          }}
        />
        <button className="btn prim" disabled={!texto.trim() || !!ocupado} onClick={() => void enviar()}>
          Enviar
        </button>
      </div>
    </div>
  );
}
