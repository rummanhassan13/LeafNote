import { getServerDeps } from '@/ai/server/deps';
import { handleIdentify } from '@/ai/server/handlers';

export async function POST(request: Request): Promise<Response> {
  return handleIdentify(request, await getServerDeps());
}
