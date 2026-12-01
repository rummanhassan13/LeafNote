import type { Level, Placement, Season } from '@/core/types';

import {
  ProfileAIOutputSchema,
  type ClimateSummary,
  type ProfileAIOutput,
  type ProfileRequest,
} from '../schemas';
import { spotName } from './alertCopy';
import { findSpecies, GENERIC_SPECIES, seasonMonthsFor, type SpeciesFixture } from './species';
import { article, describeSpot, directionLabel, MATERIAL_LABEL, SUN_LABEL } from './util';

const SEASONS: Season[] = ['spring', 'summer', 'autumn', 'winter'];
const LEVELS: Level[] = ['low', 'medium', 'high'];

function bump(level: Level, by: number): Level {
  return LEVELS[Math.max(0, Math.min(2, LEVELS.indexOf(level) + by))];
}

const isOutdoor = (p: Placement) =>
  p.setting === 'balcony' || p.setting === 'outdoor_pot' || p.setting === 'outdoor_ground';

/** Multipliers applied to the species' base intervals for this exact spot. */
function intervalFactors(p: Placement, climate: ClimateSummary | null): Record<Season, number> {
  const f: Record<Season, number> = { spring: 1, summer: 1, autumn: 1, winter: 1 };
  const all = (m: number) => SEASONS.forEach((s) => (f[s] *= m));

  if (p.pot) {
    if (p.pot.material === 'terracotta') all(0.85);
    if (p.pot.material === 'grow_bag') all(0.85);
    if (p.pot.material === 'ceramic') all(1.05);
    if (p.pot.size === 'S') all(0.85);
    if (p.pot.size === 'L') all(1.15);
    if (!p.pot.drainage) all(1.15);
  } else {
    all(1.3); // in the ground: deeper root run holds moisture longer
  }

  if (p.sunHours === 'none') all(1.2);
  if (p.sunHours === '6_plus') all(0.9);
  if (p.window?.distance === 'across_room') all(1.15);

  if (isOutdoor(p)) {
    f.summer *= 0.75;
    f.spring *= 0.9;
    f.winter *= 1.2;
  }
  if (p.nearby === 'heater') f.winter *= 0.85;
  if (p.nearby === 'ac') f.summer *= 0.95;

  if (climate) {
    const days = [climate.today, ...climate.next3Days].filter((d) => d != null);
    const hottest = days.reduce((m, d) => Math.max(m, d.tempMaxC), -Infinity);
    if (hottest >= 30) {
      f.summer *= 0.85;
      if (climate.season !== 'summer') f[climate.season] *= isOutdoor(p) ? 0.85 : 0.95;
    }
    const coldest = days.reduce((m, d) => Math.min(m, d.tempMinC), Infinity);
    if (coldest <= 5 && isOutdoor(p)) f.winter *= 1.15;
  }
  return f;
}

function clampDays(n: number): number {
  return Math.max(1, Math.min(45, Math.round(n)));
}

