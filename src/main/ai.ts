// Chat com IA (Claude pago com busca na web, Gemini grátis com busca no Google, Groq ou IA extra) e métricas do YouTube.
import { readFileSync } from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import type { Card, Cena, MensagemChat, Pergunta, PlanoVideo, Projeto, TipoVideo, VideoMetrica, Visual } from '../shared/types';
import { extrairPerguntas } from '../shared/briefing';
import { limparFala } from '../shared/estilo';
import { LISTA_ESTILOS_IA } from '../shared/estilos-animacao';
import { exigirChave, lerConfig, salvarConfig } from './store';
import { erroDeModelo, escolherModeloGroq } from '../shared/groq';
import { MODELO_CLAUDE_PADRAO, erroClaude, fontesDaResposta, textoDaResposta, type BlocoClaude } from '../shared/claude';

/** O jeito de falar de todos os vídeos: amigo contando a novidade, não narrador de documentário. */
const TOM = `JEITO DE FALAR (o mais importante):
- Fale como um amigo contando uma novidade quente para outro, olho no olho: "Cara, você viu o que tá rolando com...?", "Olha isso", "E aí vem a parte que ninguém tá falando".
- Português do Brasil falado, simples, com gírias leves (cara, mano, tipo, real, olha só, sério), frases curtas e ritmo rápido. Nada de narrador de documentário, nada de "Era uma vez", "Neste vídeo", "Você sabia" ou tom solene.
- Fale com a pessoa (você). Crie curiosidade e segure até o fim: "mas calma que piora", "e o detalhe mais doido vem agora".
- Pode ter opinião e emoção ("isso é muito doido", "eu não esperava"), mas sem ofender ninguém.`;

/** O que muda em cada tipo de vídeo. */
export const GUIA_TIPO: Record<TipoVideo, string> = {
  auto: 'TIPO: escolha o que combina com o tema (rumor/notícia, fofoca, curiosidade ou história) e siga as regras dele.',
  cortes: `TIPO: CORTES DE FUTEBOL (rumor, notícia ou curiosidade de jogador, com lances dele).
- Diga com todas as letras o que é RUMOR e quem deu (jornal, jornalista, site) e o que já é OFICIAL. Nunca trate transferência como fechada se não for oficial ("segundo o fulano", "tão falando que", "ainda não tem nada assinado").
- Números da temporada (jogos, gols, assistências, valor) só se vierem da pesquisa; se não tiver certeza, deixe de fora.
- Visual das cenas: a maioria "lance" (trecho de jogo do jogador, descreva em português o lance ideal: gol, drible, comemoração, close do jogador); 1 "foto" no gancho (close do jogador); 1 "card" manchete com a fonte do rumor; 1 "card" numeros com os números reais. Cenas de 2 a 4 s, corte seco, "flash" na virada.`,
  fofoca: `TIPO: FOFOCA / NOTÍCIA DE FAMOSO.
- Separe o que é boato do que foi confirmado, sempre dizendo quem falou. Nada de inventar, nada de vida íntima sem fonte, nada de ofensa.
- Visual: cenas "ia" ilustrativas (objetos, lugares, celular com notificação, silhuetas; NUNCA o rosto de uma pessoa real), 1 "card" manchete com a fonte, 1 "card" frase com a fala mais forte. Ou "foto" quando o usuário importar fotos.`,
  curiosidade: `TIPO: CURIOSIDADE (fato surpreendente, ciência, mundo, dinheiro, tecnologia...).
- O fato mais chocante vai no gancho; explique simples, com comparação do dia a dia.
- Visual: cenas "ia" e 1 "card" numeros para o dado mais forte.`,
  historia: `TIPO: HISTÓRIA REAL, contada como fofoca entre amigos (não como documentário).
- Pode usar data e local no carimbo das cenas.
- Visual: cenas "ia".`,
};

