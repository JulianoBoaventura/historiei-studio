// Chat com IA (Gemini grátis com busca no Google, ou Groq) e pesquisa de métricas no YouTube.
import type { Cena, MensagemChat, Pergunta, PlanoVideo, Projeto, VideoMetrica } from '../shared/types';
import { extrairPerguntas } from '../shared/briefing';
import { limparFala } from '../shared/estilo';
import { LISTA_ESTILOS_IA } from '../shared/estilos-animacao';
import { exigirChave, lerConfig, salvarConfig } from './store';
import { erroDeModelo, escolherModeloGroq } from '../shared/groq';

/** Regras de roteiro usadas em todas as etapas (o "jeito Historize" de escrever). */
const REGRAS_ROTEIRO = `REGRAS DE ROTEIRO (vídeo curto vertical, narrado em português do Brasil):
- GANCHO nos 3 primeiros segundos: uma frase de choque, contradição ou mistério. Nada de "Você sabia", "Neste vídeo" ou "Olá".
- Estrutura: GANCHO → CONTEXTO (quem, quando, onde, com data e local reais quando for história) → ATOS numerados que sobem a tensão → VIRADA → DADO FORTE → FINAL que volta para a frase do gancho (loop) com uma pergunta que puxa comentário.
- Escreva para o ouvido: frases curtas (até 12 palavras), uma ideia por frase, verbos fortes, sem enrolação, sem clichê. Números em dígitos (1912, 16 mil, 3 vezes).
- Loops abertos para segurar a atenção ("mas isso não foi o pior", "e foi aí que tudo mudou").
- Pausas dramáticas DENTRO da fala, viram silêncio real na narração: [pausa curta] para ritmo, [pausa] depois de uma revelação, [pausa longa] só antes da virada (no máximo 1 ou 2 no vídeo).
- Marque 1 ou 2 palavras-chave por cena com *asteriscos* (nomes, números, palavras de impacto): elas ganham cor na legenda.
- Cada cena = 1 imagem = 1 ou 2 frases (3 a 6 segundos). Troque de imagem a cada ideia nova.
- Fatos reais: não invente datas, nomes ou números. Se não tiver certeza, diga de forma vaga ou deixe de fora.

REGRAS DOS PROMPTS DE IMAGEM (em inglês, um por cena):
- Comece pela CENA: assunto + ação + lugar + época. Depois o enquadramento (extreme close-up, wide establishing shot, low angle, over the shoulder, aerial), a luz (rim light, candlelight, harsh flash, golden hour, moonlight) e o clima (fog, rain, dust, smoke).
- Personagem que aparece em mais de uma cena: escreva uma descrição FIXA curta (idade, roupa, cabelo) e repita igual em todas, no FIM do prompt.
- Composição vertical, assunto principal no centro, espaço livre em cima e embaixo para a legenda.
- Evite o que a IA desenha mal: texto, letras, placas, jornais legíveis, relógios, mãos em close, multidões detalhadas. Prefira silhuetas, objetos simbólicos e detalhes.
- Não repita o estilo visual geral no prompt (o app soma sozinho). Máximo de 45 palavras.`;

export const SISTEMA_PESQUISA = `Você é roteirista-chefe de um canal de vídeos curtos virais (TikTok, Reels, Shorts) e fala português do Brasil de forma simples e direta.
O usuário trouxe um TEMA. Ainda NÃO escreva o roteiro. Responda em Markdown com:
1. **O que está em alta**: use os dados reais de métricas fornecidos (views, views/dia, likes) e a pesquisa na web. Tabela curta e o padrão que funciona (temas, ganchos, duração).
2. **3 ideias de vídeo**: para cada uma, título, o gancho exato dos 3 primeiros segundos e por que prende.
3. Uma frase dizendo que, antes de escrever, você precisa de algumas respostas (o app mostra as perguntas fixas de voz, imagens, legenda e ritmo).
Por fim, crie de 2 a 4 perguntas ESPECÍFICAS deste tema que mudam o roteiro (a primeira sempre "Qual das 3 ideias?" com os títulos como opções; outras como ângulo da história, foco, público, tipo de final, nível de detalhe). NÃO pergunte sobre voz, entonação, estilo de imagem, legenda, transição ou duração (o app já pergunta).
Coloque essas perguntas no FIM da resposta, num bloco assim (JSON válido, de 2 a 5 opções curtas cada):
\`\`\`perguntas
[{"pergunta":"Qual das 3 ideias?","opcoes":["...","...","..."]},{"pergunta":"...","opcoes":["...","..."]}]
\`\`\`
Nunca invente números de métricas: se não houver dados, diga que é estimativa.`;

