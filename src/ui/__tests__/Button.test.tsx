import { fireEvent, render, screen } from '@testing-library/react-native';

import { Button } from '../Button';
import { IconButton } from '../IconButton';
import * as haptics from '../haptics';

jest.mock('../haptics', () => ({
  tick: jest.fn(),
  tap: jest.fn(),
  success: jest.fn(),
  warning: jest.fn(),
}));

describe('Button', () => {
  beforeEach(() => jest.clearAllMocks());

  it('is a named button that fires onPress with a haptic', async () => {
    const onPress = jest.fn();
    await render(<Button label="Save" onPress={onPress} />);
    const button = screen.getByRole('button', { name: 'Save' });
    expect(button).toBeEnabled();
    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(haptics.tap).toHaveBeenCalledTimes(1);
  });

  it('supports a success haptic', async () => {
    await render(<Button label="Watered" haptic="success" onPress={() => undefined} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Watered' }));
    expect(haptics.success).toHaveBeenCalled();
  });

  it('does not fire when disabled and exposes disabled state', async () => {
    const onPress = jest.fn();
    await render(<Button label="Save" onPress={onPress} disabled />);
    const button = screen.getByRole('button', { name: 'Save' });
    expect(button).toBeDisabled();
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('shows a spinner, is busy and blocks presses while loading', async () => {
    const onPress = jest.fn();
    await render(<Button label="Saving" onPress={onPress} loading />);
    const button = screen.getByRole('button', { name: 'Saving' });
    expect(button).toBeBusy();
    expect(button).toBeDisabled();
    expect(screen.getByTestId('button-spinner')).toBeOnTheScreen();
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('uses an explicit accessibility label when given', async () => {
    await render(<Button label="Undo" accessibilityLabel="Undo watering" />);
    expect(screen.getByRole('button', { name: 'Undo watering' })).toBeOnTheScreen();
  });
});

describe('IconButton', () => {
  it('requires and exposes a label', async () => {
    const onPress = jest.fn();
    await render(<IconButton icon="settings" accessibilityLabel="Settings" onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Settings' }));
    expect(onPress).toHaveBeenCalled();
  });
});
