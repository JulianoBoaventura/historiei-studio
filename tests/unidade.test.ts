import { describe, expect, it, vi } from 'vitest';
vi.mock('electron', () => ({ app: { getPath: () => '/tmp' }, safeStorage: { isEncryptionAvailable: () => false } }));
import { corAss, gerarAss, textoGrupo } from '../src/main/legenda';
import { duracaoTransicao, estiloLegenda, limparFala, palavrasChave, partesDaFala } from '../src/shared/estilo';
import { lerSilencioInicial } from '../src/main/media';
import { movimentoFiltro, quadros } from '../src/main/render';
import { palavrasDoEdge, distribuir, esperaPollinations } from '../src/main/media';
import { deveTrocarProvedor, extrairJson, modoDoChat, normalizarPlano, tabelaCompacta } from '../src/main/ai';
import { aplicarBriefing, extrairPerguntas, perguntasFixas, textoBriefing } from '../src/shared/briefing';
import { montarLegenda } from '../src/main/zernio';
import { legendaNoTempo, cenaNoTempo } from '../src/renderer/src/Player';
import { MODELO_GROQ_PADRAO, erroDeModelo, escolherModeloGroq, modeloGroqAtual } from '../src/shared/groq';

const est = { ativa: true, fonte: 'Arial Black', tamanho: 78, cor: '#FFFFFF', destaque: '#FFD400', contorno: '#000000', espessura: 5, posicao: 'meio' as const, palavrasPorLinha: 2, maiusculas: true };

describe('legenda', () => {
  it('converte cor para o formato do ASS', () => expect(corAss('#FFD400')).toBe('&H0000D4FF'));
  it('gera uma linha por palavra, com a falada em destaque e tempo somado entre cenas', () => {
    const ass = gerarAss(
      [
        { duracao: 2, palavras: [{ t: 'olá', s: 0, e: 0.5 }, { t: 'mundo', s: 0.5, e: 1 }] },
        { duracao: 2, palavras: [{ t: 'fim', s: 0.2, e: 0.8 }], carimbo: '1912' },
      ],
      est,
      1080,
      1920,
    );
    const d = ass.split('\n').filter((l) => l.startsWith('Dialogue: 1'));
    expect(d).toHaveLength(3);
    expect(d[0]).toContain('0:00:00.00,0:00:00.50');
    expect(d[0]).toContain('OLÁ');
    expect(d[2]).toContain('0:00:02.20');
    expect(ass).toContain('Carimbo,,0,0,0,,1912');
  });
});

describe('render', () => {
  it('quadros e movimento', () => {
    expect(quadros(2)).toBe(60);
    expect(movimentoFiltro('zoom-in', 60, 1080, 1920)).toContain('zoompan');
    expect(movimentoFiltro('pan-dir', 60, 1080, 1920)).toContain('s=1080x1920');
  });
});

describe('voz', () => {
  it('lê tempos de palavra do Edge', () => {
    const p = palavrasDoEdge({ Metadata: [{ Type: 'WordBoundary', Data: { Offset: 1e7, Duration: 5e6, text: { Text: 'Olá' } } }] });
    expect(p).toEqual([{ t: 'Olá', s: 1, e: 1.5 }]);
  });
  it('distribui palavras sem tempos', () => expect(distribuir('a b', 2)[1]).toEqual({ t: 'b', s: 1, e: 2 }));
});

describe('ia', () => {
  it('extrai JSON mesmo com cercas de código', () => expect(extrairJson('```json\n{"a":1}\n```')).toEqual({ a: 1 }));
  it('normaliza o plano e rejeita sem cenas', () => {
    const p = normalizarPlano({ titulo: 'T', cenas: [{ texto: 'x', prompt: 'y', movimento: 'voar' }] });
    expect(p.cenas[0].movimento).toBe('zoom-in');
    expect(() => normalizarPlano({ cenas: [] })).toThrow();
  });
  it('tabela compacta das métricas', () => {
    expect(tabelaCompacta([])).toBe('');
    expect(tabelaCompacta([{ titulo: 'v', canal: 'c', url: '', views: 10, likes: 1, comentarios: 0, diasNoAr: 2, viewsPorDia: 5, duracaoSeg: 30, thumb: '' }])).toContain('5/dia');
  });
});