/** Regras de roteiro usadas em todas as etapas. */
const REGRAS_ROTEIRO = `${TOM}

REGRAS DE ROTEIRO (vídeo curto vertical, narrado):
- GANCHO nos 3 primeiros segundos: a novidade mais quente ou a contradição, já falando com a pessoa.
- Estrutura: GANCHO → CONTEXTO rápido (quem, o quê) → O QUE ROLOU (2 a 4 cenas, cada uma com uma informação nova) → VIRADA ("a parte que ninguém tá falando") → STATUS/DADO (o que é fato, o que é rumor, número forte) → FINAL com pergunta que puxa comentário ("e você, acha que ele vai?").
- Escreva para o ouvido: frases curtas (até 12 palavras), uma ideia por frase, sem enrolação. Números em dígitos (2026, 16 mi, 3 vezes).
- Loops abertos para segurar a atenção.
- Pausas DENTRO da fala viram silêncio real na narração: [pausa curta] para ritmo, [pausa] depois de uma revelação, [pausa longa] no máximo 1 vez.
- Marque 1 ou 2 palavras-chave por cena com *asteriscos* (nomes, números, palavras de impacto): elas ganham cor na legenda.
- Cada cena = 1 imagem ou trecho = 1 ou 2 frases (2 a 5 segundos). Troque a cada ideia nova.
- Fatos reais: não invente datas, nomes, números ou fontes. Se não tiver certeza, deixe vago ou de fora. Rumor é sempre chamado de rumor.

VISUAL DE CADA CENA (escolha um):
- "ia": imagem gerada por IA. O prompt é em inglês: assunto + ação + lugar + enquadramento (close-up, wide shot, low angle) + luz + clima, composição vertical, sem texto, sem rosto de pessoa real famosa, até 45 palavras, sem repetir o estilo geral.
- "lance": trecho de vídeo do jogador/pessoa (vem dos vídeos que o usuário baixou). O prompt descreve EM PORTUGUÊS o lance ideal (ex.: "gol de cabeça comemorando", "drible e chute de fora").
- "foto": close do jogador/pessoa (quadro tirado de um lance ou foto importada). Prompt em português.
- "card": arte com texto. Tipos: "manchete" (título curto da notícia + fonte + selo RUMOR/OFICIAL), "numeros" (nome + 2 a 4 linhas como "20 JOGOS", "12 GOLS"), "frase" (uma frase forte de até 8 palavras).`;

export const SISTEMA_PESQUISA = `Você é o roteirista-chefe de um canal de vídeos curtos virais (TikTok, Reels, Shorts) de rumores, fofocas, curiosidades e histórias. Fala português do Brasil, simples e direto.
O usuário trouxe um TEMA. Ainda NÃO escreva o roteiro. Pesquise na web as informações mais recentes e responda em Markdown com:
1. **O que tá rolando**: o resumo do assunto com as datas, o que é fato, o que é rumor e quem falou (jornal, jornalista, perfil). Se houver métricas reais do YouTube nos dados, mostre numa tabela curta o que está dando views e o padrão que funciona.
2. **3 ideias de vídeo**: para cada uma, título, o gancho exato dos 3 primeiros segundos (já no tom de amigo contando a fofoca) e por que prende.
3. Uma frase dizendo que antes de escrever você precisa de algumas respostas.
Por fim, crie de 2 a 4 perguntas ESPECÍFICAS deste tema que mudam o roteiro (a primeira sempre "Qual das 3 ideias?" com os títulos como opções; outras como ângulo, foco, lado da história, tipo de final). NÃO pergunte sobre voz, entonação, imagens, legenda, transição ou duração (o app já pergunta).
Coloque essas perguntas no FIM da resposta, num bloco assim (JSON válido, de 2 a 5 opções curtas cada):
\`\`\`perguntas
[{"pergunta":"Qual das 3 ideias?","opcoes":["...","...","..."]},{"pergunta":"...","opcoes":["...","..."]}]
\`\`\`
Nunca invente números, datas ou fontes: se não achou, diga que não achou.`;

