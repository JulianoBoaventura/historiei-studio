// Chat com IA (Gemini grátis com busca no Google, ou Groq) e pesquisa de métricas no YouTube.
import type { MensagemChat, PlanoVideo, VideoMetrica } from '../shared/types';
import { exigirChave, lerConfig, salvarConfig } from './store';
import { erroDeModelo, escolherModeloGroq } from '../shared/groq';

export const SISTEMA = `Você é um estrategista de vídeos curtos virais (TikTok, Reels, Shorts) que fala português do Brasil de forma simples e direta.
Quando o usuário citar um nicho ou tema, responda em Markdown com estas seções, sem enrolação:
1. **O que está em alta**: use os dados reais de métricas fornecidos (views, views/dia, likes) e a pesquisa na web. Mostre uma tabela curta e explique o padrão (temas, ganchos, duração, formato).
2. **3 ideias de vídeo** com gancho forte para os 3 primeiros segundos.
3. **Roteiro completo da melhor ideia** (60 a 75 s, cerca de 150 palavras): gancho, contexto com data/local reais quando for história, desenvolvimento, virada, dado forte e pergunta final que reconecta com o início (loop). Divida em CENAS numeradas; para cada cena dê a FALA do locutor e o PROMPT DA IMAGEM em inglês (cena primeiro, personagem curto no fim, estilo consistente).
4. **Skills necessárias**: lista das habilidades, ferramentas e etapas para produzir esse vídeo (ex.: tipo de prompt, edição, ritmo de cortes, efeitos, trilha).
5. **Postagem**: legenda pronta (gancho + 3 fatos + pergunta), hashtags e melhor horário (Brasília).
Nunca invente números de métricas: se não houver dados, diga que é estimativa.`;

const SISTEMA_JSON = `Converta o roteiro da conversa em JSON com exatamente este formato:
{"titulo":"","roteiro":"texto corrido do roteiro","estiloVisual":"estilo visual em inglês, aplicado a todas as imagens","cenas":[{"texto":"fala do locutor em português","prompt":"prompt da imagem em inglês, sem o estilo","movimento":"zoom-in|zoom-out|pan-esq|pan-dir|sobe|tremor|parado","carimbo":"data e local curtos ou vazio"}],"skills":["..."],"legendaPost":"","hashtags":["#..."]}
Use de 8 a 14 cenas com 1 ou 2 frases curtas cada. Responda só o JSON.`;

type Msg = { papel: 'user' | 'ia'; texto: string };

async function postJson(url: string, body: unknown, headers: Record<string, string>): Promise<any> {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const txt = await r.text();
  if (!r.ok) {
    let msg = txt.slice(0, 300);
    try {
      msg = JSON.parse(txt).error?.message ?? msg;
    } catch {
      /* texto puro */
    }
    if (r.status === 429) msg = 'Limite grátis atingido por agora. Espere um pouco, ou cole a chave grátis do Groq na aba Chaves para o app usar de reserva. ' + msg;
    throw Object.assign(new Error(`Erro ${r.status}: ${msg}`), { status: r.status, detalhe: msg });
  }
  return JSON.parse(txt);
}

const GEMINI_RESERVA = 'gemini-flash-lite-latest';

