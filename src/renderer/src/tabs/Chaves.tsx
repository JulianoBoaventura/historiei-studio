import type React from 'react';
import { useEffect, useState } from 'react';
import type { Config, NomeChave } from '../../../shared/types';
import { MODELO_GROQ_PADRAO } from '../../../shared/groq';
import { MODELOS_CLAUDE, MODELO_CLAUDE_PADRAO } from '../../../shared/claude';
import { chamar } from '../api';
import { useApp } from '../App';
import { pedirInstalacao, useIa } from '../ia';
import { TAMANHO_DOWNLOAD_GB } from '../../../shared/animacao';

interface Servico {
  chave: NomeChave;
  nome: string;
  para: string;
  gratis: string;
  link: string;
  teste?: string;
  opcional?: boolean;
}

const SERVICOS: Servico[] = [
  { chave: 'claude', nome: 'Claude (Anthropic)', para: 'Chat principal: pesquisa na web, ideias, roteiro e escolha dos lances', gratis: 'Pago por uso (créditos da sua conta). Quando estiver sem crédito, o app usa as IAs grátis', link: 'https://console.anthropic.com/settings/keys', teste: 'claude', opcional: true },
  { chave: 'gemini', nome: 'Google Gemini', para: 'Chat, pesquisa no Google e roteiro', gratis: 'Grátis com conta Google (limite diário generoso)', link: 'https://aistudio.google.com/apikey', teste: 'gemini' },
  { chave: 'groq', nome: 'Groq', para: 'Chat reserva e transcrição de vídeos (Whisper)', gratis: 'Grátis com limite por minuto', link: 'https://console.groq.com/keys', teste: 'groq', opcional: true },
  { chave: 'extra', nome: 'IA extra (FreeLLMAPI, OpenRouter...)', para: 'Mais uma reserva para o chat, compatível com OpenAI', gratis: 'FreeLLMAPI: grátis, roda no seu PC e junta várias IAs grátis', link: 'https://github.com/tashfeenahmed/freellmapi', teste: 'extra', opcional: true },
  { chave: 'youtube', nome: 'YouTube Data API', para: 'Métricas reais do que está em alta', gratis: 'Grátis: cerca de 100 pesquisas por dia', link: 'https://console.cloud.google.com/apis/library/youtube.googleapis.com', teste: 'youtube', opcional: true },
  { chave: 'zernio', nome: 'Zernio', para: 'Postar e agendar no TikTok, Instagram, YouTube', gratis: 'Conforme seu plano na Zernio', link: 'https://zernio.com', teste: 'zernio' },
  { chave: 'pollinations', nome: 'Pollinations', para: 'Imagens (modelo FLUX)', gratis: 'Sem chave: 1 imagem a cada 45 s. Com chave: sem fila', link: 'https://enter.pollinations.ai', opcional: true },
  { chave: 'cloudflare', nome: 'Cloudflare Workers AI', para: 'Imagens FLUX rápidas', gratis: 'Grátis: cerca de 100+ imagens por dia', link: 'https://dash.cloudflare.com/profile/api-tokens', opcional: true },
  { chave: 'fal', nome: 'fal.ai', para: 'Imagens pagas de alta qualidade (FLUX Pro e outros)', gratis: 'Pago por imagem (centavos de dólar cada)', link: 'https://fal.ai/dashboard/keys', opcional: true },
  { chave: 'elevenlabs', nome: 'ElevenLabs', para: 'Voz premium (opcional)', gratis: 'Grátis: 10 mil caracteres por mês, só com as vozes padrão ou as suas', link: 'https://elevenlabs.io/app/settings/api-keys', opcional: true },
  { chave: 'voicestudio', nome: 'VoiceStudio (no seu PC)', para: 'Voz grátis e clonada rodando no seu computador (API igual à da ElevenLabs)', gratis: 'Grátis. A chave só é preciso se você ligou senha no VoiceStudio', link: 'https://github.com/search?q=voicestudio&type=repositories', opcional: true },

];

