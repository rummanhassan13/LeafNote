import { handleAISettingsGet, handleAISettingsPut } from '@/backend/server/routes';
import { getRouteDeps } from '@/backend/server/routeDeps';

/** Admins: `AISettingsSchema` (effective provider/model, saved values, key status; never a key). */
export function GET(request: Request): Promise<Response> {
  return handleAISettingsGet(request, getRouteDeps());
}

/** ADMIN_EMAILS admins: `AISettingsPutSchema` body → the GET payload (+ `warnings`). */
export function PUT(request: Request): Promise<Response> {
  return handleAISettingsPut(request, getRouteDeps());
}
