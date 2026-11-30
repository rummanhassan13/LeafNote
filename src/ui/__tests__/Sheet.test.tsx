import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useState } from 'react';
import { Text } from 'react-native';

import { Button } from '../Button';
import { Sheet } from '../Sheet';

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button label="Open" onPress={() => setOpen(true)} />
      <Sheet visible={open} onClose={() => setOpen(false)} title="Log care">
        <Text>Sheet body</Text>
      </Sheet>
    </>
  );
}

describe('Sheet', () => {
  it('opens and closes via the close button', async () => {
    await render(<Harness />);
    expect(screen.queryByText('Sheet body')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByText('Sheet body')).toBeOnTheScreen();
    expect(screen.getByText('Log care')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByText('Sheet body')).toBeNull());
  });

  it('closes on backdrop tap', async () => {
    const onClose = jest.fn();
    await render(
      <Sheet visible onClose={onClose} title="Move plant">
        <Text>Body</Text>
      </Sheet>,
    );
    // The backdrop is hidden from screen readers (the dialog is modal); sighted users tap it.
    await fireEvent.press(screen.getByTestId('sheet-backdrop', { includeHiddenElements: true }));
    expect(onClose).toHaveBeenCalled();
  });
});
