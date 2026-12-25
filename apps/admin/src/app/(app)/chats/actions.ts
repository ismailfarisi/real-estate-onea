'use server';

import { revalidatePath } from 'next/cache';
import { api } from '@/lib/api';
import { attempt, str, type FormState } from '@/lib/actions';

const id = (fd: FormData, k: string) => encodeURIComponent(str(fd, k) ?? '');
async function run(fd: FormData, path: string, body: unknown, ok?: string): Promise<FormState> {
  const chat = id(fd, 'chatId');
  const res = await attempt(() => api(`/chats/${chat}${path}`, { method: 'POST', body }), ok);
  revalidatePath(`/chats/${chat}`);
  revalidatePath('/chats');
  return res;
}

export const approveReply = async (_: FormState, fd: FormData) => run(fd, `/messages/${id(fd, 'messageId')}/approve`, { text: str(fd, 'text') }, 'Sent to the visitor.');
export const rejectReply = async (_: FormState, fd: FormData) => run(fd, `/messages/${id(fd, 'messageId')}/reject`, undefined, 'Dropped. The visitor won’t see it.');
export const sendReply = async (_: FormState, fd: FormData) => run(fd, '/reply', { text: str(fd, 'text') ?? '' }, 'Sent. The assistant stays quiet until you hand the chat back.');
export const takeOver = async (_: FormState, fd: FormData) => run(fd, '/take', undefined, 'The chat is yours. The assistant won’t answer.');
export const handBack = async (_: FormState, fd: FormData) => run(fd, '/hand-back', undefined, 'The assistant answers from the next message on.');
export const closeChat = async (_: FormState, fd: FormData) => run(fd, '/close', undefined, 'Closed. A new message from the visitor opens it again.');
