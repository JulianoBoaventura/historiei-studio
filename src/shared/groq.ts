// Modelos do Groq: o Groq desliga modelos de tempos em tempos (o llama-3.3-70b-versatile saiu em 16/08/2026).
// Aqui fica o modelo padrão, a lista dos que já foram desligados e a escolha automática a partir de /models.

export const MODELO_GROQ_PADRAO = 'openai/gpt-oss-120b';
export const WHISPER_GROQ = ['whisper-large-v3-turbo', 'whisper-large-v3'];

/** Modelos de chat que o Groq já desligou (troca automática para o padrão). */
export const GROQ_DESLIGADOS = new Set([
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
  'llama3-70b-8192',
  'llama3-8b-8192',
  'mixtral-8x7b-32768',
  'gemma2-9b-it',
  'qwen/qwen3-32b',
  'qwen/qwen3.6-27b',
  'meta-llama/llama-4-scout-17b-16e-instruct',
  'meta-llama/llama-4-maverick-17b-128e-instruct',
  'moonshotai/kimi-k2-instruct-0905',
  'groq/compound',
  'groq/compound-mini',
]);

/** Devolve um modelo usável: vazio ou desligado vira o padrão. */
export function modeloGroqAtual(salvo: string | undefined): string {
  const m = (salvo ?? '').trim();
  return !m || GROQ_DESLIGADOS.has(m) ? MODELO_GROQ_PADRAO : m;
}

/** O erro do Groq diz que o modelo não existe ou foi desligado? */
export function erroDeModelo(status: number, msg: string): boolean {
  return (status === 404 || status === 400) && /model|modelo/i.test(msg) && /(not exist|not found|decommission|deprecat|no longer|access)/i.test(msg);
}

/** Preferência para chat em português, do melhor para o pior. */
const PREFERENCIA = [/^openai\/gpt-oss-120b$/, /^openai\/gpt-oss-\d+b$/, /^qwen\//, /^meta-llama\/llama-4/, /llama/, /^moonshotai\//, /^openai\//];
const NAO_CHAT = /(whisper|tts|playai|orpheus|guard|safeguard|prompt-guard|embed|compound|distil|vision-only)/i;

/** Escolhe o melhor modelo de chat da lista que o Groq devolve em /openai/v1/models. */
export function escolherModeloGroq(ids: string[]): string | undefined {
  const chat = ids.filter((id) => !NAO_CHAT.test(id) && !GROQ_DESLIGADOS.has(id));
  for (const re of PREFERENCIA) {
    const achou = chat.filter((id) => re.test(id)).sort().reverse()[0];
    if (achou) return achou;
  }
  return chat[0];
}
