import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';

import { Receipt, ReceiptHost, useReceipts } from '../Receipt';

describe('Receipt', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('Undo calls onUndo then dismisses', async () => {
    const onUndo = jest.fn();
    const onDismiss = jest.fn();
    await render(
      <Receipt
        label="Watered Basil"
        before="Due today"
        after="Next in 3 days"
        onUndo={onUndo}
        onDismiss={onDismiss}
      />,
    );
    expect(screen.getByText('Due today → Next in 3 days')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Undo: Watered Basil' }));
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    // Timer firing later must not dismiss twice.
    await act(async () => {
      jest.advanceTimersByTime(7000);
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('auto-dismisses after ~6 s', async () => {
    const onDismiss = jest.fn();
    await render(<Receipt label="Snoozed Pothos" onDismiss={onDismiss} />);
    await act(async () => {
      jest.advanceTimersByTime(5900);
    });
    expect(onDismiss).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(200);
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('ReceiptHost shows pushed receipts and removes them after the timeout', async () => {
    const onUndo = jest.fn();
    function Pusher() {
      const { push } = useReceipts();
      return (
        <Pressable role="button" onPress={() => push({ label: 'Logged watering for 3 plants', onUndo })}>
          <Text>Push</Text>
        </Pressable>
      );
    }
    await render(
      <ReceiptHost>
        <Pusher />
      </ReceiptHost>,
    );
    await fireEvent.press(screen.getByText('Push'));
    expect(screen.getByText('Logged watering for 3 plants')).toBeOnTheScreen();
    await act(async () => {
      jest.advanceTimersByTime(6100);
    });
    expect(screen.queryByText('Logged watering for 3 plants')).toBeNull();
    expect(onUndo).not.toHaveBeenCalled();
  });
});
