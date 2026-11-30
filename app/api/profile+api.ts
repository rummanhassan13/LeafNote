import { getServerDeps } from '@/ai/server/deps';
import { handleProfile } from '@/ai/server/handlers';

export function POST(request: Request): Promise<Response> {
  return handleProfile(request, getServerDeps());
}