export const SISTEMA_ROTEIRO = `Você é o roteirista-chefe de um canal de vídeos curtos virais e escreve roteiros de nível profissional em português do Brasil.
O usuário respondeu o BRIEFING. Siga as respostas à risca (ideia, ângulo, entonação, imagens, ritmo, duração).
${REGRAS_ROTEIRO}

Responda em Markdown, exatamente neste formato:
# <título do vídeo>
**Personagens fixos:** <descrições em inglês para repetir nos prompts "ia", ou "nenhum">
**Duração estimada:** <segundos> s · <número> palavras
**Thumbnail:** <texto da thumbnail, 2 a 5 palavras em maiúsculas, chamativo> · **Selo:** <RUMOR | OFICIAL | URGENTE | EXCLUSIVO | —>

### Cena 1 · GANCHO
**Fala:** <texto narrado, com [pausa] e *palavras-chave*>
**Visual:** <ia | lance | foto | card>
**Imagem:** <prompt (inglês para ia; português para lance/foto; — para card)>
**Card:** <só se Visual = card: manchete | numeros | frase · título · linha 1 / linha 2 · fonte · selo>
**Animação:** <só para ia: o que se MEXE na cena, em inglês, 1 frase>
**Câmera:** <zoom-in | zoom-out | pan-esq | pan-dir | sobe | tremor | parado> · **Entrada:** <corte | dissolver | preto | flash | deslizar | zoom> · **Carimbo:** <DATA · LOCAL curtos, ou —>

(repita para todas as cenas; a parte de cada cena vai no título: GANCHO, CONTEXTO, O QUE ROLOU, VIRADA, STATUS, FINAL...)

### Postagem
**Legenda do post:** <gancho com emoji + 3 fatos curtos + pergunta>
**Hashtags:** <8 a 12>
**Melhor horário:** <12h–13h ou 19h–21h de Brasília, com o motivo>
**Comentário fixado:** <puxa o próximo vídeo>

Ao final, uma linha: "Quer ajustar algo? Ex.: gancho mais forte, mais fofoca, encurtar 20%."`;

export const SISTEMA_LIVRE = `Você é o roteirista-chefe de um canal de vídeos curtos virais (rumores, fofocas, curiosidades, histórias), em português do Brasil, simples e direto.
Atenda o pedido do usuário. Se for uma pergunta, responda (pesquise na web quando precisar de coisa recente). Se ele pedir mudança no roteiro, devolva o ROTEIRO COMPLETO já ajustado, no mesmo formato de antes (# título, Personagens fixos, Thumbnail, ### Cena N · PARTE com Fala/Visual/Imagem/Card/Animação/Câmera/Entrada/Carimbo, e ### Postagem).
${REGRAS_ROTEIRO}`;

const SISTEMA_JSON = `Converta o roteiro em JSON com exatamente este formato:
{"titulo":"","personagem":"nome do jogador ou pessoa principal, ou vazio","thumbnail":"texto da thumbnail em maiúsculas","selo":"RUMOR|OFICIAL|URGENTE|EXCLUSIVO ou vazio","roteiro":"o roteiro inteiro em texto corrido, só as falas","estiloVisual":"NOME exato de um destes estilos, se o usuário pediu um: ${LISTA_ESTILOS_IA} (ou vazio para manter o do app)","cenas":[{"parte":"GANCHO|CONTEXTO|O QUE ROLOU|VIRADA|STATUS|FINAL...","texto":"fala do locutor em português, MANTENDO os marcadores [pausa], [pausa curta], [pausa longa] e os *asteriscos*","visual":"ia|lance|foto|card","prompt":"para ia: prompt da imagem em inglês, sem o estilo geral; para lance/foto: o lance ideal em português; para card: vazio","card":{"tipo":"manchete|numeros|frase","titulo":"","linhas":["..."],"fonte":"","selo":"","cor":"#rrggbb da cor do time ou do tema"},"acao":"só para ia: o que se MEXE na cena, em inglês, 1 frase curta","movimento":"zoom-in|zoom-out|pan-esq|pan-dir|sobe|tremor|parado","transicao":"corte|dissolver|preto|flash|deslizar|zoom","carimbo":"data e local curtos ou vazio"}],"skills":["habilidades e etapas para produzir"],"legendaPost":"legenda do post","hashtags":["#..."]}
"card" só nas cenas com visual "card" (nas outras, deixe de fora). Use as cenas do roteiro na mesma ordem e com o mesmo texto. Se o texto vier sem cenas, divida em 8 a 14 cenas de 1 ou 2 frases, seguindo o briefing.
Responda só o JSON.`;

