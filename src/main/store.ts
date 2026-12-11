// Configurações, chaves (criptografadas pelo Windows) e projetos salvos em JSON.
import { app, safeStorage } from 'electron';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Config, NomeChave, Projeto, Resumo } from '../shared/types';
import { estiloPorNome } from '../shared/estilos-animacao';
import { MODELO_GROQ_PADRAO, modeloGroqAtual } from '../shared/groq';
import { MODELO_CLAUDE_PADRAO } from '../shared/claude';

const base = (): string => app.getPath('userData');
export const pastaProjetos = (): string => join(base(), 'projetos');
export const pastaProjeto = (id: string): string => join(pastaProjetos(), id.replace(/[^\w-]/g, ''));

function lerJson<T>(arquivo: string, padrao: T): T {
  try {
    return { ...padrao, ...JSON.parse(readFileSync(arquivo, 'utf8')) };
  } catch {
    return padrao;
  }
}

function gravarJson(arquivo: string, dados: unknown): void {
  const tmp = `${arquivo}.tmp`;
  writeFileSync(tmp, JSON.stringify(dados, null, 2));
  renameSync(tmp, arquivo);
}

// ---------- chaves ----------
const NOMES: NomeChave[] = ['claude', 'gemini', 'groq', 'youtube', 'pollinations', 'cloudflare', 'elevenlabs', 'zernio', 'extra', 'fal', 'voicestudio'];
const arqChaves = (): string => join(base(), 'chaves.json');

function lerChaves(): Record<string, string> {
  return lerJson<Record<string, string>>(arqChaves(), {});
}

export function salvarChave(nome: NomeChave, valor: string): void {
  const todas = lerChaves();
  if (!valor.trim()) delete todas[nome];
  else {
    const v = valor.trim();
    todas[nome] = safeStorage.isEncryptionAvailable() ? 'enc:' + safeStorage.encryptString(v).toString('base64') : 'txt:' + v;
  }
  gravarJson(arqChaves(), todas);
}

export function chave(nome: NomeChave): string | undefined {
  const v = lerChaves()[nome];
  if (!v) return undefined;
  if (v.startsWith('enc:')) return safeStorage.decryptString(Buffer.from(v.slice(4), 'base64'));
  return v.slice(4);
}

export function exigirChave(nome: NomeChave, rotulo: string): string {
  const v = chave(nome);
  if (!v) throw new Error(`Falta a chave do ${rotulo}. Abra a aba "Chaves" e cole a chave.`);
  return v;
}

// ---------- configurações ----------
const PADRAO: Omit<Config, 'chaves'> = {
  provedorTexto: 'gemini',
  modeloClaude: MODELO_CLAUDE_PADRAO,
  modeloGemini: 'gemini-flash-latest',
  modeloGroq: MODELO_GROQ_PADRAO,
  urlExtra: 'http://localhost:3001/v1',
  modeloExtra: 'auto',
  provedorImagem: 'pollinations',
  modeloPollinations: 'flux',
  modeloFal: 'fal-ai/flux-pro/v1.1',
  provedorVoz: 'edge',
  vozElevenLabs: '',
  urlVoiceStudio: 'http://127.0.0.1:3900/elevenlabs',
  vozVoiceStudio: 'default',
  cloudflareConta: '',
  regiaoYoutube: 'BR',
  encoder: 'auto',
  pastaSaida: '',
};

export function lerConfig(): Config {
  const c = lerJson(join(base(), 'config.json'), PADRAO);
  const salvas = lerChaves();
  const chaves = Object.fromEntries(NOMES.map((n) => [n, Boolean(salvas[n])])) as Record<NomeChave, boolean>;
  return { ...c, modeloGroq: modeloGroqAtual(c.modeloGroq), pastaSaida: c.pastaSaida || join(app.getPath('videos'), 'HISTORIEI Studio'), chaves };
}

export function salvarConfig(parcial: Partial<Config>): Config {
  const atual = lerJson(join(base(), 'config.json'), PADRAO);
  const { chaves: _ignorar, ...resto } = parcial;
  gravarJson(join(base(), 'config.json'), { ...atual, ...resto });
  return lerConfig();
}

// ---------- projetos ----------
export function novoProjeto(nome: string, nicho = ''): Projeto {
  const agora = new Date().toISOString();
  const p: Projeto = {
    id: randomUUID().slice(0, 8),
    nome: nome || 'Novo vídeo',
    nicho,
    criadoEm: agora,
    atualizadoEm: agora,
    formato: '9:16',
    voz: 'pt-BR-AntonioNeural',
    velocidade: 6,
    tom: 0,
    cenas: [],
    volumeMusica: 0.25,
    abaixarMusicaNaFala: true,
    legenda: {
      ativa: true,
      fonte: 'Arial Black',
      tamanho: 78,
      cor: '#FFFFFF',
      destaque: '#FFD400',
      contorno: '#000000',
      espessura: 5,
      posicao: 'meio',
      palavrasPorLinha: 3,
      maiusculas: true,
      altura: 50,
      fundo: 'nenhum',
      corFundo: '#000000',
      opacidadeFundo: 0.6,
      sombra: 2,
      animacao: 'pop',
      escalaDestaque: 112,
      espacoLetras: 0,
      revelar: false,
      corChave: '#FF3B30',
    },
    transicaoSeg: 0.3,
    respiro: 0.12,
    filtro: 'cinema',
    grao: 8,
    vinheta: true,
    estiloVisual: estiloPorNome('Documentário')?.prompt ?? '',
    tipo: 'auto',
    roteiro: '',
    skills: [],
    legendaPost: '',
    hashtags: [],
    chat: [],
    exportacoes: [],
    posts: [],
  };
  mkdirSync(pastaProjeto(p.id), { recursive: true });
  salvarProjeto(p);
  return p;
}

export function salvarProjeto(p: Projeto): Projeto {
  mkdirSync(pastaProjeto(p.id), { recursive: true });
  p.atualizadoEm = new Date().toISOString();
  gravarJson(join(pastaProjeto(p.id), 'projeto.json'), p);
  return p;
}

export function abrirProjeto(id: string): Projeto {
  const arq = join(pastaProjeto(id), 'projeto.json');
  if (!existsSync(arq)) throw new Error('Projeto não encontrado.');
  return JSON.parse(readFileSync(arq, 'utf8')) as Projeto;
}

export function listarProjetos(): Resumo[] {
  if (!existsSync(pastaProjetos())) return [];
  const out: Resumo[] = [];
  for (const id of readdirSync(pastaProjetos())) {
    try {
      const p = abrirProjeto(id);
      out.push({ id: p.id, nome: p.nome, atualizadoEm: p.atualizadoEm, cenas: p.cenas.length });
    } catch {
      /* pasta sem projeto válido */
    }
  }
  return out.sort((a, b) => b.atualizadoEm.localeCompare(a.atualizadoEm));
}

export function apagarProjeto(id: string): void {
  rmSync(pastaProjeto(id), { recursive: true, force: true });
}
