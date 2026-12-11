// Claude (API paga da Anthropic): modelos oferecidos no app e leitura das respostas.
// Funções puras, usadas no processo principal, na interface e nos testes.

export const MODELO_CLAUDE_PADRAO = 'claude-opus-5-5';

/** Modelos que aparecem na aba Chaves (preço em dólar por 1 milhão de tokens: entrada / saída). */
export const MODELOS_CLAUDE: Array<{ id: string; nome: string; preco: string }> = [
  { id: 'claude-opus-5-5', nome: 'Claude Opus 5.5 (melhor qualidade)', preco: 'US$ 4 / US$ 20' },
  { id: 'claude-sonnet-5-5', nome: 'Claude Sonnet 5.5 (rápido e bom)', preco: 'US$ 2 / US$ 10' },
  { id: 'claude-haiku-5-5', nome: 'Claude Haiku 5.5 (mais barato)', preco: 'US$ 0,10 / US$ 0,50' },
];

/** Blocos que interessam da resposta da Messages API. */
export interface BlocoClaude {
  type: string;
  text?: string;
  citations?: Array<{ url?: string; title?: string | null }> | null;
  content?: unknown;
}

/** Junta o texto da resposta (os blocos de texto, na ordem). */
export function textoDaResposta(blocos: BlocoClaude[]): string {
  return blocos
    .filter((b) => b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text)
    .join('')
    .trim();
}

/** Links das páginas que o Claude citou (ou, sem citação, as primeiras que a busca achou). Máximo 6, sem repetir. */
export function fontesDaResposta(blocos: BlocoClaude[]): string[] {
  const vistos = new Map<string, string>();
  const add = (url?: string, titulo?: string | null): void => {
    if (!url || !/^https?:\/\//.test(url) || vistos.has(url)) return;
    let nome = (titulo || '').replace(/[[\]]/g, '').trim();
    if (!nome) {
      try {
        nome = new URL(url).hostname;
      } catch {
        nome = 'fonte';
      }
    }
    vistos.set(url, nome);
  };
  for (const b of blocos) if (b.type === 'text') for (const c of b.citations ?? []) add(c.url, c.title);
  if (!vistos.size)
    for (const b of blocos) if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) for (const r of b.content as Array<{ url?: string; title?: string }>) add(r.url, r.title);
  return [...vistos.entries()].slice(0, 6).map(([url, t]) => `[${t}](${url})`);
}

/** Erro da API em português simples. */
export function erroClaude(status: number | undefined, msg: string): string {
  if (status === 401) return 'Claude: a chave foi recusada. Confira a chave da Anthropic na aba Chaves.';
  if (/credit balance|billing/i.test(msg)) return 'Claude: a conta da Anthropic está sem crédito. Coloque crédito em console.anthropic.com (Billing).';
  if (status === 429) return 'Claude: muitos pedidos seguidos (limite da sua conta). Espere 1 minuto e tente de novo.';
  if (status === 529 || status === 503) return 'Claude está sobrecarregado agora. Tente de novo em alguns segundos.';
  if (status === 404 && /model/i.test(msg)) return 'Claude: esse modelo não existe na sua conta. Escolha outro na aba Chaves.';
  return `Claude: ${msg.slice(0, 300) || `erro ${status ?? ''}`}`;
}