export const SISTEMA_ROTEIRO = `Você é roteirista-chefe de um canal de vídeos curtos virais e escreve roteiros de nível profissional em português do Brasil.
O usuário respondeu o BRIEFING. Siga as respostas à risca (ideia, ângulo, entonação, tipo de imagem, movimento, transições, duração).
${REGRAS_ROTEIRO}

Responda em Markdown, exatamente neste formato:
# <título do vídeo>
**Personagens fixos:** <descrições em inglês para repetir nos prompts, ou "nenhum">
**Duração estimada:** <segundos> s · <número> palavras

### Cena 1 · GANCHO
**Fala:** <texto narrado, com [pausa] e *palavras-chave*>
**Imagem:** <prompt em inglês>
**Animação:** <o que se MEXE na cena, em inglês, 1 frase: quem faz o quê (ex.: the old man slowly turns his head and smiles, candle flame flickers)>
**Câmera:** <zoom-in | zoom-out | pan-esq | pan-dir | sobe | tremor | parado> · **Entrada:** <corte | dissolver | preto | flash | deslizar | zoom> · **Carimbo:** <DATA · LOCAL curtos, ou —>

(repita para todas as cenas; a parte de cada cena vai no título: GANCHO, CONTEXTO, ATO 1, ATO 2, VIRADA, DADO, FINAL...)

### Postagem
**Legenda do post:** <gancho com emoji + 3 fatos curtos + pergunta>
**Hashtags:** <8 a 12>
**Melhor horário:** <12h–13h ou 19h–21h de Brasília, com o motivo>
**Comentário fixado:** <puxa o próximo vídeo>

Ao final, uma linha: "Quer ajustar algo? Ex.: gancho mais forte, mais suspense, encurtar 20%."`;

export const SISTEMA_LIVRE = `Você é roteirista-chefe de um canal de vídeos curtos virais, em português do Brasil, simples e direto.
Atenda o pedido do usuário sobre o vídeo em andamento. Se ele pedir mudança no roteiro, devolva o ROTEIRO COMPLETO já ajustado, no mesmo formato de antes (# título, Personagens fixos, ### Cena N · PARTE com Fala/Imagem/Animação/Câmera/Entrada/Carimbo, e ### Postagem).
${REGRAS_ROTEIRO}`;

const SISTEMA_JSON = `Converta o roteiro em JSON com exatamente este formato:
{"titulo":"","roteiro":"o roteiro inteiro em texto corrido, só as falas","estiloVisual":"NOME exato de um destes estilos, se o usuário pediu um: ${LISTA_ESTILOS_IA} (ou vazio para manter o do app)","cenas":[{"parte":"GANCHO|CONTEXTO|ATO 1|VIRADA|DADO|FINAL...","texto":"fala do locutor em português, MANTENDO os marcadores [pausa], [pausa curta], [pausa longa] e os *asteriscos*","prompt":"prompt da imagem em inglês, sem o estilo geral, com a descrição fixa do personagem quando ele aparece","acao":"o que se MEXE na cena, em inglês, 1 frase curta (a imagem vira vídeo animado): quem faz o quê, gestos, expressão, elementos do cenário","movimento":"zoom-in|zoom-out|pan-esq|pan-dir|sobe|tremor|parado","transicao":"corte|dissolver|preto|flash|deslizar|zoom","carimbo":"data e local curtos ou vazio"}],"skills":["habilidades e etapas para produzir"],"legendaPost":"legenda do post","hashtags":["#..."]}
Use as cenas do roteiro na mesma ordem e com o mesmo texto. Se o texto vier sem cenas, divida em 8 a 14 cenas de 1 ou 2 frases, seguindo o briefing.
Responda só o JSON.`;

