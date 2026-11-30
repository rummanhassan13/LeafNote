import { fireEvent, render, screen } from '@testing-library/react-native';

import type { SoilReading } from '@/core/types';

import { SoilReadingPicker } from '../SoilReadingPicker';

describe('SoilReadingPicker', () => {
  it('asks the question and returns each reading', async () => {
    const onSelect = jest.fn();
    await render(<SoilReadingPicker onSelect={onSelect} />);
    expect(screen.getByText('How was the soil?')).toBeOnTheScreen();
    const expected: [string, SoilReading][] = [
      ['Bone dry', 'bone_dry'],
      ['Dry', 'dry'],
      ['Slightly damp', 'slightly_damp'],
      ['Still wet', 'still_wet'],
    ];
    for (const [label, reading] of expected) {
      await fireEvent.press(screen.getByRole('radio', { name: new RegExp(`^${label}\\.`) }));
      expect(onSelect).toHaveBeenLastCalledWith(reading);
    }
    expect(onSelect).toHaveBeenCalledTimes(4);
  });

  it('marks the current value as selected', async () => {
    await render(<SoilReadingPicker onSelect={() => undefined} value="dry" />);
    expect(screen.getByRole('radio', { name: /^Dry\./ })).toBeSelected();
    expect(screen.getByRole('radio', { name: /^Still wet\./ })).not.toBeSelected();
  });
});
