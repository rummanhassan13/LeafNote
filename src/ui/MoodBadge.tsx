import type { StyleProp, ViewStyle } from 'react-native';

import type { PlantMood } from '@/core/types';

import { Badge, type BadgeTone } from './Badge';
import type { IconName } from './icons';

export const moodMeta: Record<
  PlantMood,
  { label: string; icon: IconName; tone: BadgeTone; description: string }
> = {
  thriving: { label: 'Thriving', icon: 'leaf', tone: 'moss', description: 'Happy where it is' },
  thirsty: { label: 'Thirsty', icon: 'wilt', tone: 'clay', description: 'Due for water' },
  soggy: { label: 'Soggy', icon: 'drops', tone: 'water', description: 'Soil is staying wet' },
  stressed: { label: 'Stressed', icon: 'alert', tone: 'danger', description: 'Weather is hard on it' },
};

export interface MoodBadgeProps {
  mood: PlantMood;
  style?: StyleProp<ViewStyle>;
}

/** Mood as icon + word — never colour alone. */
export function MoodBadge({ mood, style }: MoodBadgeProps) {
  const m = moodMeta[mood];
  return (
    <Badge
      label={m.label}
      icon={m.icon}
      tone={m.tone}
      accessibilityLabel={`Mood: ${m.label}`}
      style={style}
      testID={`mood-${mood}`}
    />
  );
}
