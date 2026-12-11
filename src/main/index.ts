import { app, BrowserWindow, dialog, ipcMain, net, protocol, shell } from 'electron';
import { join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import electronUpdater from 'electron-updater';
import type { Cena, Config, ContaZernio, Lance, MensagemChat, NomeChave, Projeto, TipoVideo, VideoBusca } from '../shared/types';
import * as store from './store';
import * as ai from './ai';
import * as media from './media';
import * as zernio from './zernio';
import { exportar } from './render';
import { temGpu, versaoFfmpeg } from './ffmpeg';
import * as animacao from './animacao';
import * as cortes from './cortes';
import * as cards from './cards';

protocol.registerSchemesAsPrivileged([{ scheme: 'midia', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, bypassCSP: true } }]);

let janela: BrowserWindow | null = null;
const enviar = (canal: string, dados: unknown): void => janela?.webContents.send(canal, dados);

function criarJanela(): void {
  janela = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 640,
    backgroundColor: '#0f1115',
    title: 'HISTORIEI Studio',
    icon: join(__dirname, '../../resources/icon.png'),
    autoHideMenuBar: true,
    webPreferences: { preload: join(__dirname, '../preload/index.js'), contextIsolation: true, sandbox: false },
  });
  janela.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  if (process.env.ELECTRON_RENDERER_URL) void janela.loadURL(process.env.ELECTRON_RENDERER_URL);
  else void janela.loadFile(join(__dirname, '../renderer/index.html'));
}

/** Só serve arquivos de dentro das pastas do app (projetos e vídeos exportados). */
function permitido(caminho: string): boolean {
  const alvo = resolve(caminho);
  return [app.getPath('userData'), store.lerConfig().pastaSaida].some((base) => alvo.startsWith(resolve(base) + sep));
}