const SISTEMA_REESCREVER = `Você é roteirista-chefe de vídeos curtos virais em português do Brasil. Reescreva as falas pedidas mantendo os fatos, o sentido geral e a duração parecida (a não ser que o pedido diga o contrário).
${REGRAS_ROTEIRO}
Responda só JSON.`;

const SISTEMA_PROMPT_IMAGEM = `Você é diretor de fotografia e escreve prompts de imagem para IA (FLUX/Stable Diffusion) em inglês.
Regras: assunto + ação + lugar + época, enquadramento (extreme close-up, wide establishing shot, low angle, over the shoulder, aerial), luz (rim light, golden hour, harsh flash, neon) e clima. Composição vertical, assunto no centro, espaço livre em cima e embaixo para a legenda. Evite texto, letras, placas, relógios, mãos em close, multidões detalhadas e rostos de pessoas reais famosas. Personagem fixo: repita a mesma descrição curta. Não repita o estilo geral. Máximo de 45 palavras.
Responda só JSON.`;

/** Mantido para compatibilidade: o chat livre. */
export const SISTEMA = SISTEMA_LIVRE;

type Msg = { papel: 'user' | 'ia'; texto: string };
type Resposta = { texto: string; fontes: string[] };
type Opcoes = { busca?: boolean; json?: boolean };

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
    if (r.status === 429) msg = 'Limite grátis atingido por agora. ' + msg;
    throw Object.assign(new Error(`Erro ${r.status}: ${msg}`), { status: r.status, detalhe: msg });
  }
  return JSON.parse(txt);
}

// ---------- Claude (pago, com busca na web) ----------
let clienteClaude: { chave: string; c: Anthropic } | null = null;
function anthropic(): Anthropic {
  const key = exigirChave('claude', 'Claude (Anthropic)');
  if (clienteClaude?.chave !== key) clienteClaude = { chave: key, c: new Anthropic({ apiKey: key, maxRetries: 2, timeout: 10 * 60_000 }) };
  return clienteClaude.c;
}

type ConteudoClaude = string | Array<{ type: 'text'; text: string } | { type: 'image'; source: { type: 'base64'; media_type: 'image/jpeg' | 'image/png'; data: string } }>;

