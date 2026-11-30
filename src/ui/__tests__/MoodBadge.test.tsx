import { render, screen } from '@testing-library/react-native';

import type { PlantMood } from '@/core/types';

import { MoodBadge } from '../MoodBadge';
import { PlantCard } from '../PlantCard';

const cases: [PlantMood, string][] = [
  ['thriving', 'Thriving'],
  ['thirsty', 'Thirsty'],
  ['soggy', 'Soggy'],
  ['stressed', 'Stressed'],
];

describe('MoodBadge', () => {
  it.each(cases)('%s renders a word and an icon, not just colour', async (mood, word) => {
    await render(<MoodBadge mood={mood} />);
    expect(screen.getByText(word)).toBeOnTheScreen();
    expect(screen.getByLabelText(`Mood: ${word}`)).toBeOnTheScreen();
    expect(screen.getByTestId(`mood-${mood}`)).toBeOnTheScreen();
  });
});

describe('PlantCard', () => {
  it('is one pressable with a descriptive label', async () => {
    const onPress = jest.fn();
    await render(
      <PlantCard nickname="Basil" mood="thirsty" zone="Balcony" photoUri="seed:basil" onPress={onPress} />,
    );
    expect(screen.getByRole('button', { name: 'Basil, Thirsty, Balcony' })).toBeOnTheScreen();
  });

  it('marks soggy plants with a water tint', async () => {
    await render(<PlantCard nickname="Aloe" mood="soggy" photoUri="seed:aloe" />);
    expect(screen.getByTestId('plant-card-soggy-tint')).toBeOnTheScreen();
  });
});
