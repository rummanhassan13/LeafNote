import { handleAISettingsTest } from '@/backend/server/routes';
import { getRouteDeps } from '@/backend/server/routeDeps';

/** ADMIN_EMAILS admins: `{ provider?, model? }` → `AITestResultSchema` (one tiny prompt, 20 s timeout). */
export function POST(request: Request): Promise<Response> {
  return handleAISettingsTest(request, getRouteDeps());
}