describe('postagem e prévia', () => {
  it('legenda com hashtags', () => expect(montarLegenda('Oi', ['a', '#b'])).toBe('Oi\n\n#a #b'));
  it('acha a cena e a palavra no tempo', () => {
    const cenas = [{ duracao: 2 }, { duracao: 3 }] as never;
    expect(cenaNoTempo(cenas, 2.5)).toEqual({ i: 1, local: 0.5 });
    const l = legendaNoTempo([{ t: 'a', s: 0, e: 0.4 }, { t: 'b', s: 0.4, e: 0.8 }, { t: 'c', s: 0.8, e: 1 }], 2, 0.5, 2);
    expect({ grupo: l?.grupo.map((p) => p.t), ativa: l?.ativa }).toEqual({ grupo: ['a', 'b'], ativa: 1 });
  });
});

describe('groq', () => {
  it('troca modelo desligado pelo padrão', () => {
    expect(modeloGroqAtual('llama-3.3-70b-versatile')).toBe(MODELO_GROQ_PADRAO);
    expect(modeloGroqAtual('')).toBe(MODELO_GROQ_PADRAO);
    expect(modeloGroqAtual('openai/gpt-oss-20b')).toBe('openai/gpt-oss-20b');
  });
  it('escolhe modelo de chat da lista', () => {
    expect(escolherModeloGroq(['whisper-large-v3-turbo', 'openai/gpt-oss-20b', 'openai/gpt-oss-120b'])).toBe('openai/gpt-oss-120b');
    expect(escolherModeloGroq(['whisper-large-v3', 'qwen/qwen3.8-27b', 'groq/compound'])).toBe('qwen/qwen3.8-27b');
    expect(escolherModeloGroq(['whisper-large-v3'])).toBeUndefined();
  });
  it('reconhece erro de modelo inexistente', () => {
    expect(erroDeModelo(404, 'The model `llama-3.3-70b-versatile` does not exist or you do not have access to it.')).toBe(true);
    expect(erroDeModelo(400, 'The model `x` has been decommissioned and is no longer supported.')).toBe(true);
    expect(erroDeModelo(401, 'Invalid API Key')).toBe(false);
  });
});

describe('pollinations', () => {
  it('lê o tempo de espera do limite grátis', () => {
    const corpo = '{"status":402,"error":{"code":"FREE_LIMIT","message":"Free limit reached: 1 image every 45 seconds per IP. Retry after 35s"}}';
    expect(esperaPollinations(402, corpo, null)).toBe(35);
    expect(esperaPollinations(402, corpo, '20')).toBe(20);
    expect(esperaPollinations(429, '', null)).toBe(45);
    expect(esperaPollinations(400, 'bad', null)).toBeUndefined();
    expect(esperaPollinations(402, 'payment required for model', null)).toBeUndefined();
  });
});

describe('reserva de IA', () => {
  it('troca de provedor só em limite ou servidor fora', () => {
    expect(deveTrocarProvedor({ status: 429 })).toBe(true);
    expect(deveTrocarProvedor({ status: 503 })).toBe(true);
    expect(deveTrocarProvedor({ status: 400 })).toBe(false);
    expect(deveTrocarProvedor(new Error('x'))).toBe(false);
  });
});

