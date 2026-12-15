// Testes da versão 0.5: Claude no chat, tipos de vídeo, cortes de jogador, cards, vozes.
import { describe, expect, it, vi } from 'vitest';
vi.mock('electron', () => ({ app: { getPath: () => '/tmp' }, safeStorage: { isEncryptionAvailable: () => false }, BrowserWindow: class {} }));
import { erroClaude, fontesDaResposta, textoDaResposta } from '../src/shared/claude';
import { GUIA_TIPO, assuntoAtual, deveTrocarProvedor, modoDoChat, normalizarCard, normalizarPlano, ordemProvedores } from '../src/main/ai';
import { escolherMomentos, momentosDasTrocas, LANCE_MAX, LANCE_MIN } from '../src/shared/cortes';
import { corDoSelo, corOuPadrao, esc, htmlCard, htmlThumbnail, tamanhoTexto } from '../src/shared/cards';
import { argsCena, filtroFaixa } from '../src/main/render';
import { erroVoz, palavrasDosCaracteres } from '../src/main/media';
import { ENTONACOES, perguntasFixas, respostasPadrao } from '../src/shared/briefing';
import { precisaAnimar } from '../src/shared/animacao';
import type { Cena, MensagemChat, Projeto } from '../src/shared/types';

describe('Claude', () => {
  it('junta o texto e ignora blocos de busca', () => {
    expect(textoDaResposta([{ type: 'server_tool_use' }, { type: 'text', text: 'Olha ' }, { type: 'web_search_tool_result', content: [] }, { type: 'text', text: 'isso' }])).toBe('Olha isso');
  });
  it('fontes: usa as citações e não repete', () => {
    const f = fontesDaResposta([
      { type: 'text', text: 'a', citations: [{ url: 'https://ge.globo.com/x', title: 'GE [notícia]' }, { url: 'https://ge.globo.com/x', title: 'GE' }] },
      { type: 'web_search_tool_result', content: [{ url: 'https://outro.com', title: 'Outro' }] },
    ]);
    expect(f).toEqual(['[GE notícia](https://ge.globo.com/x)']);
  });
  it('fontes: sem citação, usa os resultados da busca (máx. 6)', () => {
    const content = Array.from({ length: 9 }, (_, i) => ({ url: `https://s${i}.com/a`, title: '' }));
    const f = fontesDaResposta([{ type: 'web_search_tool_result', content }]);
    expect(f).toHaveLength(6);
    expect(f[0]).toBe('[s0.com](https://s0.com/a)');
  });
  it('erros em português', () => {
    expect(erroClaude(401, 'invalid x-api-key')).toMatch(/chave foi recusada/);
    expect(erroClaude(400, 'Your credit balance is too low')).toMatch(/sem crédito/);
    expect(erroClaude(529, 'overloaded')).toMatch(/sobrecarregado/);
    expect(erroClaude(404, 'model: claude-x')).toMatch(/modelo não existe/);
  });
  it('sem crédito ou chave recusada passa para a próxima IA', () => {
    expect(deveTrocarProvedor({ status: 400, trocar: true })).toBe(true);
    expect(deveTrocarProvedor({ status: 400 })).toBe(false);
    expect(deveTrocarProvedor({ status: 503 })).toBe(true);
  });
  it('ordem das IAs: a escolhida primeiro, só as que têm chave', () => {
    expect(ordemProvedores('gemini', { claude: true, gemini: true, groq: false, extra: true })).toEqual(['gemini', 'claude', 'extra']);
    expect(ordemProvedores('claude', { claude: false, gemini: true })).toEqual(['gemini']);
    expect(ordemProvedores('xx', {})).toEqual([]);
  });
});

