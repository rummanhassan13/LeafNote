import { getServerDeps } from '@/ai/server/deps';
import { handleAlertCopy } from '@/ai/server/handlers';

export function POST(request: Request): Promise<Response> {
  return handleAlertCopy(request, getServerDeps());
}
