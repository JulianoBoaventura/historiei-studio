import type React from 'react';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Config, Projeto, Resumo } from '../../shared/types';
import { aoAtualizar, chamar } from './api';
import { Chat } from './tabs/Chat';
import { Edicao } from './tabs/Edicao';
import { Postar } from './tabs/Postar';
import { Chaves } from './tabs/Chaves';

type Aba = 'chat' | 'edicao' | 'postar' | 'chaves';
type Toast = { id: number; tipo: 'ok' | 'erro' | 'info'; texto: string };

interface Ctx {
  projeto: Projeto;
  mudar: (fn: (p: Projeto) => Projeto) => void;
  config: Config;
  setConfig: (c: Config) => void;
  avisar: (texto: string, tipo?: Toast['tipo']) => void;
  irPara: (a: Aba) => void;
  /** executa uma ação mostrando o erro em aviso */
  tentar: <T>(fn: () => Promise<T>) => Promise<T | undefined>;
}
const Contexto = createContext<Ctx>(null as unknown as Ctx);
export const useApp = (): Ctx => useContext(Contexto);

export function App(): React.JSX.Element {
  const [aba, setAba] = useState<Aba>('chat');
  const [projeto, setProjeto] = useState<Projeto | null>(null);
  const [lista, setLista] = useState<Resumo[]>([]);
  const [config, setConfig] = useState<Config | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [atualizacao, setAtualizacao] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const atual = useRef<Projeto | null>(null);

  const avisar = useCallback((texto: string, tipo: Toast['tipo'] = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, tipo, texto }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tipo === 'erro' ? 9000 : 4500);
  }, []);

  const tentar = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
      try {
        return await fn();
      } catch (e) {
        avisar(e instanceof Error ? e.message : String(e), 'erro');
        return undefined;
      }
    },
    [avisar],
  );

  const recarregarLista = useCallback(async () => setLista(await chamar<Resumo[]>('projetos.listar')), []);

  useEffect(() => {
    void (async () => {
      setConfig(await chamar<Config>('config.ler'));
      const l = await chamar<Resumo[]>('projetos.listar');
      setLista(l);
      const p = l[0] ? await chamar<Projeto>('projetos.abrir', l[0].id) : await chamar<Projeto>('projetos.criar', 'Meu primeiro vídeo');
      atual.current = p;
      setProjeto(p);
      if (!l[0]) void recarregarLista();
      const cfg = await chamar<Config>('config.ler');
      if (!cfg.chaves.claude && !cfg.chaves.gemini && !cfg.chaves.groq && !cfg.chaves.extra) setAba('chaves');
    })();
    return aoAtualizar((d) => setAtualizacao(d.versao));
  }, [recarregarLista]);

  const mudar = useCallback((fn: (p: Projeto) => Projeto) => {
    if (!atual.current) return;
    const novo = fn(atual.current);
    atual.current = novo;
    setProjeto(novo);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = undefined;
      void chamar('projetos.salvar', atual.current).then(() => recarregarLista());
    }, 600);
  }, [recarregarLista]);

  /** Salva já a edição pendente (antes de trocar ou apagar projeto, para não perder nem salvar no projeto errado). */
  async function salvarPendente(): Promise<void> {
    if (!timer.current) return;
    clearTimeout(timer.current);
    timer.current = undefined;
    if (atual.current) await chamar('projetos.salvar', atual.current).catch(() => undefined);
  }

  async function trocar(id: string): Promise<void> {
    await salvarPendente();
    if (id === '__novo') {
      const p = await chamar<Projeto>('projetos.criar', 'Novo vídeo');
      atual.current = p;
      setProjeto(p);
      setAba('chat');
    } else {
      const p = await chamar<Projeto>('projetos.abrir', id);
      atual.current = p;
      setProjeto(p);
    }
    void recarregarLista();
  }

  async function apagar(): Promise<void> {
    if (!projeto || !confirm(`Apagar o projeto "${projeto.nome}"? Os vídeos exportados continuam na pasta de vídeos.`)) return;
    // descarta a gravação pendente: senão ela recriaria o projeto apagado
    clearTimeout(timer.current);
    timer.current = undefined;
    await chamar('projetos.apagar', projeto.id);
    const l = await chamar<Resumo[]>('projetos.listar');
    setLista(l);
    const p = l[0] ? await chamar<Projeto>('projetos.abrir', l[0].id) : await chamar<Projeto>('projetos.criar', 'Novo vídeo');
    atual.current = p;
    setProjeto(p);
    void recarregarLista();
  }

  if (!projeto || !config) return <div className="vazio">Carregando…</div>;

  const abas: Array<[Aba, string]> = [
    ['chat', '💬 Chat'],
    ['edicao', '🎬 Edição'],
    ['postar', '🚀 Postar'],
    ['chaves', '🔑 Chaves'],
  ];

  return (
    <Contexto.Provider value={{ projeto, mudar, config, setConfig, avisar, irPara: setAba, tentar }}>
      <div className="app">
        <div>
          {atualizacao && (
            <div className="banner">
              ✨ Versão {atualizacao} baixada.
              <button className="btn peq prim" onClick={() => void chamar('atualizar')}>
                Reiniciar e atualizar
              </button>
            </div>
          )}
          <div className="topo">
            <div className="logo">
              HISTORIEI <span>Studio</span>
            </div>
            <nav className="abas">
              {abas.map(([id, rotulo]) => (
                <button key={id} className={`aba ${aba === id ? 'ativa' : ''}`} onClick={() => setAba(id)}>
                  {rotulo}
                </button>
              ))}
            </nav>
            <div className="espaco" />
            <input
              type="text"
              style={{ width: 200 }}
              value={projeto.nome}
              title="Nome do vídeo"
              onChange={(e) => mudar((p) => ({ ...p, nome: e.target.value }))}
            />
            <select style={{ width: 190 }} value={projeto.id} onChange={(e) => void trocar(e.target.value)} title="Trocar de projeto">
              {lista.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nome} ({r.cenas} cenas)
                </option>
              ))}
              {!lista.some((r) => r.id === projeto.id) && <option value={projeto.id}>{projeto.nome}</option>}
              <option value="__novo">➕ Novo vídeo…</option>
            </select>
            <button className="btn peq perigo" onClick={() => void apagar()} title="Apagar este projeto">
              🗑
            </button>
          </div>
        </div>
        <main className="conteudo">
          {aba === 'chat' && <Chat />}
          {aba === 'edicao' && <Edicao />}
          {aba === 'postar' && <Postar />}
          {aba === 'chaves' && <Chaves />}
        </main>
      </div>
      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.tipo}`}>
            {t.texto}
          </div>
        ))}
      </div>
    </Contexto.Provider>
  );
}
