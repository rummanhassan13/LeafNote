import { render, screen } from '@testing-library/react-native';

import { PlantPhoto, seedKeyFromUri } from '../seedPhotos';

describe('PlantPhoto', () => {
  it('renders the illustration for seed:basil', async () => {
    await render(
      <PlantPhoto uri="seed:basil" accessibilityLabel="Photo of Basil" style={{ width: 100, height: 100 }} />,
    );
    expect(screen.getByTestId('seed-photo-basil')).toBeOnTheScreen();
    expect(screen.queryByTestId('plant-photo-image')).toBeNull();
    expect(screen.getByRole('img', { name: 'Photo of Basil' })).toBeOnTheScreen();
  });

  it('falls back to a generic illustration for unknown seeds and missing uris', async () => {
    expect(seedKeyFromUri('seed:cactus')).toBe('generic');
    await render(<PlantPhoto uri={null} />);
    // Decorative (no label) photos are hidden from assistive tech.
    expect(screen.getByTestId('seed-photo-generic', { includeHiddenElements: true })).toBeOnTheScreen();
  });

  it('uses expo-image for real photos', async () => {
    await render(<PlantPhoto uri="file:///docs/basil.jpg" />);
    expect(screen.getByTestId('plant-photo-image', { includeHiddenElements: true })).toBeOnTheScreen();
  });
});
