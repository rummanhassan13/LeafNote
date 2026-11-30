/**
 * Assistant chat state. Streams events from the AI client, applies proposed
 * actions locally through the store (each becomes an undoable ActionLog) and
 * attaches a receipt to the assistant message.
 */
import { create } from 'zustand';

import { buildChatContext, type ChatEvent } from '@/ai';
import { computeDashboard, type Id, type ProposedAction } from '@/core';
import { proposedActionOp } from '@/data/actions';
import { newId } from '@/data/ids';

import { regenerateProfile, runWithReplan } from './aiOps';
import { getServices } from './services';
import { useAppStore } from './store';

export interface ChatReceipt {
  logId: Id;
  label: string;
  before: string | null;
  after: string | null;
  undone: boolean;
}

export interface ChatMessage {
  id: Id;
  role: 'user' | 'assistant';
  text: string;
  pending: boolean;
  receipts: ChatReceipt[];
  at: string;
  error?: string;
}

interface ChatState {
  messages: ChatMessage[];
  sending: boolean;
  source: 'ai' | 'mock' | null;
  send(text: string): Promise<void>;
  undoReceipt(messageId: Id, logId: Id): Promise<void>;
  clear(): void;
  abort(): void;
}

let controller: AbortController | null = null;

export const useChatStore = create<ChatState>((set, get) => {
  const patchMessage = (id: Id, fn: (m: ChatMessage) => ChatMessage) =>
    set({ messages: get().messages.map((m) => (m.id === id ? fn(m) : m)) });

  async function applyAction(action: ProposedAction): Promise<ChatReceipt | null> {
    const data = useAppStore.getState().data;
    if (!data) return null;
    if (action.kind === 'regenerateProfile') {
      const res = await regenerateProfile(action.plantId);
      return res ? toReceipt(res.log) : null;
    }
    const op = proposedActionOp(data, action, new Date());
    if (!op) return null;
    const res = await runWithReplan(op);
    return toReceipt(res.log);
  }

  return {
    messages: [],
    sending: false,
    source: null,

    async send(text) {
      const trimmed = text.trim();
      const data = useAppStore.getState().data;
      if (!trimmed || !data || get().sending) return;
      const now = new Date();
      const userMsg: ChatMessage = {
        id: newId('msg'),
        role: 'user',
        text: trimmed,
        pending: false,
        receipts: [],
        at: now.toISOString(),
      };
      const reply: ChatMessage = {
        id: newId('msg'),
        role: 'assistant',
        text: '',
        pending: true,
        receipts: [],
        at: now.toISOString(),
      };
      const history = get().messages.filter((m) => !m.error && m.text);
      set({ messages: [...get().messages, userMsg, reply], sending: true });

      const weather = useAppStore.getState().weather?.snapshot ?? null;
      const dashboard = computeDashboard(data, weather, now);
      const context = buildChatContext(data, dashboard.schedules, weather, now);
      controller = new AbortController();
      try {
        const stream = getServices()
          .ai(data.settings.deviceId)
          .chat(
            {
              messages: [...history, userMsg].slice(-12).map((m) => ({ role: m.role, content: m.text })),
              context,
            },
            { signal: controller.signal },
          );
        for await (const ev of stream as AsyncIterable<ChatEvent>) {
          if (ev.type === 'text') patchMessage(reply.id, (m) => ({ ...m, text: m.text + ev.delta }));
          else if (ev.type === 'action') {
            const receipt = await applyAction(ev.action);
            if (receipt) patchMessage(reply.id, (m) => ({ ...m, receipts: [...m.receipts, receipt] }));
          } else if (ev.type === 'error') patchMessage(reply.id, (m) => ({ ...m, error: ev.message }));
          else if (ev.type === 'done') set({ source: ev.source });
        }
      } catch (e) {
        if ((e as Error)?.name !== 'AbortError') {
          patchMessage(reply.id, (m) => ({
            ...m,
            error: 'Something went wrong. Try again in a moment.',
          }));
        }
      } finally {
        controller = null;
        patchMessage(reply.id, (m) => ({
          ...m,
          pending: false,
          text: m.text || (m.receipts.length ? 'Done.' : m.error ? '' : 'Sorry, I lost my train of thought.'),
        }));
        set({ sending: false });
      }
    },

    async undoReceipt(messageId, logId) {
      const ok = await useAppStore.getState().undo(logId);
      if (!ok) return;
      patchMessage(messageId, (m) => ({
        ...m,
        receipts: m.receipts.map((r) => (r.logId === logId ? { ...r, undone: true } : r)),
      }));
    },

    clear() {
      set({ messages: [], source: null });
    },

    abort() {
      controller?.abort();
    },
  };
});

function toReceipt(log: { id: Id; label: string; before: string | null; after: string | null }): ChatReceipt {
  return { logId: log.id, label: log.label, before: log.before, after: log.after, undone: false };
}
