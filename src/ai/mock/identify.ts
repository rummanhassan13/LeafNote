import type { IdentifyRequest, IdentifyResponse, SpeciesCandidate } from '../schemas';
import { findSpecies, SPECIES, type SpeciesFixture } from './species';
import { stableHash } from './util';

function candidate(s: SpeciesFixture, confidence: number): SpeciesCandidate {
  return {
    commonName: s.commonName,
    scientificName: s.scientificName,
    confidence: Math.round(confidence * 100) / 100,
  };
}

/** Pick `count` distinct species starting from a hash, skipping `exclude`. */
function pickDistinct(hash: number, count: number, exclude: Set<string>): SpeciesFixture[] {
  const out: SpeciesFixture[] = [];
  const n = SPECIES.length;
  // 7 is coprime with any plausible fixture count that is not a multiple of 7; fall back to +1 walk.
  for (let i = 0; out.length < count && i < n * 2; i++) {
    const s = SPECIES[(hash + i * (n % 7 === 0 ? 1 : 7)) % n];
    if (!exclude.has(s.key)) {
      exclude.add(s.key);
      out.push(s);
    }
  }
  return out;
}

/**
 * Deterministic offline identification.
 * - A `hint` naming a known species ("seed:basil", "my-basil.jpg") ranks it first at ~0.9.
 * - Otherwise three distinct species are chosen from a stable hash of the image data.
 */
export function mockIdentify(req: Pick<IdentifyRequest, 'imageBase64' | 'hint'>): IdentifyResponse {
  const hash = stableHash(req.imageBase64 || '');
  const hinted = req.hint ? findSpecies(req.hint.replace(/^seed:/i, '').replace(/[-_.]/g, ' ')) : null;
  const exclude = new Set<string>();
  let candidates: SpeciesCandidate[];
  if (hinted) {
    exclude.add(hinted.key);
    const [b, c] = pickDistinct(hash, 2, exclude);
    candidates = [candidate(hinted, 0.88 + (hash % 8) / 100), candidate(b, 0.06), candidate(c, 0.03)];
  } else {
    const [a, b, c] = pickDistinct(hash, 3, exclude);
    const top = 0.55 + (hash % 30) / 100; // 0.55..0.84
    const second = Math.min(top - 0.05, 0.1 + ((hash >>> 5) % 15) / 100);
    const third = Math.min(second - 0.01, 0.04 + ((hash >>> 9) % 5) / 100);
    candidates = [candidate(a, top), candidate(b, second), candidate(c, third)];
  }
  candidates.sort((x, y) => y.confidence - x.confidence);
  return { candidates, source: 'mock' };
}
