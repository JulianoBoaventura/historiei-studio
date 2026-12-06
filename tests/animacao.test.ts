// Animação com IA local (LTX-Video no ComfyUI): cálculos e fluxo enviado ao ComfyUI.
import { describe, expect, it } from 'vitest';
import {
  MODELO_ARQ,
  TEXTO_ARQ,
  animacaoValida,
  fatorLento,
  fluxoComfy,
  lerPlaca,
  precisaAnimar,
  promptAnimacao,
  quadrosAnimacao,
  resolucaoAnimacao,
} from '../src/shared/animacao';

describe('animação local', () => {
  it('quadros sempre 8k+1, entre 49 e 145', () => {
    for (const d of [0.5, 2, 3.3, 4, 5, 6, 7.5, 9, 20]) {
      const q = quadrosAnimacao(d);
      expect((q - 1) % 8).toBe(0);
      expect(q).toBeGreaterThanOrEqual(49);
      expect(q).toBeLessThanOrEqual(145);
    }
    // cena de 4 s: clipe de ~3,2 s esticado até 1,25× cobre a cena
    expect((quadrosAnimacao(4) / 24) * 1.25).toBeGreaterThanOrEqual(4);
    expect(quadrosAnimacao(30)).toBe(145);
  });

  it('câmera lenta limitada a 1,25×', () => {
    expect(fatorLento(4, 3.375)).toBeCloseTo(4 / 3.375);
    expect(fatorLento(2, 4)).toBe(1);
    expect(fatorLento(20, 6)).toBe(1.25);
    expect(fatorLento(3, 0)).toBe(1);
  });

  it('resolução múltipla de 32 em cada formato', () => {
    for (const f of ['9:16', '16:9', '1:1'] as const) for (const n of resolucaoAnimacao(f)) expect(n % 32).toBe(0);
    expect(resolucaoAnimacao('9:16')[1]).toBeGreaterThan(resolucaoAnimacao('9:16')[0]);
  });

  it('só vale o clipe feito da imagem atual', () => {
    const base = { id: '1', texto: '', prompt: '', duracao: 3, movimento: 'parado', transicao: 'corte' } as const;
    expect(animacaoValida({ ...base, midia: 'a.png', animacao: 'x.webm', animacaoDe: 'a.png' })).toBe(true);
    expect(animacaoValida({ ...base, midia: 'b.png', animacao: 'x.webm', animacaoDe: 'a.png' })).toBe(false);
    expect(precisaAnimar({ ...base, midia: 'b.png', animacao: 'x.webm', animacaoDe: 'a.png' })).toBe(true);
    expect(precisaAnimar({ ...base })).toBe(false);
    expect(precisaAnimar({ ...base, midia: 'v.mp4', midiaTipo: 'video' })).toBe(false);
  });

  it('prompt começa pelo que se mexe', () => {
    const p = promptAnimacao({ id: '1', texto: '', prompt: 'an old fisherman on a boat', acao: 'he pulls the net and smiles', duracao: 3, movimento: 'parado', transicao: 'corte' }, 'claymation style');
    expect(p.startsWith('he pulls the net and smiles. an old fisherman on a boat. claymation style.')).toBe(true);
    expect(promptAnimacao({ id: '1', texto: '', prompt: 'x', duracao: 3, movimento: 'parado', transicao: 'corte' })).toMatch(/move naturally/);
  });

  it('lê a placa do nvidia-smi', () => {
    expect(lerPlaca('NVIDIA GeForce RTX 3060 Ti, 8192 MiB\r\n')).toEqual({ nome: 'NVIDIA GeForce RTX 3060 Ti', vramGB: 8 });
    expect(lerPlaca('')).toBeNull();
  });

  it('fluxo do ComfyUI liga os nós certos', () => {
    const f = fluxoComfy({ imagem: 'a.png', prompt: 'p', negativo: 'n', largura: 480, altura: 864, quadros: 97, semente: 7, prefixo: 'historiei/x' });
    expect(f['1'].inputs.ckpt_name).toBe(MODELO_ARQ);
    expect(f['2'].inputs).toMatchObject({ clip_name: TEXTO_ARQ, type: 'ltxv' });
    expect(f['7'].inputs).toMatchObject({ width: 480, height: 864, length: 97 });
    expect(f['11'].inputs).toMatchObject({ cfg: 1, noise_seed: 7, latent_image: ['7', 2] });
    expect(f['13'].class_type).toBe('SaveWEBM');
    // toda ligação aponta para um nó que existe
    for (const no of Object.values(f)) for (const v of Object.values(no.inputs)) if (Array.isArray(v)) expect(f[v[0] as string]).toBeDefined();
  });
});