async function gemini(sistema: string, msgs: Msg[], opcoes: { busca?: boolean; json?: boolean }): Promise<{ texto: string; fontes: string[] }> {
  const cfg = lerConfig();
  const key = exigirChave('gemini', 'Google Gemini');
  const body: Record<string, unknown> = {
    systemInstruction: { parts: [{ text: sistema }] },
    contents: msgs.map((m) => ({ role: m.papel === 'ia' ? 'model' : 'user', parts: [{ text: m.texto }] })),
    generationConfig: opcoes.json ? { responseMimeType: 'application/json', temperature: 0.7 } : { temperature: 0.8 },
  };
  if (opcoes.busca) body.tools = [{ google_search: {} }];
  const url = (m: string): string => `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`;
  let d: any;
  try {
    d = await postJson(url(cfg.modeloGemini), body, { 'x-goog-api-key': key });
  } catch (e) {
    // Cada modelo do Gemini tem a sua cota grátis: no limite, tenta o modelo "lite" antes de desistir.
    if ((e as { status?: number }).status !== 429 || cfg.modeloGemini === GEMINI_RESERVA) throw e;
    d = await postJson(url(GEMINI_RESERVA), body, { 'x-goog-api-key': key });
  }
  const c = d.candidates?.[0];
  const texto = (c?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('');
  if (!texto) throw new Error('A IA não respondeu (resposta vazia ou bloqueada). Tente reformular.');
  const fontes = (c?.groundingMetadata?.groundingChunks ?? [])
    .map((g: { web?: { uri?: string; title?: string } }) => (g.web?.uri ? `[${g.web.title ?? 'fonte'}](${g.web.uri})` : ''))
    .filter(Boolean)
    .slice(0, 6);
  return { texto, fontes };
}

/** Lista os modelos que a chave do Groq pode usar agora. */
export async function modelosGroq(): Promise<string[]> {
  const key = exigirChave('groq', 'Groq');
  const r = await fetch('https://api.groq.com/openai/v1/models', { headers: { Authorization: `Bearer ${key}` } });
  if (!r.ok) throw new Error(`Groq: não consegui listar os modelos (erro ${r.status}).`);
  const d = await r.json();
  return (d.data ?? []).filter((m: { active?: boolean }) => m.active !== false).map((m: { id: string }) => m.id);
}

async function groq(sistema: string, msgs: Msg[], opcoes: { json?: boolean }): Promise<{ texto: string; fontes: string[] }> {
  const key = exigirChave('groq', 'Groq');
  const pedir = (model: string): Promise<any> =>
    postJson(
      'https://api.groq.com/openai/v1/chat/completions',
      {
        model,
        messages: [{ role: 'system', content: sistema }, ...msgs.map((m) => ({ role: m.papel === 'ia' ? 'assistant' : 'user', content: m.texto }))],
        temperature: 0.8,
        ...(/gpt-oss/.test(model) ? { reasoning_effort: 'low', include_reasoning: false } : {}),
        ...(opcoes.json ? { response_format: { type: 'json_object' } } : {}),
      },
      { Authorization: `Bearer ${key}` },
    );
  const modelo = lerConfig().modeloGroq;
  let d: any;
  try {
    d = await pedir(modelo);
  } catch (e) {
    const err = e as { status?: number; detalhe?: string };
    if (!err.status || !erroDeModelo(err.status, err.detalhe ?? '')) throw e;
    // O Groq desligou o modelo: escolhe sozinho outro da lista atual e guarda para as próximas vezes.
    const novo = escolherModeloGroq((await modelosGroq()).filter((id) => id !== modelo));
    if (!novo) throw e;
    d = await pedir(novo);
    salvarConfig({ modeloGroq: novo });
  }
  return { texto: d.choices?.[0]?.message?.content ?? '', fontes: [] };
}

/** IA extra compatível com OpenAI: FreeLLMAPI no próprio PC (http://localhost:3001/v1, modelo "auto"), OpenRouter etc. */
async function extra(sistema: string, msgs: Msg[], opcoes: { json?: boolean }): Promise<{ texto: string; fontes: string[] }> {
  const cfg = lerConfig();
  const key = exigirChave('extra', 'IA extra');
  const base = (cfg.urlExtra || 'http://localhost:3001/v1').trim().replace(/\/+$/, '');
  let d: any;
  try {
    d = await postJson(
      `${base}/chat/completions`,
      {
        model: cfg.modeloExtra.trim() || 'auto',
        messages: [{ role: 'system', content: sistema }, ...msgs.map((m) => ({ role: m.papel === 'ia' ? 'assistant' : 'user', content: m.texto }))],
        temperature: 0.8,
        ...(opcoes.json ? { response_format: { type: 'json_object' } } : {}),
      },
      { Authorization: `Bearer ${key}` },
    );
  } catch (e) {
    if ((e as { status?: number }).status) throw e;
    // fetch falhou antes de responder: o programa (ex.: FreeLLMAPI) não está aberto. Conta como "fora do ar" para usar a reserva.
    throw Object.assign(new Error(`IA extra não respondeu em ${base}. O FreeLLMAPI (ou o serviço) está aberto?`), { status: 503 });
  }
  return { texto: d.choices?.[0]?.message?.content ?? '', fontes: [] };
}

type FnIa = (s: string, m: Msg[], o: { busca?: boolean; json?: boolean }) => Promise<{ texto: string; fontes: string[] }>;

/** Erros em que vale tentar o outro provedor: limite grátis (429) ou servidor fora do ar (5xx). */
export function deveTrocarProvedor(e: unknown): boolean {
  const st = (e as { status?: number })?.status;
  return st === 429 || (typeof st === 'number' && st >= 500);
}

function provedor(): FnIa {
  const cfg = lerConfig();
  const todos: Array<[string, FnIa, boolean]> = [
    ['Gemini', gemini, cfg.chaves.gemini],
    ['Groq', groq, cfg.chaves.groq],
    ['IA extra', extra, cfg.chaves.extra],
  ];
  const nomeEscolhido = cfg.provedorTexto === 'groq' ? 'Groq' : cfg.provedorTexto === 'extra' ? 'IA extra' : 'Gemini';
  const ordem = [...todos.filter((t) => t[0] === nomeEscolhido), ...todos.filter((t) => t[0] !== nomeEscolhido)].filter((t) => t[2]);
  if (!ordem.length) throw new Error('Cole uma chave grátis do Gemini ou do Groq na aba "Chaves" para usar o chat.');
  if (ordem.length === 1) return ordem[0][1];
  // Se a IA principal estiver no limite grátis ou fora do ar, responde com a próxima e avisa no topo da resposta.
  return async (s, m, o) => {
    let erro: unknown;
    for (let i = 0; i < ordem.length; i++) {
      try {
        const r = await ordem[i][1](s, m, o);
        if (i === 0 || o.json) return r;
        const aviso = `> ℹ️ ${ordem[0][0]} chegou no limite grátis por agora, então esta resposta veio de **${ordem[i][0]}**${ordem[i][1] === gemini ? '' : ' (sem pesquisa no Google)'}. O limite volta sozinho.\n\n`;
        return { texto: aviso + r.texto, fontes: r.fontes };
      } catch (e) {
        if (!deveTrocarProvedor(e)) throw e;
        erro ??= e;
      }
    }
    throw erro;
  };
}

// ---------- métricas do YouTube ----------
function isoParaSeg(iso: string): number {
  const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso ?? '');
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0;
}