export function Chaves(): React.JSX.Element {
  const { config, setConfig, tentar, avisar } = useApp();
  const [valores, setValores] = useState<Partial<Record<NomeChave, string>>>({});
  const [resultado, setResultado] = useState<Record<string, string>>({});
  const [versao, setVersao] = useState('');
  const [ia] = useIa();

  useEffect(() => {
    void chamar<string>('versao').then(setVersao);
  }, []);

  async function salvarCfg(c: Partial<Config>): Promise<void> {
    const n = await tentar(() => chamar<Config>('config.salvar', c));
    if (n) setConfig(n);
  }

  async function salvar(s: Servico, remover = false): Promise<void> {
    const n = await tentar(() => chamar<Config>('chave.salvar', s.chave, remover ? '' : (valores[s.chave] ?? '')));
    if (!n) return;
    setConfig(n);
    setValores((v) => ({ ...v, [s.chave]: '' }));
    avisar(remover ? `Chave do ${s.nome} removida.` : `Chave do ${s.nome} salva.`, 'ok');
  }

  async function testar(qual: string, rotulo: string): Promise<void> {
    setResultado((r) => ({ ...r, [rotulo]: '⏳ testando…' }));
    try {
      const msg = await chamar<string>('testar', qual);
      setResultado((r) => ({ ...r, [rotulo]: `✅ ${msg}` }));
    } catch (e) {
      setResultado((r) => ({ ...r, [rotulo]: `❌ ${e instanceof Error ? e.message : e}` }));
    }
  }

  const link = (u: string, t: string): React.JSX.Element => (
    <a href="#" onClick={(e) => (e.preventDefault(), void chamar('abrirLink', u))}>
      {t}
    </a>
  );

  return (
    <div className="pagina">
      <div className="pagina-interna">
        <div className="card">
          <h3 className="titulo">Como funciona</h3>
          <p style={{ margin: 0 }}>
            Para começar só precisa da chave grátis do <b>Gemini</b>. Com a chave do <b>Claude</b> (paga), o chat pesquisa melhor na web, escreve roteiros mais fortes e escolhe os lances
            olhando os vídeos; se faltar crédito, o app volta sozinho para as IAs grátis. Voz (Edge TTS) e imagens (Pollinations) já funcionam sem chave. As chaves ficam só neste
            computador, criptografadas pelo Windows, e nunca vão para o código nem para o GitHub.
          </p>
        </div>

        <div className="card">
          <div className="linha" style={{ marginBottom: 6 }}>
            <h3 className="titulo" style={{ margin: 0 }}>
              🎬 Animação com IA no seu PC
            </h3>
            <div className="espaco" />
            {ia?.instalado ? <span className="tag ok">✓ instalada</span> : <span className="tag">obrigatória</span>}
          </div>
          <p className="fraco" style={{ marginTop: 0 }}>
            Cada cena vira um clipe animado de verdade (personagens e cenário se mexendo), feito pela sua placa de vídeo com o modelo aberto LTX-Video. Grátis e sem
            limite. Se uma cena não conseguir animar, ela usa o movimento de câmera.
          </p>
          {ia && (
            <>
              <div className="fraco">
                Placa: <b>{ia.placa}</b>
                {ia.vramGB ? ` · ${ia.vramGB} GB` : ''} · {ia.compativel ? '✅ aguenta' : '❌ não aguenta (precisa de NVIDIA com 6 GB ou mais)'}
              </div>
              <div className="fraco" style={{ marginBottom: 8 }}>
                Pasta: {ia.pasta} · livre: {ia.espacoLivreGB} GB · download: ~{TAMANHO_DOWNLOAD_GB} GB
              </div>
              {ia.instalando && (
                <div className="linha" style={{ marginBottom: 8 }}>
                  <div className="barra-prog" style={{ flex: 1 }}>
                    <div style={{ width: `${Math.round((ia.fracao ?? 0) * 100)}%` }} />
                  </div>
                  <span className="fraco">
                    {ia.etapa} · {Math.round((ia.fracao ?? 0) * 100)}%
                  </span>
                </div>
              )}
              {ia.erro && !ia.instalando && <div className="aviso">{ia.erro}</div>}
              <div className="linha wrap">
                {!ia.instalado && (
                  <button className="btn prim" disabled={!ia.compativel || ia.instalando} onClick={() => void pedirInstalacao(ia, avisar)}>
                    {ia.instalando ? 'Instalando…' : ia.erro ? 'Continuar instalação' : 'Instalar'}
                  </button>
                )}
                {ia.instalado && (
                  <button className="btn peq" disabled={ia.servidor === 'iniciando'} onClick={() => void testar('ia', 'ia')}>
                    {ia.servidor === 'iniciando' ? 'Ligando…' : 'Testar'}
                  </button>
                )}
                {(ia.instalado || ia.erro) && (
                  <button className="btn peq" onClick={() => void chamar('ia.pasta')}>
                    Abrir pasta
                  </button>
                )}
                {ia.instalado && (
                  <button
                    className="btn peq perigo"
                    onClick={() => {
                      if (confirm('Apagar a animação com IA do PC (libera ~20 GB)? Os vídeos passam a usar só movimentos de câmera.'))
                        void tentar(() => chamar('ia.desinstalar')).then(() => avisar('Animação removida do PC.', 'ok'));
                    }}
                  >
                    Apagar do PC
                  </button>
                )}
              </div>
              {resultado.ia && <div style={{ marginTop: 6, fontSize: 12 }}>{resultado.ia}</div>}
            </>
          )}
        </div>

        <div className="chaves">
          {SERVICOS.map((s) => (
            <div key={s.chave} className="card">
              <div className="linha" style={{ marginBottom: 6 }}>
                <b>{s.nome}</b>
                {s.opcional && <span className="tag">opcional</span>}
                <div className="espaco" />
                {config.chaves[s.chave] ? <span className="tag ok">✓ salva</span> : <span className="tag">sem chave</span>}
              </div>
              <div className="fraco">{s.para}</div>
              <div className="fraco" style={{ marginBottom: 8 }}>
                {s.gratis} · {link(s.link, 'Pegar chave')}
              </div>
              <div className="linha">
                <input
                  type="password"
                  placeholder={config.chaves[s.chave] ? '•••••••• (cole para trocar)' : 'Cole a chave aqui'}
                  value={valores[s.chave] ?? ''}
                  onChange={(e) => setValores((v) => ({ ...v, [s.chave]: e.target.value }))}
                />
                <button className="btn" disabled={!valores[s.chave]?.trim()} onClick={() => void salvar(s)}>
                  Salvar
                </button>
              </div>
              {s.chave === 'cloudflare' && (
                <label className="campo" style={{ marginTop: 8 }}>
                  <span>ID da conta Cloudflare</span>
                  <input type="text" defaultValue={config.cloudflareConta} onBlur={(e) => void salvarCfg({ cloudflareConta: e.target.value })} />
                </label>
              )}
              {s.chave === 'extra' && (
                <div className="linha" style={{ marginTop: 8, gap: 8 }}>
                  <label className="campo" style={{ flex: 2 }}>
                    <span>Endereço (URL base)</span>
                    <input type="text" defaultValue={config.urlExtra} onBlur={(e) => void salvarCfg({ urlExtra: e.target.value.trim() || 'http://localhost:3001/v1' })} />
                  </label>
                  <label className="campo" style={{ flex: 1 }}>
                    <span>Modelo</span>
                    <input type="text" defaultValue={config.modeloExtra} onBlur={(e) => void salvarCfg({ modeloExtra: e.target.value.trim() || 'auto' })} />
                  </label>
                </div>
              )}
              {s.chave === 'elevenlabs' && (
                <EscolherVoz qual="elevenlabs" atual={config.vozElevenLabs} pronto={!!config.chaves.elevenlabs} aoEscolher={(id) => void salvarCfg({ vozElevenLabs: id, provedorVoz: 'elevenlabs' })} />
              )}
              {s.chave === 'voicestudio' && (
                <>
                  <label className="campo" style={{ marginTop: 8 }}>
                    <span>Endereço do VoiceStudio</span>
                    <input type="text" defaultValue={config.urlVoiceStudio} onBlur={(e) => void salvarCfg({ urlVoiceStudio: e.target.value.trim() || 'http://127.0.0.1:3900/elevenlabs' })} />
                  </label>
                  <EscolherVoz qual="voicestudio" atual={config.vozVoiceStudio} pronto aoEscolher={(id) => void salvarCfg({ vozVoiceStudio: id, provedorVoz: 'voicestudio' })} />
                </>
              )}
              {s.chave === 'fal' && (
                <label className="campo" style={{ marginTop: 8 }}>
                  <span>Modelo da fal.ai</span>
                  <input type="text" defaultValue={config.modeloFal} onBlur={(e) => void salvarCfg({ modeloFal: e.target.value.trim() || 'fal-ai/flux-pro/v1.1' })} />
                </label>
              )}
              <div className="linha" style={{ marginTop: 8 }}>
                {s.teste && (
                  <button className="btn peq" disabled={!config.chaves[s.chave]} onClick={() => void testar(s.teste!, s.chave)}>
                    Testar
                  </button>
                )}
                {config.chaves[s.chave] && (
                  <button className="btn peq perigo" onClick={() => void salvar(s, true)}>
                    Remover
                  </button>
                )}
              </div>
              {resultado[s.chave] && <div style={{ marginTop: 6, fontSize: 12 }}>{resultado[s.chave]}</div>}
            </div>
          ))}
        </div>

        <div className="card">
          <h3 className="titulo">Escolhas</h3>
          <div className="chaves" style={{ gap: 10 }}>
            <label className="campo">
              <span>IA do chat</span>
              <select value={config.provedorTexto} onChange={(e) => void salvarCfg({ provedorTexto: e.target.value as Config['provedorTexto'] })}>
                <option value="claude">Claude (pago, pesquisa na web, o melhor)</option>
                <option value="gemini">Gemini (grátis, pesquisa no Google)</option>
                <option value="groq">Groq (mais rápido, sem pesquisa)</option>
                <option value="extra">IA extra (FreeLLMAPI, OpenRouter...)</option>
              </select>
            </label>
            <label className="campo">
              <span>Modelo do Claude</span>
              <select value={config.modeloClaude || MODELO_CLAUDE_PADRAO} onChange={(e) => void salvarCfg({ modeloClaude: e.target.value })}>
                {MODELOS_CLAUDE.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nome} · {m.preco}
                  </option>
                ))}
              </select>
            </label>
            <label className="campo">
              <span>Modelo do Gemini</span>
              <input type="text" defaultValue={config.modeloGemini} onBlur={(e) => void salvarCfg({ modeloGemini: e.target.value.trim() || 'gemini-flash-latest' })} />
            </label>
            <label className="campo">
              <span>Modelo do Groq</span>
              <input type="text" key={config.modeloGroq} defaultValue={config.modeloGroq} onBlur={(e) => void salvarCfg({ modeloGroq: e.target.value.trim() || MODELO_GROQ_PADRAO })} />
            </label>
            <label className="campo">
              <span>Imagens</span>
              <select value={config.provedorImagem} onChange={(e) => void salvarCfg({ provedorImagem: e.target.value as Config['provedorImagem'] })}>
                <option value="pollinations">Pollinations (grátis, sem chave)</option>
                <option value="cloudflare">Cloudflare FLUX (grátis com chave)</option>
                <option value="gemini">Gemini imagem (usa a chave do Gemini)</option>
                <option value="fal">fal.ai FLUX Pro (pago, melhor qualidade)</option>
              </select>
            </label>
            <label className="campo">
              <span>Voz do locutor</span>
              <select value={config.provedorVoz} onChange={(e) => void salvarCfg({ provedorVoz: e.target.value as Config['provedorVoz'] })}>
                <option value="edge">Edge TTS (grátis, ilimitado)</option>
                <option value="elevenlabs">ElevenLabs (10 mil caracteres/mês grátis)</option>
                <option value="voicestudio">VoiceStudio (no seu PC)</option>
              </select>
            </label>
            {config.provedorVoz !== 'edge' && (
              <div className="campo" style={{ justifyContent: 'flex-end' }}>
                <button className="btn peq" onClick={() => void testar('voz', 'voz')}>
                  Testar a voz
                </button>
                <span style={{ fontSize: 12 }}>{resultado.voz}</span>
              </div>
            )}
            <label className="campo">
              <span>Placa de vídeo no render</span>
              <select value={config.encoder} onChange={(e) => void salvarCfg({ encoder: e.target.value as Config['encoder'] })}>
                <option value="auto">Automático</option>
                <option value="gpu">NVIDIA (NVENC)</option>
                <option value="cpu">Processador</option>
              </select>
            </label>
            <label className="campo">
              <span>País das métricas</span>
              <input type="text" maxLength={2} defaultValue={config.regiaoYoutube} onBlur={(e) => void salvarCfg({ regiaoYoutube: e.target.value.toUpperCase() || 'BR' })} />
            </label>
            <label className="campo">
              <span>Pasta dos vídeos exportados</span>
              <input type="text" defaultValue={config.pastaSaida} onBlur={(e) => void salvarCfg({ pastaSaida: e.target.value.trim() })} />
            </label>
          </div>
          <div className="linha" style={{ marginTop: 6 }}>
            <button className="btn peq" onClick={() => void testar('ffmpeg', 'ffmpeg')}>
              Testar FFmpeg
            </button>
            <span style={{ fontSize: 12 }}>{resultado.ffmpeg}</span>
            <div className="espaco" />
            <span className="fraco">HISTORIEI Studio v{versao} · atualiza sozinho</span>
          </div>
        </div>
      </div>
    </div>
  );
}

