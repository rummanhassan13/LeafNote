/**
 * Receipt text for proposed actions, e.g. "Moved Monstera to Bedroom".
 * Pure; used by the LLM tool adapter and available to the UI.
 */
import type { ProposedAction } from '@/core/types';

import { joinList, MATERIAL_LABEL, SUN_LABEL } from './mock/util';
import type { ChatContext } from './schemas';

const NOUN: Record<Extract<ProposedAction, { kind: 'logCare' }>['eventType'], string> = {
  watered: 'watering',
  checked: 'soil check',
  fertilized: 'feeding',
  rotated: 'rotation',
  repotted: 'repotting',
  photo: 'photo',
};

type Ctx = Pick<ChatContext, 'plants' | 'zones'>;

function names(ids: string[], ctx: Ctx): string {
  const list = ids.map((id) => {
    const p = ctx.plants.find((x) => x.id === id);
    return p ? p.nickname || p.commonName : 'a plant';
  });
  if (list.length > 3) {
    const zones = new Set(ids.map((id) => ctx.plants.find((x) => x.id === id)?.zoneName));
    return zones.size === 1 && [...zones][0]
      ? `${list.length} ${[...zones][0]} plants`
      : `${list.length} plants`;
  }
  return joinList(list);
}

export function summarizeAction(action: ProposedAction, ctx: Ctx): string {
  switch (action.kind) {
    case 'logCare':
      return `Logged ${NOUN[action.eventType]} for ${names(action.plantIds, ctx)}`;
    case 'movePlant': {
      const zone = action.toZoneId
        ? ctx.zones.find((z) => z.id === action.toZoneId)?.name
        : action.toZoneName;
      return `Moved ${names([action.plantId], ctx)} to ${zone ?? 'a new spot'}`;
    }
    case 'updatePlacement': {
      const bits: string[] = [];
      const p = action.placement;
      if (p.sunHours) bits.push(SUN_LABEL[p.sunHours]);
      if (p.nearby)
        bits.push(
          p.nearby === 'none'
            ? 'away from heater/AC'
            : p.nearby === 'heater'
              ? 'near a heater'
              : 'near the AC',
        );
      if (p.window) bits.push('window spot');
      if (p.pot) bits.push(`${MATERIAL_LABEL[p.pot.material]} pot`);
      if (p.setting && !p.window) bits.push(p.setting.replace(/_/g, ' '));
      return `Updated ${names([action.plantId], ctx)}${bits.length ? `: ${bits.join(', ')}` : "'s spot"}`;
    }
    case 'snooze':
      return `Snoozed ${names(action.plantIds, ctx)} for ${action.days} day${action.days === 1 ? '' : 's'}`;
    case 'regenerateProfile':
      return `Regenerating ${names([action.plantId], ctx)}'s care plan`;
  }
}