describe('chat para tudo', () => {
  const m = (x: Partial<MensagemChat>): MensagemChat => ({ papel: 'user', texto: '', em: '', ...x });
  const hist = [m({ texto: 'tema 1' }), m({ papel: 'ia', perguntas: [{ id: 'a', pergunta: 'p', opcoes: [] }] }), m({ texto: 'BRIEFING', briefing: true }), m({ texto: 'yuri', novoAssunto: true })];
  it('assunto atual começa no último "novo assunto"', () => {
    expect(assuntoAtual(hist).map((x) => x.texto)).toEqual(['yuri']);
    expect(assuntoAtual(hist.slice(0, 3))).toHaveLength(3);
  });
  it('novo assunto volta para a pesquisa', () => {
    expect(modoDoChat(hist.slice(0, 3), 'deixa mais curto')).toBe('livre');
    expect(modoDoChat(hist.slice(0, 3), 'outro tema', true)).toBe('pesquisa');
    expect(modoDoChat(hist, 'mais curto')).toBe('pesquisa');
  });
  it('todo tipo de vídeo tem guia e o de cortes manda separar rumor de fato', () => {
    for (const t of ['auto', 'cortes', 'fofoca', 'curiosidade', 'historia'] as const) expect(GUIA_TIPO[t].length).toBeGreaterThan(20);
    expect(GUIA_TIPO.cortes).toMatch(/RUMOR/);
  });
  it('cortes: não pergunta estilo de imagem nem movimento, e já marca o narrador de futebol', () => {
    const ids = perguntasFixas({ voz: '' }, 'cortes').map((q) => q.id);
    expect(ids).not.toContain('imagens');
    expect(ids).not.toContain('animacao');
    expect(respostasPadrao('cortes').entonacao).toBe('Narrador de futebol empolgado');
    expect(ENTONACOES.some((e) => e.nome === respostasPadrao('fofoca').entonacao)).toBe(true);
  });
  it('plano: visual, card, thumbnail e personagem', () => {
    const pl = normalizarPlano({
      titulo: 'Yuri no Bayern?',
      personagem: 'Yuri Alberto',
      thumbnail: 'VAI PRO BAYERN?',
      selo: 'rumor',
      cenas: [
        { texto: 'Cara, olha isso', prompt: 'close do Yuri', visual: 'foto' },
        { texto: 'Segundo o jornal', visual: 'card', card: { tipo: 'manchete', titulo: 'Bayern quer Yuri', linhas: 'linha 1 / linha 2', cor: 'vermelho', selo: 'rumor' } },
        { texto: 'Gol', prompt: 'gol de cabeça', visual: 'lance', acao: 'x' },
        { texto: 'img', prompt: 'p', visual: 'xx', acao: 'moves' },
      ],
    });
    expect(pl.personagem).toBe('Yuri Alberto');
    expect(pl.selo).toBe('RUMOR');
    expect(pl.cenas.map((c) => c.visual)).toEqual(['foto', 'card', 'lance', 'ia']);
    expect(pl.cenas[1].card).toMatchObject({ tipo: 'manchete', linhas: ['linha 1', 'linha 2'], selo: 'RUMOR' });
    expect(pl.cenas[1].card?.cor).toBeUndefined();
    expect(pl.cenas[2].acao).toBeUndefined();
    expect(pl.cenas[3].acao).toBe('moves');
  });
  it('card sem título usa a fala', () => {
    expect(normalizarCard({ tipo: 'zz' }, 'Ele marcou 12 gols. E mais.')).toMatchObject({ tipo: 'frase', titulo: 'Ele marcou 12 gols' });
  });
});

describe('cortes de jogador', () => {
  it('trocas de câmera viram trechos de 2,5 a 6 s, sem começo e fim do vídeo', () => {
    const m = momentosDasTrocas([5, 20, 21, 30, 45, 47, 60, 290], 300);
    expect(m.length).toBeGreaterThanOrEqual(3);
    for (const x of m) {
      expect(x.d).toBeGreaterThanOrEqual(LANCE_MIN - 0.01);
      expect(x.d).toBeLessThanOrEqual(LANCE_MAX);
      expect(x.t).toBeGreaterThan(12);
      expect(x.t + x.d).toBeLessThan(300 - 15 + 0.01);
    }
  });
  it('vídeo sem trocas: trechos fixos', () => {
    const m = momentosDasTrocas([], 120);
    expect(m.length).toBeGreaterThan(5);
    expect(momentosDasTrocas([], 0)).toEqual([]);
  });
  it('usa a escolha do Claude sem repetir e completa espalhando pelos vídeos', () => {
    const cand = [
      { n: 1, lance: 0, momento: 0 },
      { n: 2, lance: 0, momento: 1 },
      { n: 3, lance: 1, momento: 0 },
      { n: 4, lance: 1, momento: 1 },
    ];
    const r = escolherMomentos([1, 2, 3, 4], cand, { 1: 4, 2: 4, 3: 99 });
    expect(r[1].n).toBe(4);
    const usados = Object.values(r).map((q) => q.n);
    expect(new Set(usados).size).toBe(4);
    const sem = escolherMomentos([1, 2], cand, null);
    expect(sem[1].lance).not.toBe(sem[2].lance);
  });
  it('render do lance: começa no ponto certo e usa a faixa com fundo desfocado', () => {
    const p = { formato: '9:16', filtro: 'nenhum', grao: 0, vinheta: false } as unknown as Projeto;
    const c: Cena = { id: 'a', texto: '', prompt: '', duracao: 3, movimento: 'parado', transicao: 'corte', midia: 'C:/v.mp4', midiaTipo: 'video', inicioVideo: 42.5, enquadramento: 'faixa', volumeVideo: 0 };
    const args = argsCena(p, c, { meio: 'm.mp4', audio: 'a.wav' }, ['-c:v', 'libx264']);
    expect(args.slice(0, 4)).toEqual(['-ss', '42.500', '-i', 'C:/v.mp4']);
    const fc = args[args.indexOf('-filter_complex') + 1];
    expect(fc).toContain('boxblur');
    expect(fc).toContain('[base]setpts=1.0000*(PTS-STARTPTS),fps=30');
    expect(fc).not.toContain('[0:a]');
    const cheio = argsCena(p, { ...c, enquadramento: 'preencher', inicioVideo: 0 }, { meio: 'm.mp4', audio: 'a.wav' }, []);
    expect(cheio[0]).toBe('-i');
    expect(cheio[cheio.indexOf('-filter_complex') + 1]).toMatch(/^\[0:v\]scale=1080:1920:force_original_aspect_ratio=increase,crop/);
    expect(filtroFaixa(1080, 1920)).toMatch(/\[base\]$/);
  });
  it('só imagem de IA é animada', () => {
    const base: Cena = { id: 'a', texto: '', prompt: '', duracao: 3, movimento: 'parado', transicao: 'corte', midia: 'x.png', midiaTipo: 'imagem' };
    expect(precisaAnimar(base)).toBe(true);
    expect(precisaAnimar({ ...base, visual: 'ia' })).toBe(true);
    expect(precisaAnimar({ ...base, visual: 'card' })).toBe(false);
    expect(precisaAnimar({ ...base, visual: 'foto' })).toBe(false);
  });
});