function placementTips(
  s: SpeciesFixture,
  p: Placement,
  zoneName: string,
  climate: ClimateSummary | null,
): string[] {
  const tips: string[] = [];
  const name = s.commonName;
  const sun = SUN_LABEL[p.sunHours];

  // Light vs. this spot.
  if (p.window) {
    const dir = directionLabel(p.window.direction);
    const win = dir ? `${dir} window` : 'window';
    if (s.lightNeed === 'full_sun' && (p.sunHours === 'none' || p.sunHours === '1_3')) {
      tips.push(
        `${name} wants full sun but this ${win} in the ${spotName(zoneName)} gives ${sun}; move it to your sunniest sill or outdoors if you can.`,
      );
    } else if (
      (s.lightNeed === 'low' || s.lightNeed === 'medium') &&
      p.sunHours === '6_plus' &&
      p.window.distance === 'sill'
    ) {
      tips.push(
        `On the sill of ${article(win)} ${win} with ${sun} the leaves can scorch; pull it back about a metre or add a sheer curtain.`,
      );
    } else if (p.window.distance === 'across_room' && s.lightNeed !== 'low') {
      tips.push(
        `Across the room from the ${win}, light drops off fast; moving it within a metre would help it grow.`,
      );
    } else {
      tips.push(
        `The ${win} in the ${spotName(zoneName)} (${sun}) suits its ${s.lightNeed.replace('_', ' ')} light needs; keep it there.`,
      );
    }
    if (s.rotateEveryDays > 0) {
      tips.push(
        `Give it a quarter turn every ${s.rotateEveryDays} days so it does not lean toward the ${win}.`,
      );
    }
  } else if (isOutdoor(p)) {
    if (s.outdoorPlant || s.lightNeed === 'full_sun') {
      tips.push(
        `With ${sun} on the ${spotName(zoneName)}, it gets the light it loves; water in the morning, not the evening.`,
      );
    } else {
      tips.push(
        `${name} is usually grown indoors; on the ${spotName(zoneName)} keep it out of afternoon sun and bring it in below ${s.idealTempC.min}°C.`,
      );
    }
    tips.push(`Outdoors, wind and sun dry pots quickly; check the soil more often on hot or breezy days.`);
  } else {
    if (s.lightNeed === 'full_sun' || s.lightNeed === 'bright_indirect') {
      tips.push(
        `Away from a window in the ${spotName(zoneName)} (${sun}) it will stretch; a bright window spot would suit it better.`,
      );
    } else {
      tips.push(
        `It copes with the lower light in the ${spotName(zoneName)}; expect slower growth and water less often.`,
      );
    }
  }

  // Pot.
  if (p.pot) {
    const mat = MATERIAL_LABEL[p.pot.material];
    if (!p.pot.drainage) {
      tips.push(
        `The ${mat} pot has no drainage hole, so water sits at the roots: add less water, tip out any excess, or repot into one with a hole.`,
      );
    } else if (p.pot.material === 'terracotta') {
      tips.push(
        `Terracotta breathes and dries out faster than plastic, so check this pot a day or two sooner.`,
      );
    } else if (p.pot.material === 'grow_bag') {
      tips.push(`The fabric grow bag drains and dries quickly; in warm weather check it daily.`);
    } else if (p.pot.size === 'S') {
      tips.push(`A small ${mat} pot holds little water; check it more often, especially in warm spells.`);
    } else if (p.pot.size === 'L') {
      tips.push(
        `The large ${mat} pot holds moisture for a while; always check below the surface before watering.`,
      );
    }
  } else {
    tips.push(
      `In the ground it can root deeply; water deeply but less often, and mulch to keep moisture in.`,
    );
  }

  // Nearby sources.
  if (p.nearby === 'heater') {
    tips.push(
      `The nearby heater dries the air and soil; keep it at least a metre away and raise humidity with a pebble tray or grouped plants.`,
    );
  } else if (p.nearby === 'ac') {
    tips.push(
      `Cold drafts from the AC can cause leaf drop; angle the vent away or move it out of the airflow.`,
    );
  }

  // Climate.
  if (climate?.today) {
    if (climate.today.tempMaxC >= 30 && isOutdoor(p)) {
      tips.push(
        `It is hot in ${climate.city || 'your area'} right now (${Math.round(climate.today.tempMaxC)}°C); give afternoon shade and check it every morning.`,
      );
    } else if (climate.today.humidityMeanPct < 40 && !isOutdoor(p) && s.humidityNeed === 'high') {
      tips.push(
        `Air is dry at the moment (${Math.round(climate.today.humidityMeanPct)}% humidity); mist or group it with other plants.`,
      );
    }
  }

  if (tips.length < 3) tips.push(s.generalTip);
  if (tips.length < 3) tips.push(s.checkMethod);
  if (tips.length < 3) tips.push(s.waterAmountHint);
  return tips.slice(0, 5);
}

/** Species fixture adjusted to the placement and climate. Always schema-valid. */
export function mockProfile(req: ProfileRequest): ProfileAIOutput {
  const known = findSpecies(req.species.scientificName) ?? findSpecies(req.species.commonName) ?? null;
  const s = known ?? GENERIC_SPECIES;
  const p = req.placement;
  const factors = intervalFactors(p, req.climate);

  const base = {} as Record<Season, number>;
  for (const season of SEASONS) base[season] = clampDays(s.baseWaterIntervalDays[season] * factors[season]);

  let rotRisk = s.rotRisk;
  if (p.pot && !p.pot.drainage) rotRisk = bump(rotRisk, 1);
  if (p.pot?.material === 'terracotta' || p.pot?.material === 'grow_bag') rotRisk = bump(rotRisk, -1);
  let humidityNeed = s.humidityNeed;
  if (p.nearby === 'heater' && humidityNeed === 'low') humidityNeed = 'medium';

  const commonName = known ? s.commonName : req.species.commonName;
  const scientificName = known ? s.scientificName : req.species.scientificName || 'Unknown';
  const spot = describeSpot(p, req.zoneName);
  const season = req.climate.season;
  const summary = `${commonName} ${spot}, with ${SUN_LABEL[p.sunHours]}. Expect to water about every ${base[season]} days this ${season}; check the soil first.`;

  const profile: ProfileAIOutput = {
    commonName,
    scientificName,
    confidence: known ? 0.9 : 0.5,
    summary,
    lightNeed: s.lightNeed,
    idealTempC: { ...s.idealTempC },
    humidityNeed,
    droughtTolerance: s.droughtTolerance,
    rotRisk,
    baseWaterIntervalDays: base,
    checkMethod: s.checkMethod,
    waterAmountHint:
      p.pot && !p.pot.drainage
        ? `${s.waterAmountHint} Without a drainage hole, use about half as much.`
        : s.waterAmountHint,
    fertilizeEveryDays: s.fertilizeEveryDays,
    growingSeasonMonths: seasonMonthsFor(s.growingSeasonMonths, req.climate.hemisphere),
    repotEveryMonths: p.pot
      ? p.pot.size === 'S'
        ? Math.max(6, Math.round(s.repotEveryMonths * 0.75))
        : s.repotEveryMonths
      : 120,
    rotateEveryDays: isOutdoor(p) ? 0 : s.rotateEveryDays,
    toxicToPets: s.toxicToPets,
    placementTips: placementTips(s, p, req.zoneName, req.climate),
    commonProblems: s.commonProblems.map((c) => ({ ...c })),
  };
  return ProfileAIOutputSchema.parse(profile);
}