describe('fala', () => {
  it('divide nas pausas dramáticas', () => {
    expect(partesDaFala('Existe um som [pausa] tão baixo [pausa longa] que... [pausa 1,5s]')).toEqual([
      { texto: 'Existe um som', pausa: 0.7 },
      { texto: 'tão baixo', pausa: 1.2 },
      { texto: 'que...', pausa: 1.5 },
    ]);
    expect(partesDaFala('[pausa curta] Oi')).toEqual([{ texto: '', pausa: 0.35 }, { texto: 'Oi', pausa: 0 }]);
  });
  it('limpa marcadores e acha palavras-chave', () => {
    expect(limparFala('Um *som  secreto* [pausa] aqui')).toBe('Um som secreto aqui');
    expect([...palavrasChave('Um *som secreto* e *1912*')]).toEqual(['som', 'secreto', '1912']);
  });
  it('lê o silêncio inicial do silencedetect', () => {
    expect(lerSilencioInicial('[silencedetect] silence_start: 0\n[silencedetect] silence_end: 0.412 | silence_duration: 0.412')).toBeCloseTo(0.412);
    expect(lerSilencioInicial('[silencedetect] silence_start: 1.2\n[silencedetect] silence_end: 1.5')).toBe(0);
  });
});

describe('legenda nova', () => {
  it('estilos antigos ganham os padrões novos', () => {
    const e = estiloLegenda({ ...est, posicao: 'baixo' });
    expect(e.altura).toBe(80);
    expect(e.fundo).toBe('nenhum');
  });
  it('separa as palavras com espaço e esconde as próximas ao revelar', () => {
    const g = [{ t: 'Existe', s: 0, e: 0.3 }, { t: 'um', s: 0.3, e: 0.5 }, { t: 'som', s: 0.5, e: 0.9, k: true }];
    const t = textoGrupo(g, 0, estiloLegenda({ ...est, revelar: true }));
    expect(t).toMatch(/EXISTE \{[^}]*\\alpha&HFF&[^}]*\}UM \{/);
    expect(textoGrupo(g, 1, estiloLegenda(est))).toContain(corAss('#FF3B30'));
  });
  it('caixa na palavra gera uma camada a mais', () => {
    const ass = gerarAss([{ duracao: 1, palavras: [{ t: 'a', s: 0, e: 0.5 }] }], { ...est, fundo: 'caixaPalavra' }, 1080, 1920);
    expect(ass.split('\n').filter((l) => l.startsWith('Dialogue: 0'))).toHaveLength(1);
  });
});

describe('transições', () => {
  const cenas = [
    { transicao: 'corte' as const, duracao: 3 },
    { transicao: 'dissolver' as const, duracao: 3 },
    { transicao: 'corte' as const, duracao: 3 },
    { transicao: 'flash' as const, duracao: 0.3 },
  ];
  it('duração limitada pela cena e zero no corte', () => {
    expect(duracaoTransicao({}, cenas, 0)).toBe(0);
    expect(duracaoTransicao({ transicaoSeg: 0.3 }, cenas, 1)).toBeCloseTo(0.3);
    expect(duracaoTransicao({}, cenas, 2)).toBe(0);
    expect(duracaoTransicao({ transicaoSeg: 1 }, cenas, 3)).toBeCloseTo(0.133, 2);
  });
});

