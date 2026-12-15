// Painel "Lances": busca e baixa vídeos de melhores momentos, coloca os trechos nas cenas e faz a thumbnail.
import type React from 'react';
import { useState } from 'react';
import type { Cena, Lance, Projeto, VideoBusca } from '../../../shared/types';
import { chamar, urlMidia } from '../api';
import { useApp } from '../App';

const SELOS = ['', 'RUMOR', 'OFICIAL', 'URGENTE', 'EXCLUSIVO', 'BOMBA'];
const min = (s: number): string => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '?');

export function PainelLances({ aoDistribuir }: { aoDistribuir: (cenas: Cena[], ids?: string[]) => void }): React.JSX.Element {
  const { projeto: p, mudar, tentar, avisar } = useApp();
  const personagem = p.personagem ?? '';
  const [busca, setBusca] = useState('');
  const [achados, setAchados] = useState<VideoBusca[]>([]);
  const [ocupado, setOcupado] = useState('');
  const [baixando, setBaixando] = useState<Record<string, boolean>>({});
  const lances = p.lances ?? [];
  const consulta = busca.trim() || `${personagem || p.nicho} lances gols ${new Date().getFullYear()}`.trim();
  const pedemLance = p.cenas.filter((c) => c.visual === 'lance' || c.visual === 'foto').length;

  async function buscar(): Promise<void> {
    setOcupado('Buscando no YouTube…');
    const r = await tentar(() => chamar<VideoBusca[]>('lances.buscar', consulta));
    setOcupado('');
    if (r) setAchados(r);
    if (r && !r.length) avisar('Nada encontrado. Tente outras palavras.', 'info');
  }

  async function baixar(v: VideoBusca): Promise<void> {
    setBaixando((b) => ({ ...b, [v.id]: true }));
    const l = await tentar(() => chamar<Lance>('lances.baixar', p, v));
    setBaixando((b) => ({ ...b, [v.id]: false }));
    if (!l) return;
    mudar((x) => ({ ...x, lances: [...(x.lances ?? []).filter((y) => y.id !== l.id), l] }));
    avisar(`Baixado: ${l.momentos.length} trechos bons em "${l.titulo.slice(0, 40)}".`, 'ok');
  }

  async function apagar(l: Lance): Promise<void> {
    if (!confirm(`Apagar o vídeo "${l.titulo}" do PC? As cenas que usam ele ficam sem imagem.`)) return;
    if ((await tentar(() => chamar('lances.apagar', p, l).then(() => true))) !== true) return;
    mudar((x) => ({
      ...x,
      lances: (x.lances ?? []).filter((y) => y.id !== l.id),
      cenas: x.cenas.map((c) => (c.midia === l.arquivo ? { ...c, midia: undefined, midiaTipo: undefined, inicioVideo: undefined, fimVideo: undefined } : c)),
    }));
  }

  async function distribuir(): Promise<void> {
    setOcupado('Escolhendo o melhor trecho para cada cena…');
    const cenas = await tentar(() => chamar<Cena[]>('lances.distribuir', p));
    // (o pai junta só os campos de mídia das cenas de lance/foto)
    setOcupado('');
    if (cenas) {
      aoDistribuir(cenas);
      avisar('Lances colocados nas cenas. Dê play para ver; use "Trocar lance" na cena que não gostar.', 'ok');
    }
  }

  return (
    <>
      <p className="fraco" style={{ marginTop: 0 }}>
        Busque vídeos de melhores momentos do jogador. O app baixa em 720p, acha os trechos bons (2 a 6 s) e coloca nas cenas marcadas como <b>Lance</b> ou <b>Foto</b>
        {pedemLance ? ` (${pedemLance} cena(s) agora)` : ''}. Use trechos curtos e dê crédito ao canal quando puder.
      </p>
      <label className="campo">
        <span>Jogador ou pessoa principal</span>
        <input type="text" value={personagem} placeholder="ex.: Yuri Alberto" onChange={(e) => mudar((x) => ({ ...x, personagem: e.target.value }))} />
      </label>
      <div className="linha" style={{ gap: 6 }}>
        <input type="text" value={busca} placeholder={consulta} onChange={(e) => setBusca(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !ocupado && void buscar()} />
        <button className="btn" disabled={!!ocupado} onClick={() => void buscar()}>
          🔎 Buscar lances
        </button>
      </div>
      {ocupado && <div className="fraco" style={{ marginTop: 6 }}>⏳ {ocupado}</div>}
      {achados.length > 0 && (
        <div style={{ marginTop: 8 }}>
          {achados.map((v) => {
            const ja = lances.some((l) => l.id === v.id);
            return (
              <div key={v.id} className="linha" style={{ gap: 6, padding: '4px 0', borderBottom: '1px solid var(--borda, #333)' }}>
                <img src={`https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`} alt="" style={{ width: 80, borderRadius: 4 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={v.titulo}>
                    {v.titulo}
                  </div>
                  <div className="fraco" style={{ fontSize: 11 }}>
                    {v.canal} · {min(v.duracao)}
                  </div>
                </div>
                <button className="btn peq" disabled={ja || baixando[v.id] || v.duracao > 1500} title={v.duracao > 1500 ? 'Vídeo longo demais (mais de 25 min)' : ''} onClick={() => void baixar(v)}>
                  {ja ? '✓' : baixando[v.id] ? '⏳' : 'Baixar'}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {lances.length > 0 && (
        <>
          <h4 style={{ margin: '14px 0 6px' }}>Vídeos baixados</h4>
          {lances.map((l) => (
            <div key={l.id} className="linha" style={{ gap: 6, fontSize: 12, padding: '3px 0' }}>
              <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={l.titulo}>
                {l.titulo}
              </span>
              <span className="fraco">{l.momentos.length} trechos</span>
              <button className="btn peq perigo" onClick={() => void apagar(l)} title="Apagar do PC">
                🗑
              </button>
            </div>
          ))}
          <button className="btn prim" style={{ marginTop: 8 }} disabled={!!ocupado || !pedemLance} onClick={() => void distribuir()}>
            ⚽ Colocar os lances nas cenas
          </button>
          {!pedemLance && <div className="fraco" style={{ fontSize: 12 }}>Nenhuma cena está marcada como Lance ou Foto. Mude o "Visual" da cena na aba Cena.</div>}
        </>
      )}

      <Thumbnail p={p} />
    </>
  );
}

function Thumbnail({ p }: { p: Projeto }): React.JSX.Element {
  const { mudar, tentar, avisar } = useApp();
  const t = p.thumbnail ?? { texto: '' };
  const [cor, setCor] = useState('#FFD400');
  const [gerando, setGerando] = useState(false);
  const setT = (patch: Partial<NonNullable<Projeto['thumbnail']>>): void => mudar((x) => ({ ...x, thumbnail: { texto: '', ...x.thumbnail, ...patch } }));

  async function gerar(): Promise<void> {
    setGerando(true);
    const r = await tentar(() => chamar<{ vertical: string; horizontal: string }>('thumbnail.gerar', p, t.texto || p.nome, t.selo, cor));
    setGerando(false);
    if (r) {
      setT({ ...r, texto: t.texto || p.nome });
      avisar('Thumbnail pronta (em pé e deitada).', 'ok');
    }
  }

  return (
    <>
      <h4 style={{ margin: '16px 0 6px' }}>🖼️ Thumbnail chamativa</h4>
      <label className="campo">
        <span>Texto grande (2 a 5 palavras)</span>
        <input type="text" value={t.texto} placeholder="ex.: VAI PRO BAYERN?!" onChange={(e) => setT({ texto: e.target.value })} />
      </label>
      <div className="grade2">
        <label className="campo">
          <span>Selo</span>
          <select value={t.selo ?? ''} onChange={(e) => setT({ selo: e.target.value || undefined })}>
            {SELOS.map((s) => (
              <option key={s} value={s}>
                {s || 'Sem selo'}
              </option>
            ))}
          </select>
        </label>
        <label className="campo">
          <span>Cor de destaque</span>
          <input type="color" value={cor} onChange={(e) => setCor(e.target.value)} />
        </label>
      </div>
      <div className="fraco" style={{ fontSize: 12, marginBottom: 6 }}>A foto de fundo vem da primeira cena "Foto" (ou do primeiro lance). Gere os lances antes.</div>
      <button className="btn" disabled={gerando || !p.cenas.length} onClick={() => void gerar()}>
        {gerando ? '⏳ Gerando…' : t.vertical ? '🖼️ Refazer thumbnail' : '🖼️ Gerar thumbnail'}
      </button>
      {(t.vertical || t.horizontal) && (
        <div className="linha" style={{ gap: 8, marginTop: 8, alignItems: 'flex-start' }}>
          {t.vertical && <img src={urlMidia(t.vertical)} alt="Thumbnail em pé" style={{ width: 90, borderRadius: 6, cursor: 'pointer' }} onClick={() => void chamar('mostrarNaPasta', t.vertical)} title="Mostrar na pasta" />}
          {t.horizontal && <img src={urlMidia(t.horizontal)} alt="Thumbnail deitada" style={{ width: 160, borderRadius: 6, cursor: 'pointer' }} onClick={() => void chamar('mostrarNaPasta', t.horizontal)} title="Mostrar na pasta" />}
        </div>
      )}
    </>
  );
}
