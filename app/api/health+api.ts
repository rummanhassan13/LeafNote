import { getServerDeps } from '@/ai/server/deps';
import { handleHealth } from '@/ai/server/handlers';

export function GET(): Response {
  return handleHealth(getServerDeps());
}
