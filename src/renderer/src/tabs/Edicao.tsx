import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import type { Card, Cena, Exportacao, Filtro, Formato, Movimento, Progresso, Projeto, Transicao, Visual } from '../../../shared/types';
import { VOZES_PT } from '../../../shared/types';
import { aoProgresso, chamar, novoId, urlMidia } from '../api';
import { useApp } from '../App';
import { Player, cenaNoTempo, inicios } from '../Player';
import { PRESETS_LEGENDA, estiloLegenda, limparFala, partesDaFala } from '../../../shared/estilo';
import { ESTILOS_IMAGEM, estiloDoTexto, type EstiloImagem } from '../../../shared/estilos-animacao';
import { animacaoValida, precisaAnimar } from '../../../shared/animacao';
import { trechoVideo } from '../../../shared/trecho';
import { pedirInstalacao, useIa } from '../ia';
import { PainelLances } from './Lances';
import { EditorLance, cenaDeLance } from './EditorLance';

const VISUAIS: Array<[Visual, string]> = [
  ['ia', '🎨 Imagem de IA'],
  ['lance', '⚽ Lance (trecho de vídeo)'],
  ['foto', '📸 Foto (close do jogador)'],
  ['card', '🪧 Card com texto'],
];

const MOVIMENTOS: Array<[Movimento, string]> = [
  ['zoom-in', 'Zoom entrando'],
  ['zoom-out', 'Zoom saindo'],
  ['pan-esq', 'Panorâmica ←'],
  ['pan-dir', 'Panorâmica →'],
  ['sobe', 'Subindo'],
  ['tremor', 'Câmera na mão'],
  ['parado', 'Parado'],
];
const TRANSICOES: Array<[Transicao, string]> = [
  ['dissolver', 'Dissolver (suave)'],
  ['corte', 'Corte seco'],
  ['preto', 'Escurecer'],
  ['flash', 'Flash branco'],
  ['deslizar', 'Deslizar'],
  ['zoom', 'Zoom'],
];
const FILTROS: Array<[Filtro, string]> = [
  ['nenhum', 'Nenhum'],
  ['cinema', 'Cinema (teal/âmbar)'],
  ['quente', 'Quente'],
  ['frio', 'Frio'],
  ['pb', 'Preto e branco'],
  ['vintage', 'Vintage'],
];
const FONTES = ['Arial Black', 'Impact', 'Segoe UI Black', 'Segoe UI', 'Bahnschrift', 'Franklin Gothic Medium', 'Verdana', 'Tahoma', 'Georgia', 'Cambria', 'Trebuchet MS', 'Calibri', 'Courier New', 'Comic Sans MS'];

type Painel = 'cena' | 'voz' | 'legenda' | 'visual' | 'musica' | 'roteiro' | 'lances';