export async function metricasYoutube(nicho: string, dias = 30, soCurtos = true): Promise<VideoMetrica[]> {
  const key = exigirChave('youtube', 'YouTube Data API');
  const cfg = lerConfig();
  const depois = new Date(Date.now() - dias * 86400_000).toISOString();
  const q = new URLSearchParams({
    part: 'snippet',
    q: nicho,
    type: 'video',
    order: 'viewCount',
    publishedAfter: depois,
    regionCode: cfg.regiaoYoutube || 'BR',
    relevanceLanguage: 'pt',
    maxResults: '15',
    key,
  });
  if (soCurtos) q.set('videoDuration', 'short');
  const r = await fetch(`https://www.googleapis.com/youtube/v3/search?${q}`);
  const s = await r.json();
  if (!r.ok) throw new Error(`YouTube: ${s.error?.message ?? r.status}`);
  const ids = (s.items ?? []).map((i: { id: { videoId: string } }) => i.id.videoId).join(',');
  if (!ids) return [];
  const r2 = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&id=${ids}&key=${key}`);
  const v = await r2.json();
  if (!r2.ok) throw new Error(`YouTube: ${v.error?.message ?? r2.status}`);
  return (v.items ?? [])
    .map((it: any): VideoMetrica => {
      const diasNoAr = Math.max(1, Math.round((Date.now() - Date.parse(it.snippet.publishedAt)) / 86400_000));
      const views = Number(it.statistics.viewCount ?? 0);
      return {
        titulo: it.snippet.title,
        canal: it.snippet.channelTitle,
        url: `https://www.youtube.com/watch?v=${it.id}`,
        views,
        likes: Number(it.statistics.likeCount ?? 0),
        comentarios: Number(it.statistics.commentCount ?? 0),
        diasNoAr,
        viewsPorDia: Math.round(views / diasNoAr),
        duracaoSeg: isoParaSeg(it.contentDetails.duration),
        thumb: it.snippet.thumbnails?.medium?.url ?? '',
      };
    })
    .sort((a: VideoMetrica, b: VideoMetrica) => b.viewsPorDia - a.viewsPorDia);
}

