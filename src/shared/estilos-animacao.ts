// Estilos das imagens. Os 10 primeiros são os estilos de animação para vídeos curtos
// (massinha, anime, pixel art...). O texto em inglês é somado a todos os prompts de imagem.

export interface EstiloImagem {
  nome: string;
  emoji: string;
  /** cores do cartão quando ainda não há prévia */
  cores: [string, string];
  prompt: string;
  /** dica curta mostrada no cartão */
  dica: string;
  /** um dos 10 estilos de animação */
  animacao?: boolean;
}

export const ESTILOS_IMAGEM: EstiloImagem[] = [
  {
    nome: 'Massinha',
    emoji: '🧸',
    cores: ['#c98a4b', '#f1d2a0'],
    dica: 'stop motion de massinha, tudo feito à mão',
    animacao: true,
    prompt: 'claymation stop-motion style, handmade plasticine clay characters and set, visible fingerprints and clay texture, soft studio lighting, miniature diorama, shallow depth of field, Aardman-like charm',
  },
  {
    nome: 'Anime',
    emoji: '🌸',
    cores: ['#3b5bdb', '#f783ac'],
    dica: 'anime japonês, cores vivas',
    animacao: true,
    prompt: 'anime style illustration, cel shading, clean line art, vibrant colors, detailed painted background, warm cinematic lighting, high quality anime film frame',
  },
  {
    nome: 'Pixel Art',
    emoji: '👾',
    cores: ['#2b1d5c', '#ff6ec7'],
    dica: 'videogame 16 bits',
    animacao: true,
    prompt: '16-bit pixel art, retro video game scene, crisp visible square pixels, limited color palette, dithering, detailed pixel background, no anti-aliasing',
  },
  {
    nome: 'Vetor plano',
    emoji: '📐',
    cores: ['#12b886', '#ffd43b'],
    dica: 'ilustração flat, formas simples',
    animacao: true,
    prompt: 'flat vector illustration, simple geometric shapes, bold solid colors, no gradients, minimal shading, clean modern explainer animation style',
  },
  {
    nome: 'Quadrinhos',
    emoji: '💥',
    cores: ['#e03131', '#fcc419'],
    dica: 'HQ com traço forte e retícula',
    animacao: true,
    prompt: 'comic book art style, bold black ink outlines, halftone dot shading, dramatic panel composition, vivid pop colors, graphic novel illustration',
  },
  {
    nome: 'Animação 3D',
    emoji: '🎬',
    cores: ['#1c7ed6', '#ffa94d'],
    dica: 'filme de animação 3D',
    animacao: true,
    prompt: '3D animated feature film style, Pixar-like stylized characters, expressive faces, soft global illumination, subsurface scattering, vibrant colors, high quality render',
  },
  {
    nome: 'Desenho animado',
    emoji: '📺',
    cores: ['#7048e8', '#63e6be'],
    dica: 'cartoon de TV, contorno grosso',
    animacao: true,
    prompt: 'classic 2D cartoon style, thick clean outlines, exaggerated proportions, flat bright colors, simple cel shading, Saturday morning TV cartoon look',
  },
  {
    nome: 'Low-poly retrô',
    emoji: '🔷',
    cores: ['#5f3dc4', '#ff922b'],
    dica: 'jogo 3D antigo, poucos polígonos',
    animacao: true,
    prompt: 'retro low-poly 3D style, visible flat-shaded polygons, simple geometry, low resolution textures, late 1990s video game aesthetic, nostalgic lighting',
  },
  {
    nome: 'Livro ilustrado',
    emoji: '📖',
    cores: ['#e9c46a', '#f4a261'],
    dica: 'aquarela de livro infantil',
    animacao: true,
    prompt: "children's storybook illustration, soft watercolor and colored pencil texture, warm gentle colors, paper grain, whimsical hand-painted look",
  },
  {
    nome: 'Blocos de brinquedo',
    emoji: '🧱',
    cores: ['#f03e3e', '#ffd43b'],
    dica: 'bonequinhos e cenário de blocos de montar',
    animacao: true,
    prompt: 'toy building bricks style, plastic brick-built minifigure characters, studded baseplate ground, glossy plastic, everything made of interlocking toy bricks, toy photography',
  },
  {
    nome: 'Documentário',
    emoji: '🎞️',
    cores: ['#1b4b5a', '#d9a25f'],
    dica: 'foto realista de cinema',
    prompt: 'cinematic realistic documentary photo, 35mm film, dramatic lighting, light fog, film grain, teal and amber color grade, highly detailed',
  },
  {
    nome: 'Pintura',
    emoji: '🖼️',
    cores: ['#5c3d1e', '#c9a227'],
    dica: 'pintura a óleo clássica',
    prompt: 'classical oil painting, rich textures, dramatic chiaroscuro, museum quality',
  },
  {
    nome: 'Sombrio',
    emoji: '🌑',
    cores: ['#111111', '#495057'],
    dica: 'clima de terror, pouca luz',
    prompt: 'dark moody horror atmosphere, low key lighting, desaturated, cinematic, eerie fog, highly detailed',
  },
  {
    nome: 'Futurista',
    emoji: '🚀',
    cores: ['#0b7285', '#be4bdb'],
    dica: 'ficção científica com neon',
    prompt: 'futuristic sci-fi concept art, neon lights, cinematic, ultra detailed',
  },
];

/** Nomes antigos (antes da 0.3.0) que ainda podem estar salvos em briefings. */
const APELIDOS: Record<string, string> = {
  'Documentário realista': 'Documentário',
  'Sombrio / terror': 'Sombrio',
  'Pintura clássica': 'Pintura',
  '3D cartoon': 'Animação 3D',
  'Desenho 2D': 'Desenho animado',
  Desenho: 'Desenho animado',
};

export function estiloPorNome(nome?: string): EstiloImagem | undefined {
  if (!nome) return undefined;
  const limpo = nome.replace(/\s*\(.*$/, '').trim();
  const n = (APELIDOS[limpo] ?? limpo).toLowerCase();
  return ESTILOS_IMAGEM.find((e) => e.nome.toLowerCase() === n);
}

/** Qual estilo da lista o texto do projeto usa (ou undefined se foi escrito à mão). */
export function estiloDoTexto(texto: string): EstiloImagem | undefined {
  return ESTILOS_IMAGEM.find((e) => e.prompt === texto.trim());
}

/** Lista para a IA escolher um estilo pelo nome. */
export const LISTA_ESTILOS_IA = ESTILOS_IMAGEM.map((e) => `${e.nome} (${e.dica})`).join('; ');