function dividirTexto(t: string): [string, string] {
  const frases = t.match(/[^.!?]+[.!?]*/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
  if (frases.length > 1) {
    const meio = Math.ceil(frases.length / 2);
    return [frases.slice(0, meio).join(' '), frases.slice(meio).join(' ')];
  }
  const ws = t.split(/\s+/);
  const m = Math.ceil(ws.length / 2);
  return [ws.slice(0, m).join(' '), ws.slice(m).join(' ')];
}

/** Campos que o "distribuir/trocar lance" pode mudar numa cena. */
const camposDeMidia = (c: Cena): Partial<Cena> => ({
  midia: c.midia,
  midiaTipo: c.midiaTipo,
  inicioVideo: c.inicioVideo,
  fimVideo: c.fimVideo,
  volumeVideo: c.volumeVideo,
  enquadramento: c.enquadramento,
  movimento: c.movimento,
  animacao: c.animacao,
  animacaoDe: c.animacaoDe,
});

const seg = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function Edicao(): React.JSX.Element {
  const { projeto: p, mudar, tentar, avisar, irPara, config } = useApp();
  const [selId, setSelId] = useState<string | null>(p.cenas[0]?.id ?? null);
  const [painel, setPainel] = useState<Painel>('cena');
  const [tempo, setTempo] = useState(0);
  const [tocando, setTocando] = useState(false);
  const [ocupadas, setOcupadas] = useState<Record<string, string>>({});
  const [editarLance, setEditarLance] = useState<string | null>(null);
  const [lote, setLote] = useState<Progresso | null>(null);
  const [exportando, setExportando] = useState<Progresso | null>(null);
  const [zoom, setZoom] = useState(28);
  const arrastando = useRef<number | null>(null);
  const campoFala = useRef<HTMLTextAreaElement>(null);
  const cancelarLote = useRef(false);
  const pRef = useRef(p);
  pRef.current = p;
  const [ia] = useIa();
  const iaPronta = !!ia?.instalado;

  const total = p.cenas.reduce((s, c) => s + c.duracao, 0);
  const ini = inicios(p.cenas);
  const sel = p.cenas.find((c) => c.id === selId) ?? null;
  const idxSel = sel ? p.cenas.indexOf(sel) : -1;

  // relógio da prévia
  useEffect(() => {
    if (!tocando) return;
    let ultimo = performance.now();
    let raf = 0;
    const passo = (agora: number): void => {
      const dt = (agora - ultimo) / 1000;
      ultimo = agora;
      setTempo((t) => {
        const n = t + dt;
        if (n >= total) {
          setTocando(false);
          return 0;
        }
        return n;
      });
      raf = requestAnimationFrame(passo);
    };
    raf = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(raf);
  }, [tocando, total]);

  // a cena tocando fica selecionada
  useEffect(() => {
    if (!tocando || !p.cenas.length) return;
    const { i } = cenaNoTempo(p.cenas, tempo);
    if (p.cenas[i] && p.cenas[i].id !== selId) setSelId(p.cenas[i].id);
  }, [tempo, tocando, p.cenas, selId]);

  useEffect(() => aoProgresso(setExportando), []);

  // espaço = play/pause
  useEffect(() => {
    const h = (e: KeyboardEvent): void => {
      const alvo = e.target as HTMLElement;
      if (editarLance) return; // o editor de lance cuida das teclas
      if (e.code === 'Space' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(alvo.tagName)) {
        e.preventDefault();
        setTocando((t) => !t);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [editarLance]);

  const mudarCena = (id: string, patch: Partial<Cena>): void => mudar((x) => ({ ...x, cenas: x.cenas.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
  const set = <K extends keyof Projeto>(k: K, v: Projeto[K]): void => mudar((x) => ({ ...x, [k]: v }));
  /** Troca o visual da cena e limpa a mídia que não serve mais. */
  const mudarVisual = (c: Cena, v: Visual): void =>
    mudarCena(c.id, {
      visual: v,
      midia: undefined,
      midiaTipo: undefined,
      inicioVideo: undefined,
      fimVideo: undefined,
      animacao: undefined,
      animacaoDe: undefined,
      ...(v === 'card' && !c.card ? { card: { tipo: 'frase', titulo: limparFala(c.texto).split(/[.!?]/)[0].slice(0, 80), linhas: [] } } : {}),
      ...(v === 'lance' ? { movimento: 'parado' as Movimento } : c.visual === 'lance' ? { movimento: 'zoom-in' as Movimento } : {}),
      // card vindo do chat não tem prompt: a imagem de IA usa a fala
      ...(v === 'ia' && !c.prompt.trim() ? { prompt: limparFala(c.texto) } : {}),
    });
  const setLeg = (patch: Partial<Projeto['legenda']>): void => mudar((x) => ({ ...x, legenda: { ...x.legenda, ...patch } }));
  const leg = estiloLegenda(p.legenda);
  const [pedidoIa, setPedidoIa] = useState('');
  const palavrasTotal = p.cenas.reduce((s, c) => s + limparFala(c.texto).split(/\s+/).filter(Boolean).length, 0);
  const falaEstimada = palavrasTotal / 2.5 + p.cenas.reduce((s, c) => s + partesDaFala(c.texto).reduce((t, x) => t + x.pausa, 0), 0);

  async function revisarTudo(): Promise<void> {
    const falas = await ocupar('roteiro', 'texto', () => chamar<string[]>('roteiro.reescrever', p, pedidoIa));
    if (!falas) return;
    mudar((x) => ({ ...x, cenas: x.cenas.map((c, i) => ({ ...c, texto: falas[i] ?? c.texto })) }));
    avisar('Roteiro revisado. As vozes das cenas que mudaram precisam ser refeitas ("Gerar o que falta").', 'ok');
  }

  async function reescreverCena(c: Cena, i: number): Promise<void> {
    const falas = await ocupar(c.id, 'texto', () => chamar<string[]>('roteiro.reescrever', p, pedidoIa, i));
    if (falas?.[0]) mudarCena(c.id, { texto: falas[0] });
  }

  async function promptMelhor(c: Cena): Promise<void> {
    const novo = await ocupar(c.id, 'prompt', () => chamar<string>('cena.melhorarPrompt', p, c));
    if (novo) mudarCena(c.id, { prompt: novo });
  }

  /** Insere um marcador na fala onde está o cursor (ex.: [pausa]). */
  function inserirNaFala(c: Cena, marca: string): void {
    const el = campoFala.current;
    const ini = el?.selectionStart ?? c.texto.length;
    const fim = el?.selectionEnd ?? ini;
    const sel = c.texto.slice(ini, fim);
    const novo = marca === '*' ? `${c.texto.slice(0, ini)}*${sel || 'palavra'}*${c.texto.slice(fim)}` : `${c.texto.slice(0, ini).trimEnd()} ${marca} ${c.texto.slice(fim).trimStart()}`.trim();
    mudarCena(c.id, { texto: novo });
    requestAnimationFrame(() => el?.focus());
  }

  async function deixarFluido(): Promise<void> {
    mudar((x) => ({ ...x, respiro: x.respiro ?? 0.12, transicaoSeg: x.transicaoSeg ?? 0.3, cenas: x.cenas.map((c) => ({ ...c, transicao: c.transicao === 'corte' || c.transicao === 'fade' ? 'dissolver' : c.transicao })) }));
    avisar('Transições suaves ligadas. Refazendo as vozes sem os silêncios do começo e do fim…', 'info');
    await gerarTudo(true);
  }

  function selecionar(c: Cena): void {
    setSelId(c.id);
    setTempo(ini[p.cenas.indexOf(c)] + 0.01);
    setPainel('cena');
  }

  async function ocupar<T>(id: string, rotulo: string, fn: () => Promise<T>): Promise<T | undefined> {
    setOcupadas((o) => ({ ...o, [id]: rotulo }));
    try {
      return await tentar(fn);
    } finally {
      setOcupadas((o) => {
        const n = { ...o };
        delete n[id];
        return n;
      });
    }
  }

  const gerarImagem = (c: Cena): Promise<unknown> =>
    ocupar(c.id, 'imagem', async () => {
      const patch = await chamar<Partial<Cena>>('cena.imagem', pRef.current, c);
      mudarCena(c.id, patch);
      return true; // sem isto o lote achava que toda cena tinha dado erro
    });

  const gerarVoz = (c: Cena): Promise<unknown> =>
    ocupar(c.id, 'voz', async () => {
      const patch = await chamar<Partial<Cena>>('cena.voz', pRef.current, c);
      mudarCena(c.id, { ...patch, vozDe: c.texto });
      return true;
    });

  const animar = (c: Cena): Promise<unknown> =>
    ocupar(c.id, 'animar', async () => {
      const patch = await chamar<Partial<Cena>>('cena.animar', pRef.current, c);
      mudarCena(c.id, patch);
      return true;
    });

  /** Anima (com IA no PC) todas as cenas que têm imagem e ainda não têm clipe. Devolve quantas falharam. */
  async function animarPendentes(): Promise<number> {
    const ids = pRef.current.cenas.filter(precisaAnimar).map((c) => c.id);
    if (!ids.length) return 0;
    cancelarLote.current = false;
    let erros = 0;
    let seguidos = 0;
    const inicio = Date.now();
    for (let k = 0; k < ids.length; k++) {
      if (cancelarLote.current) break;
      const c = pRef.current.cenas.find((x) => x.id === ids[k]);
      if (!c || !precisaAnimar(c)) continue;
      const media = k ? (Date.now() - inicio) / k / 1000 : 0;
      const resta = media ? ` · falta ~${Math.ceil((media * (ids.length - k)) / 60)} min` : k === 0 ? ' · a 1ª demora mais (carrega o modelo)' : '';
      setLote({ etapa: `🎬 Animando as cenas com IA no seu PC${resta}`, atual: k, total: ids.length });
      if ((await animar(c)) === undefined) {
        erros++;
        if (++seguidos >= 2) break;
      } else seguidos = 0;
    }
    setLote(null);
    return erros;
  }

  // quando a instalação termina, anima sozinho o que estiver pendente
  const iaAntes = useRef(ia?.instalado);
  useEffect(() => {
    if (ia && iaAntes.current === false && ia.instalado && !lote) {
      avisar('Animação instalada! Animando as cenas agora.', 'ok');
      void animarPendentes();
    }
    if (ia) iaAntes.current = ia.instalado;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ia?.instalado]);

  /** Junta nas cenas atuais só as cenas que voltaram do "distribuir lances". */
  function aplicarLances(novas: Cena[], ids?: string[]): Cena[] {
    const mapa = new Map(novas.filter((c) => (c.visual === 'lance' || c.visual === 'foto') && (!ids || ids.includes(c.id))).map((c) => [c.id, c]));
    // só os campos de mídia: o resto da cena (fala, voz, edições feitas enquanto esperava) fica como está agora
    const juntar = (lista: Cena[]): Cena[] => lista.map((c) => (mapa.has(c.id) ? { ...c, ...camposDeMidia(mapa.get(c.id)!) } : c));
    mudar((x) => ({ ...x, cenas: juntar(x.cenas) }));
    return juntar(pRef.current.cenas);
  }

  const gerarCard = (c: Cena, proj: Projeto = pRef.current): Promise<unknown> =>
    ocupar(c.id, 'card', async () => {
      const patch = await chamar<Partial<Cena>>('cena.card', proj, c);
      mudarCena(c.id, patch);
      return true;
    });

  const trocarLance = (c: Cena): Promise<unknown> =>
    ocupar(c.id, 'lance', async () => {
      const nova = await chamar<Cena>('lances.trocar', pRef.current, c.id);
      mudarCena(c.id, camposDeMidia(nova));
      return true;
    });

  async function gerarTudo(soVozes = false): Promise<void> {
    let atuais = pRef.current.cenas;
    const projetoId = pRef.current.id;
    if (!soVozes) {
      // 1) lances e fotos do jogador (precisam vir antes dos cards, que usam a foto de fundo)
      const semLance = atuais.filter((c) => (c.visual === 'lance' || c.visual === 'foto') && !c.midia);
      if (semLance.length && (pRef.current.lances ?? []).length) {
        setLote({ etapa: 'Escolhendo os melhores lances', atual: 0, total: 1 });
        const ids = semLance.map((c) => c.id);
        const novas = await tentar(() => chamar<Cena[]>('lances.distribuir', pRef.current, ids));
        if (pRef.current.id !== projetoId) return setLote(null);
        if (novas) atuais = aplicarLances(novas, ids);
        setLote(null);
        const sem = atuais.filter((c) => ids.includes(c.id) && !c.midia).length;
        if (sem) avisar(`${sem} cena(s) ficaram sem lance (não sobrou trecho livre). Baixe mais um vídeo na aba ⚽ Lances.`, 'info');
      } else if (semLance.length) {
        avisar(`${semLance.length} cena(s) pedem lances do jogador. Abra a aba "⚽ Lances", baixe 1 ou 2 vídeos e clique em "Gerar o que falta" de novo.`, 'info');
        setPainel('lances');
      }
    }
    const proj = { ...pRef.current, cenas: atuais };
    const pend = atuais.flatMap((c) => [
      ...(!soVozes && !c.midia && c.visual !== 'lance' && c.visual !== 'foto' ? [{ c, tipo: c.visual === 'card' && c.card ? ('card' as const) : ('imagem' as const) }] : []),
      ...(c.texto.trim() && (soVozes || !c.audio || c.vozDe !== c.texto) ? [{ c, tipo: 'voz' as const }] : []),
    ]);
    if (!pend.length) {
      if (soVozes) return avisar('Todas as cenas já têm voz.', 'ok');
      return animarObrigatorio('Todas as cenas já têm imagem e voz.');
    }
    cancelarLote.current = false;
    const lento = config.provedorImagem === 'pollinations' && !config.chaves.pollinations;
    let erros = 0;
    let seguidos = 0;
    for (let k = 0; k < pend.length; k++) {
      if (cancelarLote.current || pRef.current.id !== projetoId) break;
      const tipo = pend[k].tipo;
      const etapa = tipo === 'imagem' ? (lento ? 'Gerando imagens (grátis: 1 a cada 45 s)' : 'Gerando imagens') : tipo === 'card' ? 'Montando os cards' : 'Gerando vozes';
      setLote({ etapa, atual: k, total: pend.length });
      const r = await (tipo === 'imagem' ? gerarImagem(pend[k].c) : tipo === 'card' ? gerarCard(pend[k].c, proj) : gerarVoz(pend[k].c));
      if (r === undefined) {
        erros++;
        seguidos++;
      } else seguidos = 0;
      if (seguidos >= 3) {
        avisar('Parei depois de 3 erros seguidos. O motivo está no aviso acima. Confira as chaves ou tente mais tarde.', 'erro');
        break;
      }
    }
    setLote(null);
    if (erros) {
      if (seguidos < 3) avisar(`${erros} item(ns) falharam. Clique em "Gerar o que falta" de novo para tentar só os que faltam.`, 'erro');
      return;
    }
    await animarObrigatorio('Imagens e vozes prontas.');
  }

  /** Animação é obrigatória: anima o que falta ou pede para instalar. */
  async function animarObrigatorio(prefixo: string): Promise<void> {
    if (!pRef.current.cenas.some(precisaAnimar)) return avisar(`${prefixo} Todas as cenas já estão animadas. Dê play para ver.`, 'ok');
    if (!iaPronta) {
      if (ia?.instalando) return avisar(`${prefixo} A animação está instalando; as cenas serão animadas quando terminar.`, 'info');
      if (ia && !ia.compativel) return avisar(`${prefixo} Sua placa não aguenta animação com IA: o vídeo usa os movimentos de câmera.`, 'info');
      await pedirInstalacao(ia, avisar);
      return;
    }
    if (cancelarLote.current) return;
    const falhas = await animarPendentes();
    const ainda = pRef.current.cenas.filter(precisaAnimar).length;
    if (!ainda) avisar(`${prefixo} Todas as cenas foram animadas. Dê play para ver.`, 'ok');
    else if (falhas) avisar(`${ainda} cena(s) não foram animadas e vão usar o movimento de câmera. Clique em "Gerar o que falta" para tentar de novo.`, 'erro');
  }

  // ---------- estilos de animação ----------
  const previa = (e: EstiloImagem): Promise<unknown> =>
    ocupar(`previa-${e.nome}`, 'prévia', async () => {
      const arq = await chamar<string>('estilo.previa', p, sel, e.prompt);
      mudar((x) => ({ ...x, previasEstilo: { ...x.previasEstilo, [e.nome]: arq } }));
      return true;
    });

  async function previaDeTodos(): Promise<void> {
    const pend = ESTILOS_IMAGEM.filter((e) => e.animacao && !p.previasEstilo?.[e.nome]);
    if (!pend.length) return avisar('Os 10 estilos já têm prévia. Use "Refazer prévia" em um deles para gerar de novo.', 'ok');
    cancelarLote.current = false;
    const lento = config.provedorImagem === 'pollinations' && !config.chaves.pollinations;
    let seguidos = 0;
    for (let k = 0; k < pend.length; k++) {
      if (cancelarLote.current) break;
      setLote({ etapa: lento ? 'Prévias dos estilos (grátis: 1 a cada 45 s)' : 'Prévias dos estilos', atual: k, total: pend.length });
      seguidos = (await previa(pend[k])) === undefined ? seguidos + 1 : 0;
      if (seguidos >= 3) break;
    }
    setLote(null);
    if (!seguidos) avisar('Prévias prontas. Clique no estilo que mais gostou para usar.', 'ok');
  }

  async function refazerImagens(): Promise<void> {
    const alvo = p.cenas.filter((c) => c.midiaTipo !== 'video');
    if (!alvo.length) return avisar('Não há cenas com imagem para refazer.', 'info');
    if (!confirm(`Refazer as imagens de ${alvo.length} cena(s) com o estilo escolhido? As imagens atuais serão trocadas.`)) return;
    cancelarLote.current = false;
    let seguidos = 0;
    for (let k = 0; k < alvo.length; k++) {
      if (cancelarLote.current) break;
      setLote({ etapa: 'Refazendo imagens no novo estilo', atual: k, total: alvo.length });
      seguidos = (await gerarImagem(alvo[k])) === undefined ? seguidos + 1 : 0;
      if (seguidos >= 3) break;
    }
    setLote(null);
    if (!seguidos) avisar('Imagens refeitas no novo estilo.', 'ok');
  }

  async function importar(c: Cena): Promise<void> {
    const r = await tentar(() => chamar<{ arquivo: string; tipo: string; duracao?: number } | null>('importar', p, 'midia'));
    if (!r) return;
    mudarCena(c.id, { midia: r.arquivo, midiaTipo: r.tipo === 'video' ? 'video' : 'imagem', inicioVideo: undefined, fimVideo: undefined, ...(r.duracao && !c.audio ? { duracao: Math.round(r.duracao * 10) / 10 } : {}) });
  }

  async function importarMusica(): Promise<void> {
    const r = await tentar(() => chamar<{ arquivo: string } | null>('importar', p, 'audio'));
    if (r) set('musica', r.arquivo);
  }

  function novaCena(depoisDe = idxSel): void {
    const c: Cena = { id: novoId(), texto: '', prompt: '', duracao: 4, movimento: 'zoom-in', transicao: 'dissolver' };
    mudar((x) => {
      const cenas = [...x.cenas];
      cenas.splice(depoisDe + 1, 0, c);
      return { ...x, cenas };
    });
    setSelId(c.id);
    setPainel('cena');
  }

  function duplicar(c: Cena): void {
    const nova = { ...c, id: novoId() };
    mudar((x) => {
      const cenas = [...x.cenas];
      cenas.splice(x.cenas.indexOf(x.cenas.find((y) => y.id === c.id)!) + 1, 0, nova);
      return { ...x, cenas };
    });
    setSelId(nova.id);
  }

  function dividir(c: Cena): void {
    const [a, b] = dividirTexto(c.texto);
    const metade = Math.max(1, Math.round((c.duracao / 2) * 10) / 10);
    const base = { ...c, audio: undefined, palavras: undefined, vozDe: undefined, duracao: metade };
    const c1 = { ...base, texto: a };
    const c2 = { ...base, id: novoId(), texto: b };
    mudar((x) => ({ ...x, cenas: x.cenas.flatMap((y) => (y.id === c.id ? [c1, c2] : [y])) }));
    avisar('Cena dividida. Gere a voz das duas partes.', 'info');
  }

  function mover(c: Cena, d: -1 | 1): void {
    mudar((x) => {
      const i = x.cenas.findIndex((y) => y.id === c.id);
      const j = i + d;
      if (j < 0 || j >= x.cenas.length) return x;
      const cenas = [...x.cenas];
      [cenas[i], cenas[j]] = [cenas[j], cenas[i]];
      return { ...x, cenas };
    });
  }

  function apagar(c: Cena): void {
    if (!confirm('Apagar esta cena?')) return;
    const i = p.cenas.indexOf(c);
    mudar((x) => ({ ...x, cenas: x.cenas.filter((y) => y.id !== c.id) }));
    setSelId(p.cenas[i + 1]?.id ?? p.cenas[i - 1]?.id ?? null);
  }

  function soltar(destino: number): void {
    const origem = arrastando.current;
    arrastando.current = null;
    if (origem === null || origem === destino) return;
    mudar((x) => {
      const cenas = [...x.cenas];
      const [c] = cenas.splice(origem, 1);
      cenas.splice(destino, 0, c);
      return { ...x, cenas };
    });
  }

  async function exportarVideo(): Promise<void> {
    setTocando(false);
    // animação obrigatória: antes de exportar, anima o que falta (se não der, usa o movimento de câmera)
    if (pRef.current.cenas.some(precisaAnimar)) {
      if (iaPronta) {
        await animarPendentes();
        if (cancelarLote.current) return;
        const ainda = pRef.current.cenas.filter(precisaAnimar).length;
        if (ainda) avisar(`${ainda} cena(s) não animaram e vão com movimento de câmera.`, 'info');
      } else if (ia?.compativel && !ia.instalando) {
        if (await pedirInstalacao(ia, avisar)) return;
        if (!confirm('Exportar agora sem animação (só com movimentos de câmera)?')) return;
      }
    }
    setExportando({ etapa: 'Preparando', atual: 0, total: p.cenas.length + 1 });
    const r = await tentar(() => chamar<Exportacao>('exportar', p));
    setExportando(null);
    if (!r) return;
    mudar((x) => ({ ...x, exportacoes: [r, ...x.exportacoes].slice(0, 20) }));
    avisar(`Vídeo pronto: ${seg(r.duracao)} · ${r.tamanhoMB} MB`, 'ok');
    void chamar('mostrarNaPasta', r.arquivo);
  }

  const semAnimar = p.cenas.filter(precisaAnimar).length;
  const faltam = p.cenas.filter((c) => !c.midia && !((c.visual === 'lance' || c.visual === 'foto') && !(p.lances ?? []).length)).length + p.cenas.filter((c) => c.texto.trim() && (!c.audio || c.vozDe !== c.texto)).length + (ia?.compativel ? semAnimar : 0);
  const larg = (c: Cena): number => Math.max(74, c.duracao * zoom);
  const posAgulha = (() => {
    if (!p.cenas.length) return 0;
    const { i, local } = cenaNoTempo(p.cenas, tempo);
    let x = 0;
    for (let k = 0; k < i; k++) x += larg(p.cenas[k]) + 4;
    return x + (local / p.cenas[i].duracao) * larg(p.cenas[i]);
  })();

  return (
    <div className={`edit ${painel === 'roteiro' ? 'largo' : ''}`}>
      {editarLance && (
        <EditorLance
          p={p}
          cenaId={editarLance}
          aoMudar={mudarCena}
          aoTrocarCena={(id) => {
            setEditarLance(id);
            setSelId(id);
          }}
          aoFechar={() => setEditarLance(null)}
        />
      )}
      <div className="edit-barra">
        <button className="btn" onClick={() => novaCena()}>
          ＋ Cena
        </button>
        <button className="btn" disabled={!!lote || !p.cenas.length} onClick={() => void gerarTudo()} title="Gera as imagens, as vozes e as animações que estão faltando">
          ✨ Gerar o que falta {faltam > 0 && <span className="tag">{faltam}</span>}
        </button>
        {lote && (
          <>
            <div className="barra-prog">
              <div style={{ width: `${(lote.atual / lote.total) * 100}%` }} />
            </div>
            <span className="fraco">
              {lote.etapa} {lote.atual + 1}/{lote.total}
            </span>
            <button className="btn peq" onClick={() => (cancelarLote.current = true)}>
              Parar
            </button>
          </>
        )}
        {ia?.compativel && !ia.instalado && !lote && (
          <button className="btn" onClick={() => void pedirInstalacao(ia, avisar)} title="Animação com IA no seu PC: toda cena ganha movimento de verdade">
            {ia.instalando ? `🎬 Instalando animação ${Math.round((ia.fracao ?? 0) * 100)}%` : '🎬 Instalar animação (obrigatória)'}
          </button>
        )}
        <div className="espaco" />
        <select style={{ width: 150 }} value={p.formato} onChange={(e) => set('formato', e.target.value as Formato)} title="Formato do vídeo">
          <option value="9:16">9:16 vertical</option>
          <option value="16:9">16:9 horizontal</option>
          <option value="1:1">1:1 quadrado</option>
        </select>
        <span className="fraco">Duração {seg(total)}</span>
        {exportando ? (
          <>
            <div className="barra-prog">
              <div style={{ width: `${(exportando.atual / exportando.total) * 100}%` }} />
            </div>
            <span className="fraco">{exportando.etapa}</span>
          </>
        ) : (
          <button className="btn prim" disabled={!p.cenas.length} onClick={() => void exportarVideo()}>
            ⬇ Exportar vídeo
          </button>
        )}
      </div>

      <div className="edit-centro">
        <div style={{ flex: 1, minHeight: 0, width: '100%', display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
          <Player projeto={p} tempo={tempo} tocando={tocando} />
        </div>
        <div className="controles">
          <button className="btn" onClick={() => setTocando(!tocando)} disabled={!p.cenas.length}>
            {tocando ? '⏸' : '▶'}
          </button>
          <input type="range" min={0} max={Math.max(0.1, total)} step={0.05} value={tempo} onChange={(e) => (setTocando(false), setTempo(Number(e.target.value)))} />
          <span className="fraco" style={{ width: 80, textAlign: 'right' }}>
            {seg(tempo)} / {seg(total)}
          </span>
        </div>
      </div>

      <div className="edit-lado">
        <div className="lado-abas">
          {(
            [
              ['roteiro', '📝 Roteiro'],
              ['cena', 'Cena'],
              ['voz', 'Voz'],
              ['legenda', 'Legenda'],
              ['visual', 'Visual'],
              ['musica', 'Música'],
              ['lances', '⚽ Lances'],
            ] as Array<[Painel, string]>
          ).map(([id, r]) => (
            <button key={id} className={painel === id ? 'ativa' : ''} onClick={() => setPainel(id)}>
              {r}
            </button>
          ))}
        </div>
        <div className="lado-corpo">
          {painel === 'cena' &&
            (sel ? (
              <>
                <div className="linha" style={{ marginBottom: 10 }}>
                  <b>Cena {idxSel + 1}</b>
                  <div className="espaco" />
                  <button className="btn peq" onClick={() => mover(sel, -1)} disabled={idxSel === 0} title="Mover para a esquerda">
                    ←
                  </button>
                  <button className="btn peq" onClick={() => mover(sel, 1)} disabled={idxSel === p.cenas.length - 1} title="Mover para a direita">
                    →
                  </button>
                  <button className="btn peq" onClick={() => duplicar(sel)} title="Duplicar">
                    ⧉
                  </button>
                  <button className="btn peq" onClick={() => dividir(sel)} title="Dividir em duas">
                    ✂
                  </button>
                  <button className="btn peq perigo" onClick={() => apagar(sel)} title="Apagar">
                    🗑
                  </button>
                </div>
                <label className="campo">
                  <span>Fala do locutor</span>
                  <textarea ref={campoFala} rows={4} value={sel.texto} onChange={(e) => mudarCena(sel.id, { texto: e.target.value })} />
                </label>
                <div className="linha wrap" style={{ gap: 4, marginTop: -6, marginBottom: 6 }}>
                  <button className="btn peq" title="Pausa dramática de 0,7 s (vira silêncio de verdade na voz)" onClick={() => inserirNaFala(sel, '[pausa]')}>
                    + pausa
                  </button>
                  <button className="btn peq" title="Pausa curta de 0,35 s" onClick={() => inserirNaFala(sel, '[pausa curta]')}>
                    + pausa curta
                  </button>
                  <button className="btn peq" title="Pausa longa de 1,2 s" onClick={() => inserirNaFala(sel, '[pausa longa]')}>
                    + pausa longa
                  </button>
                  <button className="btn peq" title="Selecione uma palavra e clique: ela fica com cor de destaque na legenda" onClick={() => inserirNaFala(sel, '*')}>
                    ★ destacar
                  </button>
                </div>
                <div className="dica">
                  <b>[pausa]</b> vira um silêncio real na narração. <b>*palavra*</b> fica com a cor de palavra-chave na legenda.
                </div>
                {sel.audio && sel.vozDe !== undefined && sel.vozDe !== sel.texto && <div className="aviso">A fala mudou. Gere a voz de novo.</div>}
                <div className="linha wrap" style={{ marginBottom: 12 }}>
                  <button className="btn" disabled={!!ocupadas[sel.id] || !sel.texto.trim()} onClick={() => void gerarVoz(sel)}>
                    {ocupadas[sel.id] === 'voz' ? '⏳ Gerando…' : sel.audio ? '🎙 Refazer voz' : '🎙 Gerar voz'}
                  </button>
                  {sel.midiaTipo === 'video' && (
                    <button className="btn" disabled={!!ocupadas[sel.id] || !config.chaves.groq} title={config.chaves.groq ? 'Usa o áudio do vídeo como fala e legenda' : 'Precisa da chave do Groq'} onClick={() => void ocupar(sel.id, 'transcrever', async () => mudarCena(sel.id, await chamar<Partial<Cena>>('cena.transcrever', sel)))}>
                      📝 Transcrever vídeo
                    </button>
                  )}
                </div>
                <label className="campo">
                  <span>Visual da cena</span>
                  <select value={sel.visual ?? 'ia'} onChange={(e) => mudarVisual(sel, e.target.value as Visual)}>
                    {VISUAIS.map(([v, r]) => (
                      <option key={v} value={v}>
                        {r}
                      </option>
                    ))}
                  </select>
                </label>
                {(sel.visual ?? 'ia') === 'ia' && (
                  <>
                    <label className="campo">
                      <span>Prompt da imagem (o estilo da aba Visual é somado)</span>
                      <textarea rows={4} value={sel.prompt} onChange={(e) => mudarCena(sel.id, { prompt: e.target.value })} />
                    </label>
                    <div className="linha wrap" style={{ marginBottom: 12 }}>
                      <button className="btn" disabled={!!ocupadas[sel.id]} onClick={() => void gerarImagem(sel)}>
                        {ocupadas[sel.id] === 'imagem' ? '⏳ Gerando…' : sel.midia ? '🎨 Outra imagem' : '🎨 Gerar imagem'}
                      </button>
                      <button className="btn" onClick={() => void importar(sel)}>
                        📁 Importar foto/vídeo
                      </button>
                    </div>
                  </>
                )}
                {(sel.visual === 'lance' || sel.visual === 'foto') && (
                  <>
                    <div className="dica">
                      {sel.visual === 'lance' ? 'Trecho de jogo' : 'Close do jogador'}
                      {sel.prompt ? `: ${sel.prompt}` : ''}. {!(p.lances ?? []).length && 'Baixe os vídeos na aba ⚽ Lances.'}
                    </div>
                    <div className="linha wrap" style={{ marginBottom: 12 }}>
                      {sel.visual === 'lance' && (
                        <button className="btn" disabled={!!ocupadas[sel.id] || !(p.lances ?? []).length} onClick={() => void trocarLance(sel)}>
                          {ocupadas[sel.id] === 'lance' ? '⏳ Trocando…' : sel.midia ? '🔄 Trocar lance' : '⚽ Pegar um lance'}
                        </button>
                      )}
                      {sel.visual === 'foto' && (
                        <button
                          className="btn"
                          disabled={!!ocupadas[sel.id] || !(p.lances ?? []).length}
                          onClick={() => void ocupar(sel.id, 'lance', async () => aplicarLances(await chamar<Cena[]>('lances.distribuir', { ...pRef.current, cenas: pRef.current.cenas.map((c) => (c.id === sel.id ? { ...c, midia: undefined } : c)) }, [sel.id]), [sel.id]))}
                        >
                          {ocupadas[sel.id] === 'lance' ? '⏳ Escolhendo…' : '📸 Outra foto dos lances'}
                        </button>
                      )}
                      <button className="btn" onClick={() => void importar(sel)}>
                        📁 Importar foto/vídeo
                      </button>
                    </div>
                    {sel.visual === 'lance' && sel.midiaTipo !== 'video' && !!(p.lances ?? []).length && (
                      <button className="btn prim" style={{ marginBottom: 12, width: '100%' }} onClick={() => setEditarLance(sel.id)}>
                        ✂️ Escolher lance (vídeo inteiro)
                      </button>
                    )}
                  </>
                )}
                {sel.midiaTipo === 'video' && (
                  <>
                    {/* qualquer vídeo da cena (lance baixado ou importado): escolher o pedaço que entra, quadro a quadro */}
                    <button className="btn prim" style={{ marginBottom: 6, width: '100%' }} onClick={() => setEditarLance(sel.id)}>
                      ✂️ Escolher o trecho do vídeo (quadro a quadro)
                    </button>
                    <div className="dica" style={{ marginBottom: 12 }}>
                      {(() => {
                        const t = trechoVideo(sel);
                        const fim = t.fim ?? t.inicio + sel.duracao;
                        return `Entra do ${t.inicio.toFixed(2)} s ao ${fim.toFixed(2)} s do vídeo${t.lento > 1.001 ? ` (câmera lenta ${(1 / t.lento).toFixed(2).replace('.', ',')}×)` : ''}.`;
                      })()}
                    </div>
                    <label className="campo">
                      <span>Enquadramento</span>
                      <select value={sel.enquadramento ?? 'preencher'} onChange={(e) => mudarCena(sel.id, { enquadramento: e.target.value as Cena['enquadramento'] })}>
                        <option value="faixa">Vídeo inteiro com fundo desfocado (o desfoque aparece no vídeo exportado)</option>
                        <option value="preencher">Preencher a tela (corta as laterais)</option>
                      </select>
                    </label>
                  </>
                )}
                {sel.visual === 'card' && <EditorCard c={sel} ocupado={!!ocupadas[sel.id]} aoMudar={(card) => mudarCena(sel.id, { card })} aoGerar={() => void gerarCard(sel)} />}
                {sel.midiaTipo !== 'video' && (sel.visual ?? 'ia') === 'ia' && (
                  <>
                    <label className="campo">
                      <span>🎬 O que se mexe na cena (animação com IA, em inglês)</span>
                      <textarea
                        rows={2}
                        value={sel.acao ?? ''}
                        placeholder="ex.: the man slowly turns his head and smiles, candle flame flickers"
                        onChange={(e) => mudarCena(sel.id, { acao: e.target.value })}
                      />
                    </label>
                    <div className="linha wrap" style={{ marginBottom: 12 }}>
                      <span className="fraco">{animacaoValida(sel) ? '✅ Cena animada' : sel.midia ? '⏳ Ainda sem animação' : 'Gere a imagem primeiro'}</span>
                      <button
                        className="btn"
                        disabled={!!ocupadas[sel.id] || !sel.midia}
                        onClick={() => void (iaPronta ? animar(sel) : pedirInstalacao(ia, avisar))}
                        title="Gera um clipe animado a partir da imagem, com IA na sua placa de vídeo"
                      >
                        {ocupadas[sel.id] === 'animar' ? '⏳ Animando…' : animacaoValida(sel) ? '🎬 Animar de novo' : '🎬 Animar agora'}
                      </button>
                    </div>
                  </>
                )}
                <div className="grade2">
                  <label className="campo">
                    <span>Duração (s)</span>
                    <input type="number" min={0.5} step={0.1} value={sel.duracao} onChange={(e) => mudarCena(sel.id, { duracao: Math.max(0.5, Number(e.target.value) || 0.5) })} />
                  </label>
                  <label className="campo">
                    <span>Movimento</span>
                    <select value={sel.movimento} onChange={(e) => mudarCena(sel.id, { movimento: e.target.value as Movimento })}>
                      {MOVIMENTOS.map(([v, r]) => (
                        <option key={v} value={v}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="campo">
                    <span>Entrada da cena</span>
                    <select value={sel.transicao} onChange={(e) => mudarCena(sel.id, { transicao: e.target.value as Transicao })}>
                      {TRANSICOES.map(([v, r]) => (
                        <option key={v} value={v}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="campo">
                    <span>
                      Carimbo (data/local){' '}
                      {p.semCarimbo ? (
                        <a href="#" onClick={(e) => (e.preventDefault(), mudar((x) => ({ ...x, semCarimbo: false })))}>
                          (escondido em todas · mostrar)
                        </a>
                      ) : (
                        <a href="#" onClick={(e) => (e.preventDefault(), mudar((x) => ({ ...x, semCarimbo: true })))}>
                          (esconder em todas)
                        </a>
                      )}
                    </span>
                    <input type="text" value={sel.carimbo ?? ''} placeholder="vazio = sem carimbo nesta cena" onChange={(e) => mudarCena(sel.id, { carimbo: e.target.value })} />
                  </label>
                </div>
                {sel.midiaTipo === 'video' && (
                  <label className="campo">
                    <span>Som original do vídeo: {Math.round((sel.volumeVideo ?? 0) * 100)}% (deixe 0% se o vídeo não tiver som)</span>
                    <input type="range" min={0} max={1} step={0.05} value={sel.volumeVideo ?? 0} onChange={(e) => mudarCena(sel.id, { volumeVideo: Number(e.target.value) })} />
                  </label>
                )}
                {sel.audio && (
                  <button className="btn peq" onClick={() => mudarCena(sel.id, { audio: undefined, palavras: undefined, vozDe: undefined })}>
                    Remover voz desta cena
                  </button>
                )}
              </>
            ) : (
              <p className="fraco">Escolha uma cena na linha do tempo ou crie no Chat.</p>
            ))}

          {painel === 'lances' && <PainelLances aoDistribuir={(cenas) => void aplicarLances(cenas)} />}

          {painel === 'voz' && (
            <>
              <p className="fraco">
                Provedor: <b>{config.provedorVoz === 'elevenlabs' ? 'ElevenLabs' : config.provedorVoz === 'voicestudio' ? 'VoiceStudio (no seu PC)' : 'Edge TTS (grátis, ilimitado)'}</b>. Troque na aba Chaves.
              </p>
              {config.provedorVoz === 'edge' && (
                <label className="campo">
                  <span>Locutor</span>
                  <select value={p.voz} onChange={(e) => set('voz', e.target.value)}>
                    {VOZES_PT.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.nome}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="campo">
                <span>Velocidade: {p.velocidade > 0 ? '+' : ''}{p.velocidade}%</span>
                <input type="range" min={-40} max={40} step={1} value={p.velocidade} onChange={(e) => set('velocidade', Number(e.target.value))} />
              </label>
              <label className="campo">
                <span>Tom: {p.tom > 0 ? '+' : ''}{p.tom} Hz</span>
                <input type="range" min={-20} max={20} step={1} value={p.tom} onChange={(e) => set('tom', Number(e.target.value))} />
              </label>
              <button className="btn" disabled={!!lote || !p.cenas.length} onClick={() => void gerarTudo(true)}>
                🎙 Refazer todas as vozes
              </button>
              <p className="fraco">A duração de cada cena se ajusta sozinha ao tamanho da fala. O silêncio que a voz traz no começo e no fim é cortado, para a troca de cena ficar fluida.</p>
            </>
          )}

          {painel === 'legenda' && (
            <>
              <label className="linha" style={{ marginBottom: 10 }}>
                <input type="checkbox" checked={leg.ativa} onChange={(e) => setLeg({ ativa: e.target.checked })} /> Mostrar legenda palavra por palavra
              </label>
              <label className="linha" style={{ marginBottom: 10 }}>
                <input type="checkbox" checked={!p.semCarimbo} onChange={(e) => mudar((x) => ({ ...x, semCarimbo: !e.target.checked }))} /> Mostrar carimbo de data/local (ex.: "10 DEZ 2026 · SÃO PAULO")
              </label>
              <div className="fraco" style={{ marginBottom: 6 }}>
                Estilos prontos
              </div>
              <div className="preset-leg">
                {PRESETS_LEGENDA.map((pr) => {
                  const e = estiloLegenda({ ...p.legenda, ...pr.estilo });
                  return (
                    <button
                      key={pr.nome}
                      onClick={() => setLeg(pr.estilo)}
                      style={{ fontFamily: e.fonte, color: e.cor, textShadow: `0 1px 2px ${e.contorno}`, textTransform: e.maiusculas ? 'uppercase' : 'none', background: e.fundo === 'caixa' ? e.corFundo : undefined }}
                    >
                      {pr.nome.split(' ')[0]}{' '}
                      <span style={{ color: e.destaque, background: e.fundo === 'caixaPalavra' ? e.corFundo : undefined, padding: '0 3px', borderRadius: 3 }}>{pr.nome.split(' ').slice(1).join(' ') || 'aqui'}</span>
                    </button>
                  );
                })}
              </div>
              <label className="campo">
                <span>Fonte</span>
                <select value={leg.fonte} onChange={(e) => setLeg({ fonte: e.target.value })}>
                  {[...new Set([leg.fonte, ...FONTES])].map((f) => (
                    <option key={f} value={f} style={{ fontFamily: f }}>
                      {f}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grade2">
                <label className="campo">
                  <span>Tamanho: {leg.tamanho}</span>
                  <input type="range" min={30} max={160} value={leg.tamanho} onChange={(e) => setLeg({ tamanho: Number(e.target.value) })} />
                </label>
                <label className="campo">
                  <span>Palavras por vez: {leg.palavrasPorLinha}</span>
                  <input type="range" min={1} max={8} value={leg.palavrasPorLinha} onChange={(e) => setLeg({ palavrasPorLinha: Number(e.target.value) })} />
                </label>
              </div>
              <label className="campo">
                <span>Altura na tela: {Math.round(leg.altura)}%</span>
                <input type="range" min={8} max={92} value={leg.altura} onChange={(e) => setLeg({ altura: Number(e.target.value) })} />
              </label>
              <div className="linha" style={{ gap: 4, marginTop: -6, marginBottom: 10 }}>
                <button className="btn peq" onClick={() => setLeg({ altura: 18, posicao: 'cima' })}>
                  Em cima
                </button>
                <button className="btn peq" onClick={() => setLeg({ altura: 50, posicao: 'meio' })}>
                  No meio
                </button>
                <button className="btn peq" onClick={() => setLeg({ altura: 78, posicao: 'baixo' })}>
                  Embaixo
                </button>
              </div>
              <div className="grade2">
                <label className="campo">
                  <span>Cor do texto</span>
                  <input type="color" value={leg.cor} onChange={(e) => setLeg({ cor: e.target.value })} />
                </label>
                <label className="campo">
                  <span>Palavra falada</span>
                  <input type="color" value={leg.destaque} onChange={(e) => setLeg({ destaque: e.target.value })} />
                </label>
                <label className="campo">
                  <span>Palavras-chave *assim*</span>
                  <input type="color" value={leg.corChave} onChange={(e) => setLeg({ corChave: e.target.value })} />
                </label>
                <label className="campo">
                  <span>Contorno</span>
                  <input type="color" value={leg.contorno} onChange={(e) => setLeg({ contorno: e.target.value })} />
                </label>
                <label className="campo">
                  <span>Espessura: {leg.espessura}</span>
                  <input type="range" min={0} max={12} value={leg.espessura} onChange={(e) => setLeg({ espessura: Number(e.target.value) })} />
                </label>
                <label className="campo">
                  <span>Sombra: {leg.sombra}</span>
                  <input type="range" min={0} max={10} value={leg.sombra} onChange={(e) => setLeg({ sombra: Number(e.target.value) })} />
                </label>
                <label className="campo">
                  <span>Fundo</span>
                  <select value={leg.fundo} onChange={(e) => setLeg({ fundo: e.target.value as typeof leg.fundo })}>
                    <option value="nenhum">Sem fundo</option>
                    <option value="caixa">Faixa atrás da frase</option>
                    <option value="caixaPalavra">Caixa na palavra falada</option>
                  </select>
                </label>
                <label className="campo">
                  <span>Cor do fundo</span>
                  <input type="color" value={leg.corFundo} disabled={leg.fundo === 'nenhum'} onChange={(e) => setLeg({ corFundo: e.target.value })} />
                </label>
                <label className="campo">
                  <span>Opacidade do fundo: {Math.round(leg.opacidadeFundo * 100)}%</span>
                  <input type="range" min={0.1} max={1} step={0.05} value={leg.opacidadeFundo} disabled={leg.fundo === 'nenhum'} onChange={(e) => setLeg({ opacidadeFundo: Number(e.target.value) })} />
                </label>
                <label className="campo">
                  <span>Animação da palavra</span>
                  <select value={leg.animacao} onChange={(e) => setLeg({ animacao: e.target.value as typeof leg.animacao })}>
                    <option value="pop">Pop (cresce)</option>
                    <option value="pulo">Pulo (encolhe)</option>
                    <option value="nenhuma">Nenhuma</option>
                  </select>
                </label>
                <label className="campo">
                  <span>Zoom da palavra falada: {leg.escalaDestaque}%</span>
                  <input type="range" min={100} max={140} value={leg.escalaDestaque} onChange={(e) => setLeg({ escalaDestaque: Number(e.target.value) })} />
                </label>
                <label className="campo">
                  <span>Espaço entre letras: {leg.espacoLetras}</span>
                  <input type="range" min={-2} max={10} value={leg.espacoLetras} onChange={(e) => setLeg({ espacoLetras: Number(e.target.value) })} />
                </label>
              </div>
              <label className="linha">
                <input type="checkbox" checked={leg.maiusculas} onChange={(e) => setLeg({ maiusculas: e.target.checked })} /> LETRAS MAIÚSCULAS
              </label>
              <label className="linha">
                <input type="checkbox" checked={leg.revelar} onChange={(e) => setLeg({ revelar: e.target.checked })} /> Revelar palavra por palavra (a próxima só aparece quando é falada)
              </label>
            </>
          )}

          {painel === 'visual' && (
            <>
              <div className="campo">
                <span>Estilo de animação das imagens</span>
                <div className="fraco" style={{ margin: '2px 0 8px' }}>
                  Clique num estilo para usar. &ldquo;Prévia&rdquo; gera {sel ? `a cena ${idxSel + 1}` : 'uma cena de exemplo'} nesse estilo, sempre com a mesma semente, para comparar.
                </div>
                {[
                  ['10 estilos de animação', ESTILOS_IMAGEM.filter((e) => e.animacao)],
                  ['Outros estilos', ESTILOS_IMAGEM.filter((e) => !e.animacao)],
                ].map(([titulo, lista]) => (
                  <div key={titulo as string}>
                    <div className="fraco" style={{ margin: '8px 0 6px', fontWeight: 600 }}>
                      {titulo as string}
                    </div>
                    <div className="estilos">
                      {(lista as EstiloImagem[]).map((e) => {
                        const prev = p.previasEstilo?.[e.nome];
                        const ativo = estiloDoTexto(p.estiloVisual)?.nome === e.nome;
                        const gerando = !!ocupadas[`previa-${e.nome}`];
                        return (
                          <div key={e.nome} className={`estilo ${ativo ? 'ativa' : ''}`} title={e.dica} onClick={() => set('estiloVisual', e.prompt)}>
                            <div
                              className="estilo-img"
                              style={{
                                aspectRatio: p.formato === '9:16' ? '9 / 16' : p.formato === '1:1' ? '1 / 1' : '16 / 9',
                                ...(prev ? { backgroundImage: `url("${urlMidia(prev)}")` } : { background: `linear-gradient(135deg, ${e.cores[0]}, ${e.cores[1]})` }),
                              }}
                            >
                              {!prev && <span className="estilo-emoji">{e.emoji}</span>}
                              {gerando && <div className="estilo-gerando">⏳ gerando…</div>}
                              {ativo && <div className="estilo-check">✓ em uso</div>}
                            </div>
                            <div className="estilo-nome">{e.nome}</div>
                            <button className="btn peq" disabled={gerando || !!lote} onClick={(ev) => (ev.stopPropagation(), void previa(e))}>
                              👁 {prev ? 'Refazer prévia' : 'Prévia'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
                <div className="grade2" style={{ margin: '10px 0' }}>
                  <button className="btn" disabled={!!lote} onClick={() => void previaDeTodos()} title="Gera uma prévia de cada um dos 10 estilos de animação">
                    👁 Prévia dos 10
                  </button>
                  <button className="btn" disabled={!!lote || !p.cenas.length} onClick={() => void refazerImagens()} title="Gera de novo a imagem de todas as cenas no estilo em uso">
                    🔁 Refazer imagens no estilo
                  </button>
                </div>
                <span className="fraco">Texto do estilo (somado a todos os prompts, pode editar)</span>
                <textarea rows={3} value={p.estiloVisual} onChange={(e) => set('estiloVisual', e.target.value)} />
              </div>
              <label className="campo">
                <span>Filtro de cor</span>
                <select value={p.filtro} onChange={(e) => set('filtro', e.target.value as Filtro)}>
                  {FILTROS.map(([v, r]) => (
                    <option key={v} value={v}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>
              <label className="campo">
                <span>Granulado de filme: {p.grao}</span>
                <input type="range" min={0} max={30} value={p.grao} onChange={(e) => set('grao', Number(e.target.value))} />
              </label>
              <label className="linha" style={{ marginBottom: 12 }}>
                <input type="checkbox" checked={p.vinheta} onChange={(e) => set('vinheta', e.target.checked)} /> Vinheta (bordas escuras)
              </label>
              <hr />
              <div className="fraco" style={{ marginBottom: 6 }}>
                Aplicar em todas as cenas
              </div>
              <div className="grade2">
                <select defaultValue="" onChange={(e) => e.target.value && mudar((x) => ({ ...x, cenas: x.cenas.map((c) => ({ ...c, movimento: e.target.value as Movimento })) }))}>
                  <option value="">Movimento…</option>
                  {MOVIMENTOS.map(([v, r]) => (
                    <option key={v} value={v}>
                      {r}
                    </option>
                  ))}
                </select>
                <select defaultValue="" onChange={(e) => e.target.value && mudar((x) => ({ ...x, cenas: x.cenas.map((c) => ({ ...c, transicao: e.target.value as Transicao })) }))}>
                  <option value="">Entrada…</option>
                  {TRANSICOES.map(([v, r]) => (
                    <option key={v} value={v}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <button className="btn" style={{ marginTop: 10 }} onClick={() => mudar((x) => ({ ...x, cenas: x.cenas.map((c, i) => ({ ...c, movimento: (['zoom-in', 'pan-dir', 'zoom-out', 'pan-esq', 'sobe', 'tremor'] as Movimento[])[i % 6] })) }))}>
                🎲 Variar movimentos
              </button>
              <hr />
              <div className="fraco" style={{ marginBottom: 6 }}>
                Ritmo entre as cenas
              </div>
              <label className="campo">
                <span>Duração das transições: {(p.transicaoSeg ?? 0.3).toFixed(2)} s</span>
                <input type="range" min={0.1} max={1} step={0.05} value={p.transicaoSeg ?? 0.3} onChange={(e) => set('transicaoSeg', Number(e.target.value))} />
              </label>
              <label className="campo">
                <span>Respiro depois de cada fala: {(p.respiro ?? 0.12).toFixed(2)} s (vale ao gerar a voz)</span>
                <input type="range" min={0} max={0.8} step={0.02} value={p.respiro ?? 0.12} onChange={(e) => set('respiro', Number(e.target.value))} />
              </label>
              <button className="btn prim" disabled={!!lote || !p.cenas.length} onClick={() => void deixarFluido()} title="Liga transições suaves e refaz as vozes cortando os silêncios">
                ⚡ Deixar o vídeo fluido
              </button>
              <p className="fraco">Liga a transição "Dissolver" onde era corte seco e refaz as vozes sem o silêncio do começo e do fim (as vozes do Edge são grátis).</p>
            </>
          )}

          {painel === 'musica' && (
            <>
              {p.musica ? (
                <p>
                  🎵 {p.musica.split(/[\\/]/).pop()}{' '}
                  <button className="btn peq" onClick={() => set('musica', undefined)}>
                    Remover
                  </button>
                </p>
              ) : (
                <p className="fraco">Sem música de fundo.</p>
              )}
              <button className="btn" onClick={() => void importarMusica()} style={{ marginBottom: 12 }}>
                📁 Escolher música
              </button>
              <label className="campo">
                <span>Volume: {Math.round(p.volumeMusica * 100)}%</span>
                <input type="range" min={0} max={1} step={0.01} value={p.volumeMusica} onChange={(e) => set('volumeMusica', Number(e.target.value))} />
              </label>
              <label className="linha">
                <input type="checkbox" checked={p.abaixarMusicaNaFala} onChange={(e) => set('abaixarMusicaNaFala', e.target.checked)} /> Abaixar a música quando o locutor fala
              </label>
              <p className="fraco">
                Músicas grátis sem direitos autorais:{' '}
                <a href="#" onClick={(e) => (e.preventDefault(), void chamar('abrirLink', 'https://pixabay.com/music/'))}>
                  Pixabay Music
                </a>{' '}
                e{' '}
                <a href="#" onClick={(e) => (e.preventDefault(), void chamar('abrirLink', 'https://www.youtube.com/audiolibrary'))}>
                  Biblioteca de Áudio do YouTube
                </a>
                . O volume final é normalizado para −14 LUFS (padrão das redes).
              </p>
            </>
          )}

          {painel === 'roteiro' && (
            <>
              <div className="rot-total">
                <div className="linha wrap" style={{ marginBottom: 6 }}>
                  <b>Roteiro</b>
                  <span className="fraco">
                    {p.cenas.length} cenas · {palavrasTotal} palavras · ~{Math.round(falaEstimada)} s de fala
                  </span>
                </div>
                <div className="linha" style={{ gap: 6 }}>
                  <input type="text" style={{ flex: 1 }} value={pedidoIa} placeholder="Pedido para a IA (ex.: mais suspense no ato 2)" onChange={(e) => setPedidoIa(e.target.value)} />
                  <button className="btn prim" disabled={!!ocupadas.roteiro || !p.cenas.length} onClick={() => void revisarTudo()}>
                    {ocupadas.roteiro ? '⏳' : '✨'} Revisar tudo
                  </button>
                </div>
                <div className="chips" style={{ marginTop: 6, marginBottom: 0 }}>
                  {['Gancho mais forte', 'Mais suspense', 'Mais pausas dramáticas', 'Encurtar 20%', 'Linguagem mais simples'].map((x) => (
                    <button key={x} className={`chip ${pedidoIa === x ? 'ativa' : ''}`} onClick={() => setPedidoIa(x)}>
                      {x}
                    </button>
                  ))}
                </div>
              </div>
              {p.cenas.map((c, i) => (
                <div key={c.id} className={`rot-cena ${c.id === selId ? 'sel' : ''}`} onClick={() => setSelId(c.id)}>
                  <div className="rot-cab">
                    <b>{i + 1}</b>
                    <input type="text" value={c.parte ?? ''} placeholder="PARTE" onChange={(e) => mudarCena(c.id, { parte: e.target.value.toUpperCase() })} />
                    <span className="rot-info">{c.duracao.toFixed(1)} s</span>
                    {c.audio && c.vozDe !== undefined && c.vozDe !== c.texto && <span className="rot-info" style={{ color: 'var(--acento)' }}>voz desatualizada</span>}
                    <div className="espaco" />
                    <button className="btn peq" title="Reescrever só esta fala com a IA (usa o pedido de cima)" disabled={!!ocupadas[c.id]} onClick={(e) => (e.stopPropagation(), void reescreverCena(c, i))}>
                      {ocupadas[c.id] === 'texto' ? '⏳' : '✨'} Reescrever
                    </button>
                    <button className="btn peq" title="Tocar a partir desta cena" onClick={(e) => (e.stopPropagation(), selecionar(c), setPainel('roteiro'))}>
                      ▶
                    </button>
                  </div>
                  <textarea rows={3} value={c.texto} placeholder="Fala do locutor. Use [pausa] e *palavra-chave*." onChange={(e) => mudarCena(c.id, { texto: e.target.value })} />
                  <div className="linha" style={{ gap: 6, marginTop: 4 }}>
                    <textarea rows={2} style={{ flex: 1, fontSize: 12, minHeight: 36 }} value={c.prompt} placeholder="Prompt da imagem (inglês)" onChange={(e) => mudarCena(c.id, { prompt: e.target.value })} />
                    <button className="btn peq" title="A IA escreve um prompt de imagem melhor para esta fala" disabled={!!ocupadas[c.id]} onClick={(e) => (e.stopPropagation(), void promptMelhor(c))}>
                      {ocupadas[c.id] === 'prompt' ? '⏳' : '🎨'} Melhorar
                    </button>
                  </div>
                </div>
              ))}
              <button className="btn" onClick={() => novaCena(p.cenas.length - 1)}>
                ＋ Cena no fim
              </button>
              <hr />
              <details>
                <summary className="fraco">Roteiro original, skills e prompts</summary>
                <label className="campo" style={{ marginTop: 8 }}>
                  <span>Roteiro em texto corrido</span>
                  <textarea rows={6} value={p.roteiro} onChange={(e) => set('roteiro', e.target.value)} />
                </label>
                <label className="campo">
                  <span>Skills necessárias (uma por linha)</span>
                  <textarea rows={5} value={p.skills.join('\n')} onChange={(e) => set('skills', e.target.value.split('\n'))} />
                </label>
              </details>
              <button
                className="btn"
                onClick={() =>
                  void navigator.clipboard
                    .writeText(p.cenas.map((c, i) => `Cena ${i + 1}${c.parte ? ` · ${c.parte}` : ''} (${c.duracao}s)\nFala: ${c.texto}\nPrompt: ${[c.prompt, p.estiloVisual].filter(Boolean).join(', ')}`).join('\n\n'))
                    .then(() => avisar('Roteiro e prompts copiados.', 'ok'))
                }
              >
                📋 Copiar roteiro e prompts
              </button>
              <hr />
              <div className="fraco" style={{ marginBottom: 6 }}>
                Vídeos exportados
              </div>
              {p.exportacoes.length ? (
                p.exportacoes.map((x) => (
                  <div key={x.arquivo + x.em} className="linha" style={{ marginBottom: 6 }}>
                    <span style={{ flex: 1, fontSize: 12 }}>
                      {new Date(x.em).toLocaleString('pt-BR')} · {seg(x.duracao)} · {x.tamanhoMB} MB
                    </span>
                    <button className="btn peq" onClick={() => void chamar('abrirArquivo', x.arquivo)}>
                      ▶
                    </button>
                    <button className="btn peq" onClick={() => void chamar('mostrarNaPasta', x.arquivo)}>
                      📂
                    </button>
                  </div>
                ))
              ) : (
                <p className="fraco">Nenhum ainda.</p>
              )}
              {p.exportacoes.length > 0 && (
                <button className="btn prim" onClick={() => irPara('postar')}>
                  🚀 Ir para Postar
                </button>
              )}
            </>
          )}
        </div>
      </div>

      <div className="timeline">
        <div className="linha" style={{ marginBottom: 6 }}>
          <span className="fraco">Linha do tempo · arraste para reordenar · espaço = play</span>
          <div className="espaco" />
          <span className="fraco">Zoom</span>
          <input type="range" min={12} max={90} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} style={{ width: 120 }} />
        </div>
        <div style={{ position: 'relative' }}>
          <div className="trilha">
            {p.cenas.map((c, i) => (
              <div
                key={c.id}
                className={`clip ${c.id === selId ? 'sel' : ''}`}
                style={{ width: larg(c) }}
                draggable
                onDragStart={() => (arrastando.current = i)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => soltar(i)}
                onClick={() => selecionar(c)}
                title={c.texto}
              >
                {c.midia && (c.midiaTipo === 'video' ? <video key={`${c.midia}@${c.inicioVideo ?? 0}`} src={`${urlMidia(c.midia)}#t=${(c.inicioVideo ?? 0) + 0.5}`} muted preload="metadata" onDoubleClick={() => cenaDeLance(c) && setEditarLance(c.id)} /> : <img src={urlMidia(c.midia)} alt="" />)}
                <span className="falta">
                  {ocupadas[c.id] ? '⏳' : ''}
                  {!c.midia ? '🖼' : ''}
                  {animacaoValida(c) ? '🎬' : ''}
                  {c.texto.trim() && !c.audio ? '🎙' : ''}
                </span>
                <div className="info">
                  <span>{i + 1}</span>
                  <span>{c.duracao.toFixed(1)}s</span>
                </div>
              </div>
            ))}
            <button className="btn" style={{ minWidth: 60 }} onClick={() => novaCena(p.cenas.length - 1)} title="Nova cena no fim">
              ＋
            </button>
          </div>
          {p.cenas.length > 0 && <div className="agulha" style={{ left: posAgulha }} />}
          {p.musica && (
            <div className="trilha-musica" style={{ width: p.cenas.reduce((s, c) => s + larg(c) + 4, 0) }}>
              🎵 música {Math.round(p.volumeMusica * 100)}%
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Edita o texto de um card (manchete, números ou frase) e gera a arte. */
function EditorCard({ c, ocupado, aoMudar, aoGerar }: { c: Cena; ocupado: boolean; aoMudar: (card: Card) => void; aoGerar: () => void }): React.JSX.Element {
  const card: Card = c.card ?? { tipo: 'frase', titulo: '', linhas: [] };
  const set = (patch: Partial<Card>): void => aoMudar({ ...card, ...patch });
  return (
    <>
      <div className="grade2">
        <label className="campo">
          <span>Tipo de card</span>
          <select value={card.tipo} onChange={(e) => set({ tipo: e.target.value as Card['tipo'] })}>
            <option value="manchete">📰 Manchete (notícia + fonte)</option>
            <option value="numeros">📊 Números (estatísticas)</option>
            <option value="frase">💬 Frase de impacto</option>
          </select>
        </label>
        <label className="campo">
          <span>Selo</span>
          <select value={card.selo ?? ''} onChange={(e) => set({ selo: e.target.value || undefined })}>
            {['', 'RUMOR', 'OFICIAL', 'URGENTE', 'EXCLUSIVO', 'BOMBA'].map((x) => (
              <option key={x} value={x}>
                {x || 'Sem selo'}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="campo">
        <span>{card.tipo === 'numeros' ? 'Nome do jogador' : card.tipo === 'manchete' ? 'Manchete' : 'Frase'}</span>
        <input type="text" value={card.titulo} onChange={(e) => set({ titulo: e.target.value })} />
      </label>
      <label className="campo">
        <span>{card.tipo === 'numeros' ? 'Números (um por linha, ex.: 20 JOGOS)' : 'Linhas de apoio (uma por linha)'}</span>
        <textarea rows={3} value={card.linhas.join('\n')} onChange={(e) => set({ linhas: e.target.value.split('\n').slice(0, 5) })} />
      </label>
      <div className="grade2">
        <label className="campo">
          <span>Fonte (quem deu)</span>
          <input type="text" value={card.fonte ?? ''} placeholder="ex.: ge.globo" onChange={(e) => set({ fonte: e.target.value || undefined })} />
        </label>
        <label className="campo">
          <span>Cor</span>
          <input type="color" value={card.cor ?? '#E11D48'} onChange={(e) => set({ cor: e.target.value })} />
        </label>
      </div>
      <div className="linha wrap" style={{ marginBottom: 12 }}>
        <button className="btn" disabled={ocupado || !card.titulo.trim()} onClick={aoGerar}>
          {ocupado ? '⏳ Montando…' : c.midia ? '🪧 Refazer card' : '🪧 Gerar card'}
        </button>
      </div>
    </>
  );
}
