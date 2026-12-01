import { handleMe } from '@/backend/server/routes';
import { getRouteDeps } from '@/backend/server/routeDeps';

/** The signed-in user's profile, admin flag and AI allowance (`MeResponseSchema`). */
export function GET(request: Request): Promise<Response> {
  return handleMe(request, getRouteDeps());
}
