import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';

import { Chip, ChipGroup } from '../Chip';

const options = [
  { value: 'N', label: 'North' },
  { value: 'E', label: 'East' },
  { value: 'S', label: 'South' },
] as const;

type Dir = (typeof options)[number]['value'];

function Single({ onChange }: { onChange: (v: Dir) => void }) {
  const [value, setValue] = useState<Dir | null>('N');
  return (
    <ChipGroup<Dir>
      accessibilityLabel="Window direction"
      options={options}
      value={value}
      onChange={(v) => {
        setValue(v);
        onChange(v);
      }}
    />
  );
}

function Multi({ onChange }: { onChange: (v: Dir[]) => void }) {
  const [value, setValue] = useState<Dir[]>([]);
  return (
    <ChipGroup<Dir>
      mode="multi"
      options={options}
      value={value}
      onChange={(v) => {
        setValue(v);
        onChange(v);
      }}
    />
  );
}

describe('ChipGroup', () => {
  it('single mode selects exactly one radio chip', async () => {
    const onChange = jest.fn();
    await render(<Single onChange={onChange} />);
    expect(screen.getByRole('radio', { name: 'North' })).toBeSelected();
    expect(screen.getByRole('radio', { name: 'East' })).not.toBeSelected();

    await fireEvent.press(screen.getByRole('radio', { name: 'East' }));
    expect(onChange).toHaveBeenLastCalledWith('E');
    expect(screen.getByRole('radio', { name: 'East' })).toBeSelected();
    expect(screen.getByRole('radio', { name: 'East' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'North' })).not.toBeSelected();
  });

  it('multi mode toggles checkbox chips independently', async () => {
    const onChange = jest.fn();
    await render(<Multi onChange={onChange} />);
    await fireEvent.press(screen.getByRole('checkbox', { name: 'North' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'South' }));
    expect(onChange).toHaveBeenLastCalledWith(['N', 'S']);
    expect(screen.getByRole('checkbox', { name: 'North' })).toBeSelected();
    expect(screen.getByRole('checkbox', { name: 'East' })).not.toBeSelected();

    await fireEvent.press(screen.getByRole('checkbox', { name: 'North' }));
    expect(onChange).toHaveBeenLastCalledWith(['S']);
    expect(screen.getByRole('checkbox', { name: 'North' })).not.toBeSelected();
  });

  it('a standalone chip exposes selected state as a button', async () => {
    await render(<Chip label="Pet-safe" selected />);
    expect(screen.getByRole('button', { name: 'Pet-safe' })).toBeSelected();
  });
});