interface VozDisponivel {
  id: string;
  nome: string;
  tipo: string;
  liberada: boolean;
  descricao?: string;
}

/** Lista as vozes da conta e deixa escolher. Vozes da biblioteca da ElevenLabs aparecem bloqueadas no plano grátis. */
function EscolherVoz({ qual, atual, pronto, aoEscolher }: { qual: 'elevenlabs' | 'voicestudio'; atual: string; pronto: boolean; aoEscolher: (id: string) => void }): React.JSX.Element {
  const [vozes, setVozes] = useState<VozDisponivel[] | null>(null);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);
  async function carregar(): Promise<void> {
    setCarregando(true);
    setErro('');
    try {
      setVozes(await chamar<VozDisponivel[]>('vozes.listar', qual));
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
    setCarregando(false);
  }
  const atualNaLista = vozes?.find((v) => v.id === atual);
  return (
    <div style={{ marginTop: 8 }}>
      <div className="linha" style={{ gap: 8 }}>
        <label className="campo" style={{ flex: 1, margin: 0 }}>
          <span>Voz</span>
          {vozes ? (
            <select value={atualNaLista ? atual : ''} onChange={(e) => e.target.value && aoEscolher(e.target.value)}>
              <option value="">{atual && !atualNaLista ? `(${atual} não está na sua conta)` : 'Escolha uma voz'}</option>
              {vozes.map((v) => (
                <option key={v.id} value={v.id} disabled={!v.liberada}>
                  {v.liberada ? '✓' : '🔒'} {v.nome}
                  {v.descricao ? ` · ${v.descricao}` : ''}
                  {v.liberada ? '' : ' (biblioteca: só no plano pago)'}
                </option>
              ))}
            </select>
          ) : (
            <input type="text" value={atual || '(nenhuma escolhida)'} readOnly />
          )}
        </label>
        <button className="btn peq" disabled={!pronto || carregando} onClick={() => void carregar()} style={{ alignSelf: 'flex-end' }}>
          {carregando ? 'Carregando…' : 'Carregar minhas vozes'}
        </button>
      </div>
      {erro && <div style={{ marginTop: 6, fontSize: 12 }}>❌ {erro}</div>}
      {qual === 'elevenlabs' && <div className="fraco" style={{ fontSize: 12, marginTop: 4 }}>No plano grátis só dá para usar as vozes padrão da ElevenLabs e as que você criou. Vozes da biblioteca (🔒) precisam de plano pago.</div>}
    </div>
  );
}
