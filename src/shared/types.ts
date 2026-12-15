// Tipos compartilhados entre o processo principal e a interface.

export type Formato = '9:16' | '16:9' | '1:1';
export type Movimento = 'zoom-in' | 'zoom-out' | 'pan-esq' | 'pan-dir' | 'sobe' | 'tremor' | 'parado';
/** Entrada da cena. 'fade' é o nome antigo de 'preto' (projetos de antes da 0.1.4). */
export type Transicao = 'corte' | 'dissolver' | 'preto' | 'flash' | 'deslizar' | 'zoom' | 'fade';
export type Filtro = 'nenhum' | 'cinema' | 'quente' | 'frio' | 'pb' | 'vintage';
export type PosicaoLegenda = 'baixo' | 'meio' | 'cima';

export interface Palavra {
  t: string; // texto
  s: number; // início em segundos (relativo à cena)
  e: number; // fim em segundos
  k?: boolean; // palavra-chave (marcada com *asteriscos* na fala): cor própria na legenda
}

export interface Cena {
  id: string;
  /** parte do roteiro: GANCHO, CONTEXTO, ATO 1, VIRADA, DADO, FINAL... */
  parte?: string;
  texto: string; // fala do locutor
  prompt: string; // prompt da imagem
  midia?: string; // caminho da imagem ou vídeo (absoluto)
  midiaTipo?: 'imagem' | 'video';
  audio?: string; // narração desta cena
  palavras?: Palavra[]; // tempos de cada palavra (para a legenda)
  vozDe?: string; // texto usado na última narração gerada
  duracao: number; // segundos
  movimento: Movimento;
  carimbo?: string; // texto de carimbo (data/local)
  transicao: Transicao;
  volumeVideo?: number; // 0..1, para cenas com vídeo que tem som
  /** o que se mexe na cena (inglês), usado para animar a imagem */
  acao?: string;
  /** clipe animado pela IA local a partir da imagem (midia) */
  animacao?: string;
  /** imagem da qual o clipe foi feito (se a imagem mudar, anima de novo) */
  animacaoDe?: string;
  /** duração do clipe animado (s) */
  animacaoDur?: number;
  /** de onde vem a imagem: 'ia' (gerada), 'lance' (trecho de vídeo), 'foto' (quadro de um lance ou foto importada), 'card' (arte com texto) */
  visual?: Visual;
  /** arte com texto (manchete, números, frase) quando visual = 'card' */
  card?: Card;
  /** onde o trecho começa dentro do vídeo (s), para lances */
  inicioVideo?: number;
  /** onde o trecho termina dentro do vídeo (s); sem valor = vai até a cena acabar */
  fimVideo?: number;
  /** como um vídeo deitado entra no vídeo em pé: 'preencher' (corta as laterais) ou 'faixa' (inteiro, com fundo desfocado) */
  enquadramento?: 'preencher' | 'faixa';
}

export type Visual = 'ia' | 'lance' | 'foto' | 'card';

export interface Card {
  tipo: 'manchete' | 'numeros' | 'frase';
  /** manchete, nome do jogador ou a frase */
  titulo: string;
  /** números ("20 JOGOS") ou linhas de apoio */
  linhas: string[];
  /** quem deu a notícia (jornal, jornalista, site) */
  fonte?: string;
  /** selo no canto: RUMOR, OFICIAL, URGENTE... */
  selo?: string;
  /** cor principal (ex.: do time) */
  cor?: string;
}

/** Vídeo de melhores momentos baixado para tirar os lances. */
export interface Lance {
  id: string;
  titulo: string;
  url: string;
  arquivo: string;
  duracao: number;
  /** trechos bons (início e duração em s), achados pelas trocas de câmera */
  momentos: Array<{ t: number; d: number }>;
}

/** Resultado de uma busca de vídeos para baixar os lances. */
export interface VideoBusca {
  id: string;
  titulo: string;
  canal: string;
  duracao: number;
  url: string;
}

/** Tipo de vídeo: muda o tom do roteiro e as perguntas do chat. */
export type TipoVideo = 'auto' | 'cortes' | 'fofoca' | 'curiosidade' | 'historia';