export function tabelaCompacta(m: VideoMetrica[]): string {
  if (!m.length) return '';
  const linhas = m
    .slice(0, 12)
    .map((v) => `${v.titulo.slice(0, 70)} | ${v.canal.slice(0, 20)} | ${v.views} views | ${v.viewsPorDia}/dia | ${v.likes} likes | ${v.duracaoSeg}s`);
  return `Dados reais do YouTube (últimos vídeos mais vistos do nicho, ordenados por views/dia):\n${linhas.join('\n')}`;
}

/** Uma rodada de chat. Mantém só as últimas mensagens para gastar poucos tokens. */
export async function conversar(historico: MensagemChat[], texto: string, metricas: VideoMetrica[]): Promise<string> {
  const msgs: Msg[] = historico.slice(-6).map((m) => ({ papel: m.papel, texto: m.texto }));
  const extra = tabelaCompacta(metricas);
  msgs.push({ papel: 'user', texto: extra ? `${texto}\n\n${extra}` : texto });
  const cfg = lerConfig();
  const fn = provedor();
  const { texto: resp, fontes } = await fn(SISTEMA, msgs, { busca: true });
  return fontes.length ? `${resp}\n\n**Fontes:** ${fontes.join(' · ')}` : resp;
}

export function extrairJson(texto: string): unknown {
  const limpo = texto.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  const ini = limpo.indexOf('{');
  const fim = limpo.lastIndexOf('}');
  if (ini < 0 || fim < ini) throw new Error('A IA não devolveu um roteiro válido. Tente de novo.');
  return JSON.parse(limpo.slice(ini, fim + 1));
}

export function normalizarPlano(bruto: any): PlanoVideo {
  const movs = ['zoom-in', 'zoom-out', 'pan-esq', 'pan-dir', 'sobe', 'tremor', 'parado'];
  const cenas = (Array.isArray(bruto?.cenas) ? bruto.cenas : [])
    .filter((c: any) => c && (c.texto || c.prompt))
    .map((c: any, i: number) => ({
      texto: String(c.texto ?? '').trim(),
      prompt: String(c.prompt ?? '').trim(),
      movimento: movs.includes(c.movimento) ? c.movimento : (movs[i % 4] as PlanoVideo['cenas'][number]['movimento']),
      carimbo: c.carimbo ? String(c.carimbo) : undefined,
    }));
  if (!cenas.length) throw new Error('A IA não separou o roteiro em cenas. Peça o roteiro no chat primeiro.');
  return {
    titulo: String(bruto.titulo ?? 'Vídeo'),
    roteiro: String(bruto.roteiro ?? cenas.map((c: { texto: string }) => c.texto).join(' ')),
    estiloVisual: String(bruto.estiloVisual ?? ''),
    cenas,
    skills: Array.isArray(bruto.skills) ? bruto.skills.map(String) : [],
    legendaPost: String(bruto.legendaPost ?? ''),
    hashtags: Array.isArray(bruto.hashtags) ? bruto.hashtags.map((h: unknown) => String(h)) : [],
  };
}

/** Transforma a conversa em cenas prontas para a edição. */
export async function gerarPlano(historico: MensagemChat[]): Promise<PlanoVideo> {
  const ultimaIa = [...historico].reverse().find((m) => m.papel === 'ia');
  if (!ultimaIa) throw new Error('Converse com a IA primeiro para ela montar um roteiro.');
  const fn = provedor();
  const { texto } = await fn(SISTEMA_JSON, [{ papel: 'user', texto: ultimaIa.texto }], { json: true });
  return normalizarPlano(extrairJson(texto));
}

export async function testarTexto(qual?: 'gemini' | 'groq' | 'extra'): Promise<string> {
  const fn = qual === 'groq' ? groq : qual === 'gemini' ? gemini : qual === 'extra' ? extra : provedor();
  const { texto } = await fn('Responda só "ok".', [{ papel: 'user', texto: 'teste' }], {});
  const modelo = qual === 'groq' ? ` (modelo ${lerConfig().modeloGroq})` : '';
  return `IA respondeu: ${texto.slice(0, 40)}${modelo}`;
}