describe('perguntas antes do roteiro', () => {
  it('tira o bloco de perguntas da resposta', () => {
    const r = extrairPerguntas('Ideias...\n\n```perguntas\n[{"pergunta":"Qual das 3 ideias?","opcoes":["A","B","C"]}]\n```');
    expect(r.texto).toBe('Ideias...');
    expect(r.perguntas).toEqual([{ id: 'ia1', pergunta: 'Qual das 3 ideias?', opcoes: ['A', 'B', 'C'] }]);
    expect(extrairPerguntas('sem bloco').perguntas).toEqual([]);
  });
  it('sabe a etapa da conversa', () => {
    expect(modoDoChat([], 'naufrágios')).toBe('pesquisa');
    expect(modoDoChat([{ papel: 'ia', texto: 'x', em: '', perguntas: [{ id: 'a', pergunta: 'b', opcoes: [] }] }], 'BRIEFING (minhas respostas)')).toBe('roteiro');
    expect(modoDoChat([{ papel: 'user', texto: 'x', em: '', briefing: true }], 'mais curto')).toBe('livre');
  });
  it('aplica as respostas no projeto', () => {
    const p = { voz: 'pt-BR-AntonioNeural', velocidade: 0, tom: 0, estiloVisual: '', legenda: { ...est }, cenas: [] } as never;
    const r = { entonacao: 'Grave e misteriosa', voz: 'Feminina (Francisca)', imagens: 'Anime', legenda: 'Caixa na palavra', ritmo: 'Rápido (cortes secos)' };
    const n = aplicarBriefing(p, r);
    expect(n.velocidade).toBe(-10);
    expect(n.voz).toBe('pt-BR-FranciscaNeural');
    expect(n.estiloVisual).toContain('anime');
    expect(n.legenda.fundo).toBe('caixaPalavra');
    expect(n.transicaoSeg).toBe(0.2);
    expect(textoBriefing(perguntasFixas(p), { ...r, duracao: '60 a 75 s' })).toMatch(/^BRIEFING[\s\S]*150 a 175 palavras/);
  });
  it('plano guarda a parte e a transição de cada cena', () => {
    const pl = normalizarPlano({ cenas: [{ texto: 'a', prompt: 'b', parte: 'gancho', transicao: 'flash' }, { texto: 'c', prompt: 'd', transicao: 'xx' }] });
    expect(pl.cenas[0]).toMatchObject({ parte: 'GANCHO', transicao: 'corte' });
    expect(pl.cenas[1].transicao).toBe('dissolver');
  });
});

import { ESTILOS_IMAGEM, estiloDoTexto, estiloPorNome } from '../src/shared/estilos-animacao';
import { promptCompleto, sementeDoProjeto } from '../src/main/media';

describe('estilos de animação', () => {
  it('tem os 10 estilos do reel e mais os antigos', () => {
    const anim = ESTILOS_IMAGEM.filter((e) => e.animacao).map((e) => e.nome);
    expect(anim).toEqual(['Massinha', 'Anime', 'Pixel Art', 'Vetor plano', 'Quadrinhos', 'Animação 3D', 'Desenho animado', 'Low-poly retrô', 'Livro ilustrado', 'Blocos de brinquedo']);
    expect(new Set(ESTILOS_IMAGEM.map((e) => e.prompt)).size).toBe(ESTILOS_IMAGEM.length);
  });
  it('acha o estilo pelo nome, nome antigo ou nome com dica', () => {
    expect(estiloPorNome('Massinha')?.prompt).toContain('claymation');
    expect(estiloPorNome('pixel art (videogame 16 bits)')?.nome).toBe('Pixel Art');
    expect(estiloPorNome('Desenho 2D')?.nome).toBe('Desenho animado');
    expect(estiloPorNome('qualquer coisa')).toBeUndefined();
    expect(estiloDoTexto(estiloPorNome('Quadrinhos')!.prompt)?.nome).toBe('Quadrinhos');
  });
  it('briefing com estilo de animação vira o texto do estilo', () => {
    const p = { voz: 'x', velocidade: 0, tom: 0, estiloVisual: '', legenda: { ...est }, cenas: [] } as never;
    expect(aplicarBriefing(p, { imagens: 'Blocos de brinquedo' }).estiloVisual).toContain('toy building bricks');
    expect(perguntasFixas(p).find((q) => q.id === 'imagens')!.opcoes).toContain('Livro ilustrado');
  });
  it('prévia usa o estilo pedido e semente fixa por projeto', () => {
    const p = { formato: '9:16', estiloVisual: 'realistic photo' } as never;
    const c = { prompt: 'a man walking' } as never;
    expect(promptCompleto(p, c, 'pixel art')).toMatch(/^a man walking, pixel art, vertical/);
    expect(promptCompleto(p, c)).toContain('realistic photo');
    expect(sementeDoProjeto('abc')).toBe(sementeDoProjeto('abc'));
    expect(sementeDoProjeto('abc')).not.toBe(sementeDoProjeto('abd'));
  });
});