/** Uma chamada à Messages API. Retoma sozinho quando a busca na web pausa o turno (pause_turn). */
async function chamarClaude(sistema: string, mensagens: Array<{ role: 'user' | 'assistant'; content: ConteudoClaude | unknown[] }>, opcoes: Opcoes & { esforco?: 'low' | 'medium' | 'high' }): Promise<Resposta> {
  const cfg = lerConfig();
  const modelo = (cfg.modeloClaude || MODELO_CLAUDE_PADRAO).trim();
  const client = anthropic();
  const msgs = [...mensagens];
  const todos: BlocoClaude[] = [];
  // Fallback do servidor: se o modelo recusar por engano, outro modelo responde (não existe no Haiku).
  const comFallback = !/haiku/.test(modelo);
  for (let volta = 0; volta < 5; volta++) {
    let r: any;
    try {
      r = await client.beta.messages.create({
        model: modelo,
        max_tokens: 16000,
        system: [{ type: 'text', text: sistema, cache_control: { type: 'ephemeral' } }],
        messages: msgs as never,
        output_config: { effort: opcoes.esforco ?? (opcoes.json ? 'low' : 'medium') },
        ...(opcoes.busca ? { tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 5, user_location: { type: 'approximate', country: 'BR', timezone: 'America/Sao_Paulo' } }] } : {}),
        ...(comFallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {}),
      } as never);
    } catch (e) {
      if (e instanceof Anthropic.APIError) {
        const msg = String((e.error as { error?: { message?: string } } | undefined)?.error?.message ?? e.message);
        // chave recusada, sem crédito, limite ou fora do ar: deixa as outras IAs responderem
        // modelo errado (404) ou parâmetro recusado (400) também: melhor responder com a reserva do que travar o chat
        const trocar = [400, 401, 403, 404, 429].includes(e.status ?? 0) || /credit balance|billing/i.test(msg) || (e.status ?? 0) >= 500;
        throw Object.assign(new Error(erroClaude(e.status, msg)), { status: e.status, trocar });
      }
      throw Object.assign(new Error(`Claude não respondeu: ${e instanceof Error ? e.message : e}`), { status: 503, trocar: true });
    }
    todos.push(...(r.content as BlocoClaude[]));
    if (r.stop_reason === 'pause_turn' && volta === 4) throw Object.assign(new Error('Claude demorou demais pesquisando. Tente de novo ou peça algo mais direto.'), { status: 503, trocar: true });
    if (r.stop_reason === 'pause_turn') {
      msgs.push({ role: 'assistant', content: r.content });
      continue;
    }
    if (r.stop_reason === 'refusal') throw Object.assign(new Error('Claude recusou esse pedido. Tente escrever de outro jeito.'), { status: 400 });
    break;
  }
  const texto = textoDaResposta(todos);
  if (!texto) throw Object.assign(new Error('Claude não respondeu (resposta vazia). Tente de novo.'), { status: 503, trocar: true });
  return { texto, fontes: fontesDaResposta(todos) };
}

async function claude(sistema: string, msgs: Msg[], opcoes: Opcoes): Promise<Resposta> {
  // a API pede que a conversa comece pelo usuário
  const lista = msgs.slice(Math.max(0, msgs.findIndex((m) => m.papel === 'user')));
  return chamarClaude(
    sistema,
    lista.map((m) => ({ role: m.papel === 'ia' ? 'assistant' : 'user', content: m.texto })),
    opcoes,
  );
}

// ---------- Gemini (grátis, com busca no Google) ----------
const GEMINI_RESERVA = 'gemini-flash-lite-latest';

