import { fireEvent, render, screen } from '@testing-library/react-native';

import { DueRow } from '../DueRow';
import * as haptics from '../haptics';

jest.mock('../haptics', () => ({ tick: jest.fn(), tap: jest.fn(), success: jest.fn(), warning: jest.fn() }));

const handlers = () => ({ onWatered: jest.fn(), onCheckSoil: jest.fn(), onSnooze: jest.fn() });

describe('DueRow', () => {
  it('water reminders lead with "Watered" and confirm with a success haptic', async () => {
    const h = handlers();
    await render(
      <DueRow
        nickname="Basil"
        reminderType="water"
        reason="Hot, dry week on the balcony → 2 days sooner"
        {...h}
      />,
    );
    const buttons = screen.getAllByRole('button');
    expect(buttons[0]).toHaveAccessibleName('Watered Basil');
    expect(screen.getByText('Hot, dry week on the balcony → 2 days sooner')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Watered Basil' }));
    expect(h.onWatered).toHaveBeenCalledTimes(1);
    expect(haptics.success).toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Snooze Basil' }));
    expect(h.onSnooze).toHaveBeenCalledTimes(1);
  });

  it('check reminders lead with "Check soil"', async () => {
    const h = handlers();
    await render(<DueRow nickname="Monty" reminderType="check" reason="Still wet last time" {...h} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons[0]).toHaveAccessibleName('Check soil for Monty');
    expect(screen.getByText('Check soil')).toBeOnTheScreen();
    await fireEvent.press(buttons[0]);
    expect(h.onCheckSoil).toHaveBeenCalledTimes(1);
    expect(h.onWatered).not.toHaveBeenCalled();
  });
});