// Métodos chamados pela interface: api.chamar('nome', ...args)
type Metodo = (...args: any[]) => unknown;
const metodos: Record<string, Metodo> = {
  // configuração e chaves
  'config.ler': () => store.lerConfig(),
  'config.salvar': (c: Partial<Config>) => store.salvarConfig(c),
  'chave.salvar': (nome: NomeChave, valor: string) => {
    store.salvarChave(nome, valor);
    // colou a chave do Claude: ele vira a IA principal do chat (as grátis ficam de reserva)
    if (nome === 'claude' && valor.trim()) store.salvarConfig({ provedorTexto: 'claude' });
    return store.lerConfig();
  },
  testar: async (qual: string) => {
    if (qual === 'texto') return ai.testarTexto();
    if (qual === 'claude' || qual === 'gemini' || qual === 'groq' || qual === 'extra') return ai.testarTexto(qual);
    if (qual === 'youtube') return `YouTube OK: ${(await ai.metricasYoutube('curiosidades', 7)).length} vídeos encontrados.`;
    if (qual === 'ia') {
      await animacao.iniciar();
      const st = await animacao.status();
      return `ComfyUI ligado e pronto na ${st.placa}. As cenas já podem ser animadas.`;
    }
    if (qual === 'voz') return media.testarVoz();
    if (qual === 'zernio') return `Zernio OK: ${(await zernio.contas()).length} conta(s) conectada(s).`;
    if (qual === 'ffmpeg') {
      const v = await versaoFfmpeg();
      if (!v) throw new Error('FFmpeg não encontrado. Instale com "winget install Gyan.FFmpeg" e reabra o app.');
      return `${v.slice(0, 40)} · placa de vídeo NVIDIA: ${(await temGpu()) ? 'sim' : 'não'}`;
    }
    throw new Error('Teste desconhecido.');
  },
  // projetos
  'projetos.listar': () => store.listarProjetos(),
  'projetos.criar': (nome: string) => store.novoProjeto(nome),
  'projetos.abrir': (id: string) => store.abrirProjeto(id),
  'projetos.salvar': (p: Projeto) => store.salvarProjeto(p),
  'projetos.apagar': (id: string) => store.apagarProjeto(id),
  // chat
  'chat.metricas': (nicho: string, dias: number, curtos: boolean) => ai.metricasYoutube(nicho, dias, curtos),
  'chat.enviar': (historico: MensagemChat[], texto: string, metricas: [], tipo?: TipoVideo, novoAssunto?: boolean) => ai.conversar(historico, texto, metricas, tipo, novoAssunto),
  'chat.plano': (historico: MensagemChat[], tipo?: TipoVideo) => ai.gerarPlano(historico, tipo),
  'roteiro.reescrever': (p: Projeto, pedido: string, indice?: number) => ai.reescrever(p, pedido, indice),
  'cena.melhorarPrompt': (p: Projeto, c: Cena) => ai.melhorarPrompt(p, c),
  // cenas
  'cena.imagem': async (p: Projeto, c: Cena): Promise<Partial<Cena>> => ({ midia: await media.gerarImagem(p, c), midiaTipo: 'imagem' }),
  'cena.voz': (p: Projeto, c: Cena) => media.gerarVoz(p, c),
  // animação com IA no PC (LTX-Video no ComfyUI)
  'ia.status': () => animacao.status(),
  'ia.instalar': () => {
    // roda em segundo plano; o progresso chega pelo canal "ia"
    void animacao.instalar().catch(() => undefined);
    return animacao.status();
  },
  'ia.desinstalar': () => animacao.desinstalar(),
  'ia.iniciar': () => animacao.iniciar(),
  'ia.pasta': () => shell.openPath(animacao.pastaIa()),
  'cena.animar': (p: Projeto, c: Cena) => animacao.animarCena(p, c),
  'estilo.previa': (p: Projeto, c: Cena | null, estilo: string) => media.previaEstilo(p, c, estilo),
  'cena.transcrever': async (c: Cena): Promise<Partial<Cena>> => {
    if (!c.midia) throw new Error('A cena não tem vídeo.');
    const r = await media.transcrever(c.midia);
    return { texto: r.texto, palavras: r.palavras, volumeVideo: 1 };
  },
  importar: async (p: Projeto, filtro: 'midia' | 'audio') => {
    const r = await dialog.showOpenDialog(janela!, {
      properties: ['openFile'],
      filters: filtro === 'audio' ? [{ name: 'Áudio', extensions: ['mp3', 'wav', 'm4a', 'ogg', 'aac', 'flac'] }] : [{ name: 'Imagem ou vídeo', extensions: ['jpg', 'jpeg', 'png', 'webp', 'mp4', 'mov', 'webm', 'mkv'] }],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    const imp = media.importarArquivo(p, r.filePaths[0]);
    if (imp.tipo === 'video') return { ...imp, duracao: await import('./ffmpeg').then((f) => f.duracaoMidia(imp.arquivo)) };
    return imp;
  },
  // vozes (ElevenLabs / VoiceStudio)
  'vozes.listar': (qual: 'elevenlabs' | 'voicestudio') => media.listarVozes(qual),
  'voz.testar': () => media.testarVoz(),
  // cortes de jogador
  'lances.buscar': (consulta: string) => cortes.buscarVideos(consulta),
  'lances.baixar': (p: Projeto, v: VideoBusca) => cortes.baixarLance(p, v),
  'lances.apagar': (p: Projeto, l: Lance) => cortes.apagarLance(p, l),
  'lances.distribuir': (p: Projeto, so?: string[]) => cortes.distribuirLances(p, so),
  'lances.trocar': (p: Projeto, cenaId: string) => cortes.trocarLance(p, cenaId),
  // cards e thumbnail
  'cena.card': (p: Projeto, c: Cena) => cards.gerarCard(p, c),
  'thumbnail.gerar': (p: Projeto, texto: string, selo?: string, cor?: string, foto?: string) => cards.gerarThumbnail(p, texto, selo, cor, foto),
  // exportar
  exportar: async (p: Projeto) => {
    await animacao.liberarMemoria();
    return exportar(p, (etapa, atual, total) => enviar('progresso', { etapa, atual, total }));
  },
  // Zernio
  'zernio.contas': () => zernio.contas(),
  'zernio.postar': (d: { arquivo: string; titulo: string; legenda: string; hashtags: string[]; contas: ContaZernio[]; agendarPara?: string }) => zernio.postar(d),
  'zernio.status': (id: string) => zernio.statusPost(id),
  // sistema
  abrirArquivo: (f: string) => shell.openPath(f),
  mostrarNaPasta: (f: string) => shell.showItemInFolder(f),
  abrirLink: (u: string) => (/^https:\/\//.test(u) ? shell.openExternal(u) : undefined),
  versao: () => app.getVersion(),
  atualizar: () => electronUpdater.autoUpdater.quitAndInstall(),
};

ipcMain.handle('chamar', async (_e, nome: string, args: unknown[]) => {
  const fn = Object.hasOwn(metodos, nome) ? metodos[nome] : undefined;
  if (!fn) return { erro: `Função desconhecida: ${nome}` };
  try {
    return { ok: await fn(...args) };
  } catch (e) {
    return { erro: e instanceof Error ? e.message : String(e) };
  }
});

function iniciarAtualizador(): void {
  if (!app.isPackaged) return;
  const { autoUpdater } = electronUpdater;
  autoUpdater.autoDownload = true;
  autoUpdater.on('update-downloaded', (info) => enviar('atualizacao', { versao: info.version }));
  autoUpdater.on('error', () => undefined); // sem versão publicada ou sem internet: tenta de novo depois
  const checar = (): void => void autoUpdater.checkForUpdates().catch(() => undefined);
  setTimeout(checar, 10_000);
  setInterval(checar, 4 * 3600_000);
}

app.whenReady().then(() => {
  protocol.handle('midia', (req) => {
    const caminho = decodeURIComponent(new URL(req.url).pathname.replace(/^\//, ''));
    if (!permitido(caminho)) return new Response('proibido', { status: 403 });
    return net.fetch(pathToFileURL(caminho).toString(), { headers: req.headers });
  });
  criarJanela();
  iniciarAtualizador();
  animacao.aoMudar((s) => enviar('ia', s));
  app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && criarJanela());
});

app.on('window-all-closed', () => process.platform !== 'darwin' && app.quit());
app.on('will-quit', () => void animacao.parar());
