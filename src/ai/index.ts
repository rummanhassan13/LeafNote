/**
 * Public, platform-agnostic AI surface for screens. (`getAIClient` lives in `@/ai/fetch`
 * because it pulls in Expo modules; server code lives in `@/ai/server/*`.)
 */
export {
  createAIClient,
  type AIClient,
  type AIClientOptions,
  type CallOptions,
  type FetchLike,
} from './client';
export { buildChatContext, buildClimateSummary, weatherText } from './context';
export { summarizeAction } from './actions';
export * from './schemas';
export { mockAlertCopy, mockBrief, mockIdentify, mockProfile, mockChatEvents, alertKey } from './mock';
