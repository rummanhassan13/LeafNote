/**
 * Account-level AI notices. When an AI call falls back to the on-device mock because the server said
 * `ai_disabled`, `quota_exceeded` or `auth_required`, the client reports the code here and the UI can say
 * "AI is off for your account" / "monthly AI allowance used". Pure module: no Expo imports.
 */
import type { ApiErrorCode } from '@/backend/contract';

type Listener = (code: ApiErrorCode, endpoint: string) => void;
const listeners = new Set<Listener>();

export function onAIErrorCode(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function reportAIErrorCode(code: ApiErrorCode, endpoint: string): void {
  listeners.forEach((l) => l(code, endpoint));
}