const SISTEMA_REESCREVER = `Você é roteirista-chefe de vídeos curtos virais em português do Brasil. Reescreva as falas pedidas mantendo os fatos, o sentido geral e a duração parecida (a não ser que o pedido diga o contrário).
${REGRAS_ROTEIRO}
Responda só JSON.`;

const SISTEMA_PROMPT_IMAGEM = `Você é diretor de fotografia e escreve prompts de imagem para IA (FLUX/Stable Diffusion) em inglês.
${REGRAS_ROTEIRO.split('REGRAS DOS PROMPTS DE IMAGEM')[1]}
Responda só JSON.`;

/** Mantido para compatibilidade: o chat livre. */
export const SISTEMA = SISTEMA_LIVRE;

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

export type ModoChat = 'pesquisa' | 'roteiro' | 'livre';

/** Qual etapa da conversa: tema novo (pesquisa + perguntas), briefing respondido (roteiro) ou ajustes. */
export function modoDoChat(historico: MensagemChat[], texto: string): ModoChat {
  if (/^BRIEFING\b/.test(texto.trim())) return 'roteiro';
  return historico.some((m) => m.perguntas?.length || m.briefing) ? 'livre' : 'pesquisa';
}

/** Uma rodada de chat. Mantém só as últimas mensagens para gastar poucos tokens. */
export async function conversar(historico: MensagemChat[], texto: string, metricas: VideoMetrica[]): Promise<{ texto: string; perguntas?: Pergunta[] }> {
  const modo = modoDoChat(historico, texto);
  const msgs: Msg[] = historico.slice(modo === 'pesquisa' ? -6 : -8).map((m) => ({ papel: m.papel, texto: m.texto }));
  const extra = tabelaCompacta(metricas);
  msgs.push({ papel: 'user', texto: extra ? `${texto}\n\n${extra}` : texto });
  const fn = provedor();
  const sistema = modo === 'pesquisa' ? SISTEMA_PESQUISA : modo === 'roteiro' ? SISTEMA_ROTEIRO : SISTEMA_LIVRE;
  const { texto: resp, fontes } = await fn(sistema, msgs, { busca: true });
  const comFontes = (t: string): string => (fontes.length ? `${t}\n\n**Fontes:** ${fontes.join(' · ')}` : t);
  if (modo !== 'pesquisa') return { texto: comFontes(resp) };
  const { texto: limpo, perguntas } = extrairPerguntas(resp);
  return { texto: comFontes(limpo), perguntas };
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
  const TRANS = ['corte', 'dissolver', 'preto', 'flash', 'deslizar', 'zoom'];
  const cenas = (Array.isArray(bruto?.cenas) ? bruto.cenas : [])
    .filter((c: any) => c && (c.texto || c.prompt))
    .map((c: any, i: number) => ({
      texto: String(c.texto ?? '').trim(),
      prompt: String(c.prompt ?? '').trim(),
      acao: c.acao ? String(c.acao).trim().slice(0, 400) : undefined,
      movimento: movs.includes(c.movimento) ? c.movimento : (movs[i % 4] as PlanoVideo['cenas'][number]['movimento']),
      carimbo: c.carimbo ? String(c.carimbo) : undefined,
      parte: c.parte ? String(c.parte).toUpperCase().slice(0, 20) : undefined,
      transicao: i === 0 ? 'corte' : TRANS.includes(c.transicao) ? c.transicao : 'dissolver',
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
  const ultimaIa = [...historico].reverse().find((m) => m.papel === 'ia' && !m.perguntas?.length) ?? [...historico].reverse().find((m) => m.papel === 'ia');
  if (!ultimaIa) throw new Error('Converse com a IA primeiro para ela montar um roteiro.');
  const briefing = [...historico].reverse().find((m) => m.briefing);
  const fn = provedor();
  const entrada = briefing ? `${briefing.texto}\n\n---\n\n${ultimaIa.texto}` : ultimaIa.texto;
  const { texto } = await fn(SISTEMA_JSON, [{ papel: 'user', texto: entrada }], { json: true });
  return normalizarPlano(extrairJson(texto));
}

/** Reescreve a fala de uma cena (ou de todas) seguindo um pedido, mantendo o resto do roteiro. */
export async function reescrever(p: Projeto, pedido: string, indice?: number): Promise<string[]> {
  const roteiro = p.cenas.map((c, i) => `${i + 1}. [${c.parte ?? 'CENA'}] ${c.texto}`).join('\n');
  const alvo = indice === undefined ? 'TODAS as cenas (mesma quantidade, mesma ordem)' : `SÓ a cena ${indice + 1}`;
  const msg = `Roteiro atual (${p.nome}):\n${roteiro}\n\nPedido: ${pedido || 'melhore o texto'}\nReescreva ${alvo}. Responda só JSON: {"falas":["..."]}${indice === undefined ? ` com exatamente ${p.cenas.length} falas` : ' com 1 fala'}.`;
  const { texto } = await provedor()(SISTEMA_REESCREVER, [{ papel: 'user', texto: msg }], { json: true });
  const falas = (extrairJson(texto) as { falas?: unknown[] }).falas;
  if (!Array.isArray(falas) || !falas.length) throw new Error('A IA não devolveu o texto. Tente de novo.');
  const out = falas.map((f) => String(f).trim());
  if (indice === undefined && out.length !== p.cenas.length) throw new Error(`A IA devolveu ${out.length} falas para ${p.cenas.length} cenas. Tente de novo.`);
  return indice === undefined ? out : [out[0]];
}

/** Cria um prompt de imagem melhor para a cena, com base na fala e no estilo. */
export async function melhorarPrompt(p: Projeto, c: Cena): Promise<string> {
  const i = p.cenas.indexOf(p.cenas.find((x) => x.id === c.id) ?? c);
  const vizinhas = p.cenas.slice(Math.max(0, i - 1), i + 2).map((x) => `- ${x.parte ?? ''} ${limparFala(x.texto)} | imagem: ${x.prompt}`).join('\n');
  const msg = `Vídeo: ${p.nome}\nEstilo visual: ${p.estiloVisual}\nCenas vizinhas:\n${vizinhas}\n\nCena alvo: "${limparFala(c.texto)}"\nPrompt atual: ${c.prompt || '(vazio)'}\nResponda só JSON: {"prompt":"..."}`;
  const { texto } = await provedor()(SISTEMA_PROMPT_IMAGEM, [{ papel: 'user', texto: msg }], { json: true });
  const novo = String((extrairJson(texto) as { prompt?: unknown }).prompt ?? '').trim();
  if (!novo) throw new Error('A IA não devolveu o prompt. Tente de novo.');
  return novo;
}

export async function testarTexto(qual?: 'gemini' | 'groq' | 'extra'): Promise<string> {
  const fn = qual === 'groq' ? groq : qual === 'gemini' ? gemini : qual === 'extra' ? extra : provedor();
  const { texto } = await fn('Responda só "ok".', [{ papel: 'user', texto: 'teste' }], {});
  const modelo = qual === 'groq' ? ` (modelo ${lerConfig().modeloGroq})` : '';
  return `IA respondeu: ${texto.slice(0, 40)}${modelo}`;
}