export interface EstiloLegenda {
  ativa: boolean;
  fonte: string;
  tamanho: number; // em px na altura 1920
  cor: string; // #rrggbb
  destaque: string; // cor da palavra falada
  contorno: string;
  espessura: number;
  posicao: PosicaoLegenda;
  palavrasPorLinha: number;
  maiusculas: boolean;
  // opções novas (0.1.4); projetos antigos recebem os padrões em estiloLegenda()
  /** altura do centro da legenda, em % da tela (0 = topo) */
  altura?: number;
  fundo?: 'nenhum' | 'caixa' | 'caixaPalavra';
  corFundo?: string;
  opacidadeFundo?: number; // 0..1
  sombra?: number; // 0..10
  animacao?: 'nenhuma' | 'pop' | 'pulo';
  escalaDestaque?: number; // % da palavra falada (100..140)
  espacoLetras?: number; // -2..10
  revelar?: boolean; // as próximas palavras só aparecem quando são faladas
  corChave?: string; // cor das *palavras-chave*
}

export interface Projeto {
  id: string;
  nome: string;
  nicho: string;
  criadoEm: string;
  atualizadoEm: string;
  formato: Formato;
  /** esconde o carimbo de data/local de todas as cenas (prévia e vídeo final) */
  semCarimbo?: boolean;
  voz: string; // ex.: pt-BR-AntonioNeural
  velocidade: number; // -50..+50 (%)
  tom: number; // -20..+20 (Hz)
  cenas: Cena[];
  musica?: string;
  volumeMusica: number; // 0..1
  abaixarMusicaNaFala: boolean;
  legenda: EstiloLegenda;
  /** duração das transições entre cenas (s) */
  transicaoSeg?: number;
  /** respiro depois de cada fala, antes da próxima cena (s) */
  respiro?: number;
  filtro: Filtro;
  grao: number; // 0..30
  vinheta: boolean;
  estiloVisual: string; // sufixo aplicado a todos os prompts de imagem
  /** prévia de cada estilo (nome do estilo → imagem de amostra) */
  previasEstilo?: Record<string, string>;
  roteiro: string;
  /** respostas das perguntas que a IA fez antes de escrever o roteiro */
  briefing?: Record<string, string>;
  skills: string[];
  legendaPost: string;
  hashtags: string[];
  chat: MensagemChat[];
  /** tipo do vídeo escolhido no chat */
  tipo?: TipoVideo;
  /** jogador ou pessoa principal (cortes e fofocas) */
  personagem?: string;
  /** vídeos de melhores momentos baixados */
  lances?: Lance[];
  /** texto grande da thumbnail e as imagens geradas */
  thumbnail?: { texto: string; selo?: string; vertical?: string; horizontal?: string };
  exportacoes: Exportacao[];
  posts: Post[];
}

export interface MensagemChat {
  papel: 'user' | 'ia';
  texto: string;
  em: string;
  metricas?: VideoMetrica[];
  /** perguntas que a IA faz antes de montar o roteiro */
  perguntas?: Pergunta[];
  /** marca a mensagem com as respostas (o chat escreve o roteiro a partir dela) */
  briefing?: boolean;
  /** começo de um assunto novo: a IA pesquisa de novo e pergunta antes de escrever */
  novoAssunto?: boolean;
  /** qual IA respondeu */
  ia?: string;
}

export interface Pergunta {
  id: string;
  pergunta: string;
  opcoes: string[];
}

export interface VideoMetrica {
  titulo: string;
  canal: string;
  url: string;
  views: number;
  likes: number;
  comentarios: number;
  diasNoAr: number;
  viewsPorDia: number;
  duracaoSeg: number;
  thumb: string;
}

export interface Exportacao {
  arquivo: string;
  em: string;
  duracao: number;
  tamanhoMB: number;
}

export interface Post {
  id: string; // id remoto na Zernio
  em: string;
  status: string;
  agendadoPara?: string;
  redes: string[];
  erro?: string;
}

