'use client';
/**
 * Lucia's chat history. Kept on this device only, in its own small database (not part of mizan-v2),
 * never synced and never uploaded. "Clear Lucia's chats" in Settings deletes it.
 */
import Dexie, { type Table } from 'dexie';
import type { Mood } from '@/components/LuciaAvatar';

export type SavedMsg = {
  id?: number;
  ts: number;
  from: 'me' | 'lu';
  text: string;
  mood?: Mood;
  /** Part of the conversation with the outside AI (a question that went out, or the AI's reply). */
  ai?: boolean;
};

class LuciaDB extends Dexie {
  messages!: Table<SavedMsg, number>;
  constructor() {
    super('mizan-lucia');
    this.version(1).stores({ messages: '++id, ts' });
  }
}

let instance: LuciaDB | null = null;
const ldb = () => (instance ??= new LuciaDB());
const KEEP = 300;

export async function loadMessages(limit = 30): Promise<SavedMsg[]> {
  try { return (await ldb().messages.orderBy('ts').reverse().limit(limit).toArray()).reverse(); } catch { return []; }
}

export async function saveMessage(m: SavedMsg) {
  try {
    const t = ldb().messages;
    await t.add({ ts: m.ts, from: m.from, text: m.text.slice(0, 2000), mood: m.mood, ai: m.ai });
    const n = await t.count();
    if (n > KEEP) await t.orderBy('ts').limit(n - KEEP).delete();
  } catch { /* the chat still works without history */ }
}

export async function clearMessages() {
  try { await ldb().messages.clear(); } catch { /* ignore */ }
  try { window.dispatchEvent(new Event('mizan-lucia-cleared')); } catch { /* ignore */ }
}

export async function countMessages() {
  try { return await ldb().messages.count(); } catch { return 0; }
}
