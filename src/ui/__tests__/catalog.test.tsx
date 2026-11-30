import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text as RNText } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import {
  AlertCard,
  AllDone,
  Badge,
  Card,
  ChatBubble,
  ChatEmpty,
  Divider,
  EmptyPlants,
  EmptyState,
  Icon,
  iconNames,
  LightLevel,
  ListRow,
  NoAlerts,
  Onboarding,
  PlantCard,
  Screen,
  SectionHeader,
  SeedIllustration,
  seedPhotoKeys,
  SegmentedControl,
  Skeleton,
  SoilIllustration,
  Stat,
  Switch,
  Tag,
  Text,
  TextField,
  ThemeProvider,
  useTheme,
} from '..';

function Catalog() {
  return (
    <Screen
      title="Today"
      eyebrow="Tuesday, 3 June"
      subtitle="Two plants want you."
      right={<Badge label="2" />}
    >
      <SectionHeader title="Due today" meta="2" action={{ label: 'See all', onPress: () => undefined }} />
      <Card variant="raised">
        <Text variant="display">Display</Text>
        <Text variant="number">24</Text>
      </Card>
      <Divider />
      <ListRow label="Morning brief" value="08:00" onPress={() => undefined} />
      <ListRow label="Notifications" switchValue onSwitchChange={() => undefined} />
      <Switch value={false} onValueChange={() => undefined} accessibilityLabel="Dark mode" />
      <TextField label="Nickname" helper="What you call it" />
      <TextField label="City" error="We couldn't find that city" />
      <AlertCard
        units="F"
        onDismiss={() => undefined}
        alert={{
          type: 'heatwave',
          severity: 'warning',
          title: 'Heatwave on the balcony',
          message: 'Three days above 35°.',
          advice: ['Water early', 'Shade the basil'],
          metric: { label: 'Max', value: 37, unit: '°C' },
          plantNames: ['Basil', 'Rosa'],
        }}
      />
      <EmptyState
        illustration="plants"
        title="No plants yet"
        body="Add your first."
        action={{ label: 'Add a plant', onPress: () => undefined }}
      />
      <ChatBubble from="user" text="I watered the balcony" />
      <ChatBubble
        from="assistant"
        text="Logged."
        receipt={{ label: 'Watered 3 plants', onUndo: () => undefined }}
      />
      <ChatBubble from="assistant" pending />
      <Skeleton height={20} />
      <Stat value={3} label="plants due" />
      <Tag label="Balcony" icon="location" />
      <SegmentedControl
        options={[
          { value: 'C', label: '°C' },
          { value: 'F', label: '°F' },
        ]}
        value="C"
        onChange={() => undefined}
        accessibilityLabel="Units"
      />
      {(['thriving', 'thirsty', 'soggy', 'stressed'] as const).map((m) => (
        <PlantCard
          key={m}
          nickname={m}
          mood={m}
          photoUri="seed:monstera"
          layout={m === 'soggy' ? 'wide' : 'tall'}
        />
      ))}
      <EmptyPlants />
      <AllDone />
      <NoAlerts />
      <ChatEmpty />
      <Onboarding />
      {(['low', 'medium', 'bright_indirect', 'full_sun'] as const).map((l) => (
        <LightLevel key={l} level={l} />
      ))}
      {(['bone_dry', 'dry', 'slightly_damp', 'still_wet'] as const).map((r) => (
        <SoilIllustration key={r} reading={r} />
      ))}
      {[...seedPhotoKeys, 'generic' as const].map((k) => (
        <SeedIllustration key={k} seedKey={k} />
      ))}
      {iconNames.map((n) => (
        <Icon key={n} name={n} />
      ))}
    </Screen>
  );
}

function SchemeProbe() {
  const { scheme, colors } = useTheme();
  return <RNText>{`${scheme}:${colors.paper}`}</RNText>;
}

describe('component catalog', () => {
  let errorSpy: jest.SpyInstance;
  beforeEach(() => {
    errorSpy = jest.spyOn(console, 'error');
  });
  afterEach(() => errorSpy.mockRestore());

  it.each(['light', 'dark'] as const)('renders every component in %s mode without errors', async (scheme) => {
    await render(
      <SafeAreaProvider>
        <ThemeProvider scheme={scheme}>
          <Catalog />
          <SchemeProbe />
        </ThemeProvider>
      </SafeAreaProvider>,
    );
    expect(screen.getByText(new RegExp(`^${scheme}:`))).toBeOnTheScreen();
    expect(screen.getByRole('heading', { name: 'Today' })).toBeOnTheScreen();
    expect(screen.getByText('Warning')).toBeOnTheScreen();
    expect(screen.getByText('99°F')).toBeOnTheScreen();
    expect(screen.getByRole('switch', { name: 'Notifications' })).toBeChecked();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('ListRow toggles its switch from the whole row', async () => {
    const onChange = jest.fn();
    await render(<ListRow label="Rain alerts" switchValue={false} onSwitchChange={onChange} />);
    await fireEvent.press(screen.getByRole('switch', { name: 'Rain alerts' }));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('SegmentedControl reports changes', async () => {
    const onChange = jest.fn();
    await render(
      <SegmentedControl
        options={[
          { value: 'C', label: 'Celsius' },
          { value: 'F', label: 'Fahrenheit' },
        ]}
        value="C"
        onChange={onChange}
      />,
    );
    expect(screen.getByRole('radio', { name: 'Celsius' })).toBeSelected();
    await fireEvent.press(screen.getByRole('radio', { name: 'Fahrenheit' }));
    expect(onChange).toHaveBeenCalledWith('F');
  });
});
