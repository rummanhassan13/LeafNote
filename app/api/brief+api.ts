import { getServerDeps } from '@/ai/server/deps';
import { handleBrief } from '@/ai/server/handlers';

export function POST(request: Request): Promise<Response> {
  return handleBrief(request, getServerDeps());
}
