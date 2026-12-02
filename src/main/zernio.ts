// Postagem e agendamento pela Zernio (TikTok, Instagram, YouTube e outras redes conectadas lá).
import Zernio from '@zernio/node';
import { readFileSync, statSync } from 'node:fs';
import { basename } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { ContaZernio, Post } from '../shared/types';
import { exigirChave } from './store';

const cliente = (): InstanceType<typeof Zernio> => new Zernio({ apiKey: exigirChave('zernio', 'Zernio'), timeout: 300_000 });

function erro(e: unknown): Error {
  const x = e as { statusCode?: number; status?: number; message?: string };
  const st = x.statusCode ?? x.status;
  if (st === 401 || st === 403) return new Error('A Zernio recusou a chave. Confira a chave na aba Chaves.');
  return new Error(`Zernio: ${x.message ?? String(e)}`);
}

export async function contas(): Promise<ContaZernio[]> {
  try {
    const { data } = await cliente().accounts.listAccounts();
    return ((data as { accounts?: Array<Record<string, unknown>> })?.accounts ?? [])
      .filter((a) => a.isActive !== false)
      .map((a) => ({ id: String(a._id ?? ''), plataforma: String(a.platform ?? ''), usuario: String(a.username ?? a.displayName ?? '') }));
  } catch (e) {
    throw erro(e);
  }
}

export function montarLegenda(texto: string, hashtags: string[]): string {
  const tags = hashtags
    .map((h) => h.trim())
    .filter(Boolean)
    .map((h) => (h.startsWith('#') ? h : `#${h}`))
    .join(' ');
  return [texto.trim(), tags].filter(Boolean).join('\n\n');
}

export async function postar(input: { arquivo: string; titulo: string; legenda: string; hashtags: string[]; contas: ContaZernio[]; agendarPara?: string }): Promise<Post> {
  if (!input.contas.length) throw new Error('Escolha pelo menos uma conta.');
  if (input.agendarPara && Date.parse(input.agendarPara) < Date.now()) throw new Error('A data do agendamento já passou.');
  const texto = montarLegenda(input.legenda, input.hashtags);
  if (texto.length > 2200) throw new Error(`A legenda tem ${texto.length} caracteres (limite 2200).`);
  const z = cliente();
  try {
    const tam = statSync(input.arquivo).size;
    const { data: pre } = await z.media.getMediaPresignedUrl({ body: { filename: basename(input.arquivo), contentType: 'video/mp4', size: tam } });
    const u = pre as { uploadUrl?: string; publicUrl?: string };
    if (!u?.uploadUrl || !u.publicUrl) throw new Error('A Zernio não devolveu o endereço de upload.');
    const put = await fetch(u.uploadUrl, { method: 'PUT', body: readFileSync(input.arquivo), headers: { 'Content-Type': 'video/mp4' } });
    if (!put.ok) throw new Error(`Falha no upload do vídeo (${put.status}).`);
    const { data } = await z.posts.createPost({
      body: {
        title: input.titulo || undefined,
        content: texto,
        mediaItems: [{ type: 'video', url: u.publicUrl }],
        platforms: input.contas.map((c) => ({ platform: c.plataforma, accountId: c.id })),
        ...(input.agendarPara ? { scheduledFor: new Date(input.agendarPara).toISOString() } : { publishNow: true }),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      } as never,
      headers: { 'Idempotency-Key': `studio-${randomUUID()}` },
    });
    const post = (data as { post?: { _id?: string; status?: string } })?.post;
    if (!post?._id) throw new Error('A Zernio não confirmou a publicação.');
    return { id: post._id, em: new Date().toISOString(), status: post.status ?? 'enviado', agendadoPara: input.agendarPara, redes: input.contas.map((c) => c.plataforma) };
  } catch (e) {
    throw e instanceof Error && !('statusCode' in e) ? e : erro(e);
  }
}

export async function statusPost(id: string): Promise<{ status: string; erro?: string }> {
  try {
    const { data } = await cliente().posts.getPost({ path: { postId: id } });
    const post = (data as { post?: { status?: string; platforms?: Array<{ platform?: string; status?: string; errorMessage?: string }> } })?.post;
    const falhas = (post?.platforms ?? []).filter((p) => p.status === 'failed').map((p) => `${p.platform}: ${p.errorMessage ?? 'falhou'}`);
    return { status: post?.status ?? 'desconhecido', erro: falhas.join('; ') || undefined };
  } catch (e) {
    throw erro(e);
  }
}
