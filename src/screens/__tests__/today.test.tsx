import { fireEvent, render, screen } from '@testing-library/react-native';

import TodayScreen from '../../../app/(tabs)/index';
import { useAppStore } from '@/state';
import { ReceiptHost, ThemeProvider } from '@/ui';

import { addThirstyBasil, bootStore } from './helpers';

jest.mock('@/ai/fetch', () => ({ getAIClient: jest.fn() }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false },
}));

function renderToday() {
  return render(
    <ThemeProvider scheme="light">
      <ReceiptHost>
        <TodayScreen />
      </ReceiptHost>
    </ThemeProvider>,
  );
}

describe('Today', () => {
  beforeEach(bootStore);

  it('shows an empty state without plants', async () => {
    await renderToday();
    expect(await screen.findByText('Your windowsill is waiting.')).toBeTruthy();
  });

  it('renders due rows and Watered pushes a receipt, then asks about the soil', async () => {
    const basil = await addThirstyBasil();
    await renderToday();
    expect(await screen.findByTestId(`due-row-${basil.id}`)).toBeTruthy();
    expect(screen.getByTestId('brief-headline')).toBeTruthy();

    await fireEvent.press(screen.getByTestId(`watered-${basil.id}`));
    expect((await screen.findAllByText('Watered Basil')).length).toBeGreaterThanOrEqual(2); // receipt + sheet title
    expect(screen.getByTestId('receipt-undo')).toBeTruthy();
    expect(useAppStore.getState().data!.events.filter((e) => e.type === 'watered')).toHaveLength(2);

    await fireEvent.press(screen.getByTestId('soil-option-dry'));
    expect((await screen.findByTestId('quick-care-confirmation')).props.children).toMatch(
      /^Got it — next drink/,
    );
    const latest = useAppStore
      .getState()
      .data!.events.filter((e) => e.type === 'watered')
      .sort((a, b) => (a.at < b.at ? 1 : -1))[0];
    expect(latest.soilReading).toBe('dry');
  });

  it('Undo on the receipt removes the watering', async () => {
    const basil = await addThirstyBasil();
    await renderToday();
    await fireEvent.press(await screen.findByTestId(`watered-${basil.id}`));
    await fireEvent.press(screen.getByTestId('receipt-undo'));
    expect(useAppStore.getState().data!.events.filter((e) => e.type === 'watered')).toHaveLength(1);
  });
});
