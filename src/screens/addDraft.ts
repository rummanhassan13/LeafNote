/**
 * In-progress "add plant" answers shared by the add-flow routes.
 * Lives only in memory: a refresh mid-flow simply starts again.
 */
import { router, useNavigation } from 'expo-router';
import { create } from 'zustand';

import { SPECIES } from '@/ai/mock';
import type { SpeciesRef } from '@/core';

export interface DraftPhoto {
  uri: string;
  base64: string;
  mimeType: string;
  /** Seed key / filename hint for the identifier (mock uses it). */
  hint?: string;
}

interface AddDraftState {
  photo: DraftPhoto | null;
  species: SpeciesRef | null;
  nickname: string;
  set(patch: Partial<Pick<AddDraftState, 'photo' | 'species' | 'nickname'>>): void;
  reset(): void;
}

export const useAddDraft = create<AddDraftState>((set) => ({
  photo: null,
  species: null,
  nickname: '',
  set: (patch) => set(patch),
  reset: () => set({ photo: null, species: null, nickname: '' }),
}));

/** Demo photos that work without a camera (web/e2e): bundled illustrations + a hint for identification. */
export const SAMPLE_PHOTOS = [
  { key: 'monstera', label: 'Monstera' },
  { key: 'basil', label: 'Basil' },
  { key: 'pothos', label: 'Pothos' },
  { key: 'snake_plant', label: 'Snake plant' },
  { key: 'aloe', label: 'Aloe' },
  { key: 'rose', label: 'Rose' },
] as const;

/** Any ≥16-char base64 satisfies the identify contract; the mock ranks by `hint`. */
const PLACEHOLDER_BASE64 = 'bGVhZm5vdGUtc2FtcGxlLXBob3Rv';

export function samplePhoto(key: string): DraftPhoto {
  return { uri: `seed:${key}`, base64: PLACEHOLDER_BASE64, mimeType: 'image/jpeg', hint: `seed:${key}` };
}

/** Species names matching what the user typed (for suggestions). */
export function speciesSuggestions(
  query: string,
  limit = 5,
): { commonName: string; scientificName: string }[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  return SPECIES.filter(
    (s) =>
      s.commonName.toLowerCase().includes(q) ||
      s.scientificName.toLowerCase().includes(q) ||
      s.aliases.some((a) => a.includes(q)),
  )
    .slice(0, limit)
    .map((s) => ({ commonName: s.commonName, scientificName: s.scientificName }));
}

/** Returns a function that closes the whole add flow (the modal) and returns to where the user came from. */
export function useCloseAddFlow(): () => void {
  const navigation = useNavigation();
  return () => {
    const parent = navigation.getParent();
    if (parent?.canGoBack()) parent.goBack();
    else router.replace('/');
  };
}
