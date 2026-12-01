import { fireEvent, render, screen } from '@testing-library/react-native';

import { PlacementSchema } from '@/ai';
import type { Zone } from '@/core';
import { ThemeProvider } from '@/ui';

import { PlacementQuiz } from '../PlacementQuiz';

async function renderQuiz(props: Partial<Parameters<typeof PlacementQuiz>[0]> = {}) {
  const onSubmit = jest.fn();
  await render(
    <ThemeProvider scheme="light">
      <PlacementQuiz zones={[]} submitLabel="Save" onSubmit={onSubmit} {...props} />
    </ThemeProvider>,
  );
  return onSubmit;
}

const press = (id: string) => fireEvent.press(screen.getByTestId(id));

describe('PlacementQuiz', () => {
  it('walks every step for a window plant and produces a valid Placement + new zone', async () => {
    const onSubmit = await renderQuiz();
    await press('quiz-setting-indoor_window');
    await press('quiz-direction-E');
    await press('quiz-distance-sill');
    await press('quiz-sun-3_6');
    await press('quiz-nearby-heater');
    await press('quiz-potSize-M');
    await press('quiz-material-terracotta');
    await press('quiz-drainage-no');
    await press('quiz-zone-suggest-kitchen');
    await press('quiz-submit');
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const result = onSubmit.mock.calls[0][0];
    expect(PlacementSchema.safeParse(result.placement).success).toBe(true);
    expect(result).toEqual({
      placement: {
        setting: 'indoor_window',
        window: { direction: 'E', distance: 'sill' },
        sunHours: '3_6',
        nearby: 'heater',
        pot: { size: 'M', material: 'terracotta', drainage: false },
      },
      newZoneName: 'Kitchen',
    });
  });

  it('skips window and pot questions for a plant in the ground and can pick an existing zone', async () => {
    const garden: Zone = {
      id: 'z1',
      name: 'Garden',
      defaultSetting: 'outdoor_ground',
      createdAt: '2026-01-01T00:00:00Z',
    };
    const onSubmit = await renderQuiz({ zones: [garden] });
    await press('quiz-setting-outdoor_ground');
    await press('quiz-sun-6_plus');
    expect(screen.queryByTestId('quiz-potSize-S')).toBeNull();
    // Zone preselected from the matching setting.
    await press('quiz-submit');
    const result = onSubmit.mock.calls[0][0];
    expect(result.zoneId).toBe('z1');
    expect(result.placement.pot).toBeNull();
    expect(result.placement.window).toBeNull();
    expect(PlacementSchema.safeParse(result.placement).success).toBe(true);
  });

  it('prefills answers when editing and can go back', async () => {
    const onCancel = jest.fn();
    const onSubmit = await renderQuiz({
      askZone: false,
      onCancel,
      initial: {
        setting: 'balcony',
        window: null,
        sunHours: '1_3',
        nearby: 'none',
        pot: { size: 'L', material: 'ceramic', drainage: true },
      },
    });
    await press('quiz-back');
    expect(onCancel).toHaveBeenCalled();
    for (let i = 0; i < 5; i++) await press('quiz-next');
    await press('quiz-submit');
    expect(onSubmit.mock.calls[0][0].placement).toEqual({
      setting: 'balcony',
      window: null,
      sunHours: '1_3',
      nearby: 'none',
      pot: { size: 'L', material: 'ceramic', drainage: true },
    });
  });
});
