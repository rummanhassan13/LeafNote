import { fireEvent, render, screen } from '@testing-library/react-native';

import AssistantScreen from '../../../app/(tabs)/assistant';
import { useAppStore } from '@/state';
import { ThemeProvider } from '@/ui';

import { addThirstyBasil, bootStore } from './helpers';

jest.mock('@/ai/fetch', () => ({ getAIClient: jest.fn() }));

describe('Assistant', () => {
  beforeEach(bootStore);

  it('sends a message, applies the action and shows an undoable receipt (mock AI)', async () => {
    await addThirstyBasil();
    await render(
      <ThemeProvider scheme="light">
        <AssistantScreen />
      </ThemeProvider>,
    );
    expect(screen.getByText('“Watered the basil.” That’s all it takes.')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('assistant-input'), 'Watered all balcony plants');
    await fireEvent.press(screen.getByTestId('assistant-send'));
    expect(await screen.findByTestId('receipt-undo')).toBeTruthy();
    expect(screen.getByText('Watered all balcony plants')).toBeTruthy();
    expect(useAppStore.getState().data!.events.filter((e) => e.type === 'watered')).toHaveLength(2);

    await fireEvent.press(screen.getByTestId('receipt-undo'));
    expect(await screen.findByText('Undone')).toBeTruthy();
    expect(useAppStore.getState().data!.events.filter((e) => e.type === 'watered')).toHaveLength(1);
  });
});