describe('cards e thumbnail', () => {
  it('escapa o texto (nada de HTML injetado)', () => {
    expect(esc('<b>"a" & b</b>')).toBe('&lt;b&gt;&quot;a&quot; &amp; b&lt;/b&gt;');
    const h = htmlCard({ tipo: 'manchete', titulo: '<script>x</script>', linhas: [], fonte: 'GE', selo: 'RUMOR' }, 1080, 1920);
    expect(h).not.toContain('<script>x');
    expect(h).toContain('RUMOR');
    expect(h).toContain('#FFD400');
  });
  it('card de números separa número e rótulo', () => {
    const h = htmlCard({ tipo: 'numeros', titulo: 'Yuri Alberto', linhas: ['20 JOGOS', '12 GOLS'], cor: '#000000' }, 1080, 1920);
    expect(h).toContain('>20</span>');
    expect(h).toContain('>JOGOS</span>');
    const v = htmlCard({ tipo: 'numeros', titulo: 'x', linhas: ['50 MILHÕES DE EUROS', '€ 40 mi MULTA'] }, 1080, 1920);
    expect(v).toContain('>50</span>');
    expect(v).toContain('>MILHÕES DE EUROS</span>');
    expect(v).toContain('>€ 40 mi</span>');
  });
  it('thumbnail destaca a última palavra e usa a foto', () => {
    const h = htmlThumbnail('vai pro bayern', 1280, 720, { img: 'data:image/jpeg;base64,AA', selo: 'urgente' });
    expect(h).toContain('VAI PRO <span');
    expect(h).toContain('BAYERN</span>');
    expect(h).toContain('URGENTE');
    expect(h).toContain("url('data:image/jpeg;base64,AA')");
  });
  it('cores e tamanhos', () => {
    expect(corDoSelo('oficial')).toBe('#22C55E');
    expect(corOuPadrao('red')).toBe('#E11D48');
    expect(tamanhoTexto('curto', 90, 50)).toBe(90);
    expect(tamanhoTexto('x'.repeat(200), 90, 50)).toBe(50);
  });
});

describe('vozes (ElevenLabs / VoiceStudio)', () => {
  it('explica o bloqueio de voz da biblioteca no plano grátis', () => {
    const msg = erroVoz('ElevenLabs', 402, { detail: { status: 'free_users_not_allowed', message: 'Free users cannot use library voices via the API. Please upgrade your subscription to use this voice.' } });
    expect(msg).toMatch(/plano grátis/);
    expect(msg).toMatch(/Carregar minhas vozes/);
  });
  it('voz que não existe vira "voz não encontrada"', () => {
    expect(erroVoz('ElevenLabs', 404, { detail: { status: 'voice_not_found', message: 'A voice with the voice_id x was not found.' } })).toMatch(/voz não encontrada/);
    expect(erroVoz('ElevenLabs', 401, { detail: { status: 'invalid_api_key' } })).toMatch(/chave foi recusada/);
    expect(erroVoz('VoiceStudio', 500, { detail: 'boom' })).toBe('VoiceStudio: boom');
  });
  it('tempos por letra viram palavras', () => {
    const p = palavrasDosCaracteres({ characters: ['o', 'i', ' ', 'v', 'c'], character_start_times_seconds: [0, 0.1, 0.2, 0.3, 0.4], character_end_times_seconds: [0.1, 0.2, 0.3, 0.4, 0.5] });
    expect(p).toEqual([
      { t: 'oi', s: 0, e: 0.2 },
      { t: 'vc', s: 0.3, e: 0.5 },
    ]);
    expect(palavrasDosCaracteres(undefined)).toEqual([]);
  });
});

describe('cortes: telas pretas', () => {
  it('trecho com tela preta (fade entre gols) não vira lance', () => {
    const m = momentosDasTrocas([40, 80], 120, [[55, 57]]);
    expect(m.some((x) => x.t < 57 && x.t + x.d > 55)).toBe(false);
    expect(m.length).toBeGreaterThan(3);
  });
});

import { espalhar } from '../src/shared/cortes';
describe('cortes: espalhar', () => {
  it('cobre o vídeo todo sem repetir', () => {
    const r = espalhar([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(new Set(r).size).toBe(8);
    expect(r.slice(0, 3)).toEqual([4, 2, 6]);
    expect(espalhar([])).toEqual([]);
  });
});
