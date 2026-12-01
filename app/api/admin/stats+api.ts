import { handleAdminStats } from '@/backend/server/routes';
import { getRouteDeps } from '@/backend/server/routeDeps';

/** Admins only: `AdminStatsSchema`. Query: `days` (1–365, default 30). */
export function GET(request: Request): Promise<Response> {
  return handleAdminStats(request, getRouteDeps());
}
