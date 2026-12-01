import { getServerDeps } from '@/ai/server/deps';
import { handleAlertCopy } from '@/ai/server/handlers';

export async function POST(request: Request): Promise<Response> {
  return handleAlertCopy(request, await getServerDeps());
}
