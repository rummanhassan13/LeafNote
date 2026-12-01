import { handleDeleteAccount } from '@/backend/server/routes';
import { getRouteDeps } from '@/backend/server/routeDeps';

/** Deletes the caller's photos and account (all rows cascade). Returns `{ deleted: true }`. */
export function DELETE(request: Request): Promise<Response> {
  return handleDeleteAccount(request, getRouteDeps());
}
