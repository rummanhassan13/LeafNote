import { handleAdminUserPatch } from '@/backend/server/routes';
import { getRouteDeps } from '@/backend/server/routeDeps';

/** Admins only: `AdminUserPatchSchema` body → the updated `AdminUser`. */
export function PATCH(request: Request, params: Record<string, string>): Promise<Response> {
  return handleAdminUserPatch(request, params?.id, getRouteDeps());
}
