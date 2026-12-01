import { getServerDeps } from '@/ai/server/deps';
import { handleHealth } from '@/ai/server/handlers';

/** Active provider/model (dashboard settings over env), and the reason when mocked. Never a key. */
export async function GET(): Promise<Response> {
  return handleHealth(await getServerDeps());
}
