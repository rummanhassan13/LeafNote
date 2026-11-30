/** Offline mock provider: pure TS, safe to import on the client and in tests. */
export { mockIdentify } from './identify';
export { mockProfile } from './profile';
export { mockBrief } from './brief';
export { alertKey, mockAlertCopy } from './alertCopy';
export {
  mockChatEvents,
  mockChatStream,
  runMockChat,
  type MockChatResult,
  type ProposedReceipt,
} from './chat';
export { SPECIES, GENERIC_SPECIES, findSpecies, getSpeciesByKey, type SpeciesFixture } from './species';