export interface ContaZernio {
  id: string;
  plataforma: string;
  usuario: string;
}

export interface Config {
  provedorTexto: 'claude' | 'gemini' | 'groq' | 'extra';
  /** modelo do Claude (API paga da Anthropic) */
  modeloClaude: string;
  modeloGemini: string;
  modeloGroq: string;
  /** IA extra compatível com OpenAI (FreeLLMAPI, OpenRouter...) */
  urlExtra: string;
  modeloExtra: string;
  provedorImagem: 'pollinations' | 'cloudflare' | 'gemini' | 'fal';
  modeloPollinations: string;
  /** modelo de imagem do fal.ai (pago) */
  modeloFal: string;
  provedorVoz: 'edge' | 'elevenlabs' | 'voicestudio';
  vozElevenLabs: string;
  /** VoiceStudio no PC (compatível com a API da ElevenLabs) */
  urlVoiceStudio: string;
  vozVoiceStudio: string;
  cloudflareConta: string;
  regiaoYoutube: string;
  encoder: 'auto' | 'gpu' | 'cpu';
  pastaSaida: string;
  /** quais chaves estão salvas (os valores nunca vão para a interface) */
  chaves: Record<NomeChave, boolean>;
}

export type NomeChave = 'claude' | 'gemini' | 'groq' | 'youtube' | 'pollinations' | 'cloudflare' | 'elevenlabs' | 'zernio' | 'extra' | 'fal' | 'voicestudio';

/** Situação da animação com IA no PC (LTX-Video no ComfyUI). */
export interface StatusAnimacao {
  placa: string;
  vramGB: number;
  /** a placa aguenta (NVIDIA com 6 GB ou mais) */
  compativel: boolean;
  instalado: boolean;
  pasta: string;
  espacoLivreGB: number;
  /** instalação em andamento */
  instalando: boolean;
  etapa?: string;
  /** 0..1 */
  fracao?: number;
  erro?: string;
  servidor: 'parado' | 'iniciando' | 'pronto';
}

export interface Progresso {
  etapa: string;
  atual: number;
  total: number;
}

export interface Resumo {
  id: string;
  nome: string;
  atualizadoEm: string;
  cenas: number;
}

/** Resposta estruturada pedida à IA quando o usuário manda o roteiro para a edição. */
export interface PlanoVideo {
  titulo: string;
  roteiro: string;
  estiloVisual: string;
  cenas: Array<{ texto: string; prompt: string; acao?: string; movimento?: Movimento; carimbo?: string; parte?: string; transicao?: Transicao; visual?: Visual; card?: Card }>;
  skills: string[];
  legendaPost: string;
  hashtags: string[];
  /** texto grande da thumbnail */
  thumbnail?: string;
  /** selo da thumbnail (RUMOR, URGENTE...) */
  selo?: string;
  /** jogador ou pessoa principal */
  personagem?: string;
}

export const VOZES_PT = [
  { id: 'pt-BR-AntonioNeural', nome: 'Antonio (masculina)' },
  { id: 'pt-BR-FranciscaNeural', nome: 'Francisca (feminina)' },
  { id: 'pt-BR-ThalitaMultilingualNeural', nome: 'Thalita (feminina, multilíngue)' },
  { id: 'en-US-AndrewMultilingualNeural', nome: 'Andrew (masculina grave, multilíngue)' },
  { id: 'en-US-BrianMultilingualNeural', nome: 'Brian (masculina, multilíngue)' },
  { id: 'de-DE-FlorianMultilingualNeural', nome: 'Florian (masculina, multilíngue)' },
  { id: 'en-US-AvaMultilingualNeural', nome: 'Ava (feminina, multilíngue)' },
  { id: 'pt-PT-DuarteNeural', nome: 'Duarte (Portugal)' },
  { id: 'pt-PT-RaquelNeural', nome: 'Raquel (Portugal)' },
];

export const DIMENSOES: Record<Formato, [number, number]> = {
  '9:16': [1080, 1920],
  '16:9': [1920, 1080],
  '1:1': [1080, 1080],
};