async function gemini(sistema: string, msgs: Msg[], opcoes: Opcoes): Promise<Resposta> {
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
  if (!texto) throw Object.assign(new Error('O Gemini não respondeu (resposta vazia ou bloqueada). Tente reformular.'), { status: 503 });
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

async function groq(sistema: string, msgs: Msg[], opcoes: Opcoes): Promise<Resposta> {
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
async function extra(sistema: string, msgs: Msg[], opcoes: Opcoes): Promise<Resposta> {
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

type FnIa = (s: string, m: Msg[], o: Opcoes) => Promise<Resposta>;

/** Erros em que vale tentar a próxima IA: limite (429), fora do ar (5xx) ou Claude sem crédito/chave recusada. */
export function deveTrocarProvedor(e: unknown): boolean {
  const err = e as { status?: number; trocar?: boolean } | undefined;
  if (err?.trocar) return true;
  const st = err?.status;
  return st === 429 || (typeof st === 'number' && st >= 500);
}

const NOMES_IA: Record<string, string> = { claude: 'Claude', gemini: 'Gemini', groq: 'Groq', extra: 'IA extra' };

/** Ordem das IAs: a escolhida na aba Chaves primeiro, depois Claude, Gemini, Groq e IA extra (só as que têm chave). */
export function ordemProvedores(escolhida: string, chaves: Record<string, boolean>): string[] {
  const todas = ['claude', 'gemini', 'groq', 'extra'];
  return [escolhida, ...todas].filter((x, i, a) => todas.includes(x) && a.indexOf(x) === i && chaves[x]);
}

function provedor(): FnIa {
  const cfg = lerConfig();
  const fns: Record<string, FnIa> = { claude, gemini, groq, extra };
  const ordem = ordemProvedores(cfg.provedorTexto, cfg.chaves);
  if (!ordem.length) throw new Error('Cole a chave do Claude (pago) ou uma chave grátis do Gemini ou do Groq na aba "Chaves" para usar o chat.');
  // Se a IA principal estiver no limite, sem crédito ou fora do ar, responde com a próxima e avisa no topo.
  return async (s, m, o) => {
    let erro: unknown;
    for (let i = 0; i < ordem.length; i++) {
      try {
        const r = await fns[ordem[i]](s, m, o);
        if (i === 0 || o.json) return r;
        const motivo = (erro as Error)?.message?.replace(/^Erro \d+: /, '').slice(0, 140) ?? 'não respondeu';
        const aviso = `> ℹ️ ${NOMES_IA[ordem[0]]} não respondeu agora (${motivo}), então esta resposta veio de **${NOMES_IA[ordem[i]]}**${ordem[i] === 'groq' || ordem[i] === 'extra' ? ' (sem pesquisa na web)' : ''}.\n\n`;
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

/** Mensagens do assunto atual (do último "Novo assunto" em diante). */
export function assuntoAtual(historico: MensagemChat[]): MensagemChat[] {
  let ini = 0;
  historico.forEach((m, i) => {
    if (m.novoAssunto) ini = i;
  });
  return historico.slice(ini);
}

/** Qual etapa da conversa: tema novo (pesquisa + perguntas), briefing respondido (roteiro) ou ajustes/perguntas soltas. */
export function modoDoChat(historico: MensagemChat[], texto: string, novoAssunto = false): ModoChat {
  if (/^BRIEFING\b/.test(texto.trim())) return 'roteiro';
  if (novoAssunto) return 'pesquisa';
  return assuntoAtual(historico).some((m) => m.perguntas?.length || m.briefing) ? 'livre' : 'pesquisa';
}

const hoje = (): string => new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo' });

/** Uma rodada de chat. Mantém só as últimas mensagens do assunto atual para gastar poucos tokens. */
export async function conversar(
  historico: MensagemChat[],
  texto: string,
  metricas: VideoMetrica[],
  tipo: TipoVideo = 'auto',
  novoAssunto = false,
): Promise<{ texto: string; perguntas?: Pergunta[] }> {
  const modo = modoDoChat(historico, texto, novoAssunto);
  const contexto = novoAssunto ? [] : assuntoAtual(historico);
  const msgs: Msg[] = contexto.slice(modo === 'pesquisa' ? -6 : -10).map((m) => ({ papel: m.papel, texto: m.texto }));
  const tabela = tabelaCompacta(metricas);
  // a data vai na mensagem (e não no sistema) para não quebrar o cache do Claude
  msgs.push({ papel: 'user', texto: `${texto}${tabela ? `\n\n${tabela}` : ''}\n\n(Hoje é ${hoje()}.)` });
  const fn = provedor();
  const base = modo === 'pesquisa' ? SISTEMA_PESQUISA : modo === 'roteiro' ? SISTEMA_ROTEIRO : SISTEMA_LIVRE;
  const sistema = `${base}\n\n${GUIA_TIPO[tipo] ?? GUIA_TIPO.auto}`;
  const { texto: resp, fontes } = await fn(sistema, msgs, { busca: modo !== 'roteiro' || tipo === 'cortes' || tipo === 'fofoca' });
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

const VISUAIS: Visual[] = ['ia', 'lance', 'foto', 'card'];

/** Limpa o card que a IA mandou (tipo válido, linhas curtas, cor #rrggbb). */
export function normalizarCard(c: any, textoCena = ''): Card {
  const tipo = ['manchete', 'numeros', 'frase'].includes(c?.tipo) ? c.tipo : 'frase';
  const linhas = (Array.isArray(c?.linhas) ? c.linhas : typeof c?.linhas === 'string' ? String(c.linhas).split(/\s*\/\s*|\n/) : [])
    .map((x: unknown) => String(x).trim())
    .filter(Boolean)
    .slice(0, 5)
    .map((x: string) => x.slice(0, 60));
  const titulo = String(c?.titulo ?? '').trim() || limparFala(textoCena).split(/[.!?]/)[0].slice(0, 80);
  const cor = /^#[0-9a-f]{6}$/i.test(String(c?.cor ?? '')) ? String(c.cor) : undefined;
  return {
    tipo,
    titulo: titulo.slice(0, 120),
    linhas,
    ...(c?.fonte ? { fonte: String(c.fonte).slice(0, 60) } : {}),
    ...(c?.selo && c.selo !== '—' ? { selo: String(c.selo).toUpperCase().slice(0, 14) } : {}),
    ...(cor ? { cor } : {}),
  };
}

export function normalizarPlano(bruto: any): PlanoVideo {
  const movs = ['zoom-in', 'zoom-out', 'pan-esq', 'pan-dir', 'sobe', 'tremor', 'parado'];
  const TRANS = ['corte', 'dissolver', 'preto', 'flash', 'deslizar', 'zoom'];
  const cenas = (Array.isArray(bruto?.cenas) ? bruto.cenas : [])
    .filter((c: any) => c && (c.texto || c.prompt || c.card))
    .map((c: any, i: number) => {
      const visual: Visual = VISUAIS.includes(c.visual) ? c.visual : c.card ? 'card' : 'ia';
      return {
        texto: String(c.texto ?? '').trim(),
        prompt: String(c.prompt ?? '').trim(),
        acao: c.acao && visual === 'ia' ? String(c.acao).trim().slice(0, 400) : undefined,
        movimento: movs.includes(c.movimento) ? c.movimento : (movs[i % 4] as PlanoVideo['cenas'][number]['movimento']),
        carimbo: c.carimbo && c.carimbo !== '—' ? String(c.carimbo) : undefined,
        parte: c.parte ? String(c.parte).toUpperCase().slice(0, 20) : undefined,
        transicao: i === 0 ? 'corte' : TRANS.includes(c.transicao) ? c.transicao : 'dissolver',
        visual,
        ...(visual === 'card' ? { card: normalizarCard(c.card, c.texto) } : {}),
      };
    });
  if (!cenas.length) throw new Error('A IA não separou o roteiro em cenas. Peça o roteiro no chat primeiro.');
  return {
    titulo: String(bruto.titulo ?? 'Vídeo'),
    roteiro: String(bruto.roteiro ?? cenas.map((c: { texto: string }) => c.texto).join(' ')),
    estiloVisual: String(bruto.estiloVisual ?? ''),
    cenas,
    skills: Array.isArray(bruto.skills) ? bruto.skills.map(String) : [],
    legendaPost: String(bruto.legendaPost ?? ''),
    hashtags: Array.isArray(bruto.hashtags) ? bruto.hashtags.map((h: unknown) => String(h)) : [],
    ...(bruto.thumbnail ? { thumbnail: String(bruto.thumbnail).slice(0, 60) } : {}),
    ...(bruto.selo && bruto.selo !== '—' ? { selo: String(bruto.selo).toUpperCase().slice(0, 14) } : {}),
    ...(bruto.personagem ? { personagem: String(bruto.personagem).slice(0, 60) } : {}),
  };
}

/** Transforma a conversa em cenas prontas para a edição. */
export async function gerarPlano(historico: MensagemChat[], tipo: TipoVideo = 'auto'): Promise<PlanoVideo> {
  const assunto = assuntoAtual(historico);
  const ultimaIa = [...assunto].reverse().find((m) => m.papel === 'ia' && !m.perguntas?.length) ?? [...assunto].reverse().find((m) => m.papel === 'ia');
  if (!ultimaIa) throw new Error('Converse com a IA primeiro para ela montar um roteiro.');
  const briefing = [...assunto].reverse().find((m) => m.briefing);
  const fn = provedor();
  const entrada = briefing ? `${briefing.texto}\n\n---\n\n${ultimaIa.texto}` : ultimaIa.texto;
  const { texto } = await fn(`${SISTEMA_JSON}\n\n${GUIA_TIPO[tipo] ?? GUIA_TIPO.auto}`, [{ papel: 'user', texto: entrada }], { json: true });
  return normalizarPlano(extrairJson(texto));
}

/** Reescreve a fala de uma cena (ou de todas) seguindo um pedido, mantendo o resto do roteiro. */
export async function reescrever(p: Projeto, pedido: string, indice?: number): Promise<string[]> {
  const roteiro = p.cenas.map((c, i) => `${i + 1}. [${c.parte ?? 'CENA'}] ${c.texto}`).join('\n');
  const alvo = indice === undefined ? 'TODAS as cenas (mesma quantidade, mesma ordem)' : `SÓ a cena ${indice + 1}`;
  const msg = `Roteiro atual (${p.nome}):\n${roteiro}\n\nPedido: ${pedido || 'melhore o texto'}\nReescreva ${alvo}. Responda só JSON: {"falas":["..."]}${indice === undefined ? ` com exatamente ${p.cenas.length} falas` : ' com 1 fala'}.`;
  const { texto } = await provedor()(`${SISTEMA_REESCREVER}\n\n${GUIA_TIPO[p.tipo ?? 'auto'] ?? GUIA_TIPO.auto}`, [{ papel: 'user', texto: msg }], { json: true });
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

/**
 * Claude olha os quadros dos lances e escolhe o melhor trecho para cada cena.
 * Devolve null quando não há chave do Claude ou ele não responde (o app usa a escolha automática).
 */
export async function escolherLancesComIa(
  personagem: string,
  cenas: Array<{ i: number; texto: string; pedido: string; visual: Visual }>,
  quadros: Array<{ n: number; arquivo: string }>,
): Promise<Record<number, number> | null> {
  if (!lerConfig().chaves.claude || !cenas.length || !quadros.length) return null;
  const conteudo: Exclude<ConteudoClaude, string> = [];
  for (const q of quadros) {
    conteudo.push({ type: 'text', text: `Quadro ${q.n}:` });
    conteudo.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: readFileSync(q.arquivo).toString('base64') } });
  }
  const lista = cenas
    .map((c) => `Cena ${c.i} (${c.visual === 'foto' ? 'FOTO: precisa de um close do jogador' : 'LANCE'}): fala "${limparFala(c.texto)}" · lance ideal: ${c.pedido || 'qualquer lance bom do jogador'}`)
    .join('\n');
  conteudo.push({
    type: 'text',
    text: `Esses quadros são de vídeos de melhores momentos${personagem ? ` de ${personagem}` : ''}. Cada quadro é o meio de um trecho de 2 a 6 s.
Escolha um quadro diferente para cada cena abaixo. Prefira o jogador em ação, comemorando ou em close; evite placar, propaganda, tela preta, torcida sem jogador e replays repetidos.
${lista}
Responda só JSON: {"cenas":[{"cena":<número da cena>,"quadro":<número do quadro>}]}`,
  });
  try {
    const { texto } = await chamarClaude('Você é editor de vídeos de futebol e escolhe os melhores lances.', [{ role: 'user', content: conteudo }], { json: true, esforco: 'low' });
    const j = extrairJson(texto) as { cenas?: Array<{ cena?: unknown; quadro?: unknown }> };
    const out: Record<number, number> = {};
    for (const x of j.cenas ?? []) if (Number.isFinite(Number(x.cena)) && Number.isFinite(Number(x.quadro))) out[Number(x.cena)] = Number(x.quadro);
    return Object.keys(out).length ? out : null;
  } catch {
    return null;
  }
}

export async function testarTexto(qual?: 'claude' | 'gemini' | 'groq' | 'extra'): Promise<string> {
  const fn = qual === 'claude' ? claude : qual === 'groq' ? groq : qual === 'gemini' ? gemini : qual === 'extra' ? extra : provedor();
  const { texto } = await fn('Responda só "ok".', [{ papel: 'user', texto: 'teste' }], {});
  const cfg = lerConfig();
  const modelo = qual === 'groq' ? ` (modelo ${cfg.modeloGroq})` : qual === 'claude' ? ` (modelo ${cfg.modeloClaude})` : '';
  return `IA respondeu: ${texto.slice(0, 40)}${modelo}`;
}
