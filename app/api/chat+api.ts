import { getServerDeps } from '@/ai/server/deps';
import { handleChat } from '@/ai/server/handlers';

/** Streams NDJSON chat events (`application/x-ndjson`), see `ChatEventSchema`. */
export async function POST(request: Request): Promise<Response> {
  return handleChat(request, await getServerDeps());
}
