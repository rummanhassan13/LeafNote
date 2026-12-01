/**
 * City search (debounced Open-Meteo geocoding) plus "Use my location once".
 * Coordinates are rounded to 1 decimal (~11 km) before they are stored.
 */
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import * as ExpoLocation from 'expo-location';

import type { Location } from '@/core';
import { getServices } from '@/state';
import { Button, Divider, Icon, Text, TextField, Touchable, radii, spacing, useTheme } from '@/ui';
import { locationFromCoords, MIN_QUERY_LENGTH } from '@/weather';

export interface CitySearchProps {
  onSelect: (location: Location) => void;
  /** Currently chosen location, highlighted when it shows up in results. */
  selected?: Location | null;
  autoFocus?: boolean;
}

const DEBOUNCE_MS = 320;

/** One-time GPS fix → rounded Location (labelled via reverse geocoding on native when possible). */
export async function locateOnce(): Promise<Location> {
  const perm = await ExpoLocation.requestForegroundPermissionsAsync();
  if (perm.status !== 'granted') throw new Error('Location permission was not granted.');
  const pos = await ExpoLocation.getCurrentPositionAsync({ accuracy: ExpoLocation.Accuracy.Low });
  const { latitude, longitude } = pos.coords;
  let label: string | undefined;
  let country: string | undefined;
  if (Platform.OS !== 'web') {
    try {
      const [place] = await ExpoLocation.reverseGeocodeAsync({ latitude, longitude });
      if (place) {
        label = [place.city ?? place.subregion ?? place.region, place.country].filter(Boolean).join(', ');
        country = place.country ?? undefined;
      }
    } catch {
      // Label stays "Current location".
    }
  }
  return locationFromCoords(latitude, longitude, { label, country });
}

export function CitySearch({ onSelect, selected, autoFocus }: CitySearchProps) {
  const { colors } = useTheme();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Location[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    const q = query.trim();
    if (q.length < MIN_QUERY_LENGTH) return;
    const t = setTimeout(() => {
      controller.current?.abort();
      const c = new AbortController();
      controller.current = c;
      setSearching(true);
      setError(null);
      getServices()
        .weather.searchCities(q, c.signal)
        .then((r) => {
          if (c.signal.aborted) return;
          setResults(r);
          if (!r.length) setError(`No places called “${q}”. Try a nearby city.`);
        })
        .catch(() => {
          if (!c.signal.aborted) setError('Couldn’t search right now. Check your connection and try again.');
        })
        .finally(() => {
          if (!c.signal.aborted) setSearching(false);
        });
    }, DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => () => controller.current?.abort(), []);

  const locateMe = async () => {
    setLocating(true);
    setError(null);
    try {
      onSelect(await locateOnce());
    } catch (e) {
      setError(
        e instanceof Error && /permission/i.test(e.message)
          ? 'No problem — search for your city instead.'
          : 'Couldn’t get a fix. Search for your city instead.',
      );
    } finally {
      setLocating(false);
    }
  };

  const shown = query.trim().length >= MIN_QUERY_LENGTH ? results : [];

  return (
    <View style={styles.wrap}>
      <TextField
        label="City"
        placeholder="Search for your city"
        value={query}
        onChangeText={(t) => {
          setQuery(t);
          if (t.trim().length < MIN_QUERY_LENGTH) {
            setResults([]);
            setError(null);
          }
        }}
        autoFocus={autoFocus}
        autoCorrect={false}
        autoCapitalize="words"
        returnKeyType="search"
        error={error}
        testID="city-search-input"
      />
      {searching ? (
        <View style={styles.row} accessibilityLiveRegion="polite">
          <ActivityIndicator color={colors.moss} />
          <Text variant="bodySmall" tone="muted">
            Searching…
          </Text>
        </View>
      ) : null}
      {shown.length ? (
        <View style={[styles.results, { borderColor: colors.hairline }]} role="list">
          {shown.map((loc, i) => {
            const active = selected?.id === loc.id;
            return (
              <View key={loc.id} role="listitem">
                {i > 0 ? <Divider /> : null}
                <Touchable
                  role="button"
                  accessibilityLabel={`Use ${loc.label}`}
                  accessibilityState={{ selected: active }}
                  aria-current={active ? 'true' : undefined}
                  onPress={() => onSelect(loc)}
                  style={({ pressed }) => [styles.result, pressed && { backgroundColor: colors.paperSunken }]}
                  testID={`city-result-${i}`}
                >
                  <Icon name="location" size={18} color={colors.inkMuted} />
                  <Text variant="body" style={styles.flex}>
                    {loc.label}
                  </Text>
                  {active ? <Icon name="check" size={18} color={colors.mossInk} /> : null}
                </Touchable>
              </View>
            );
          })}
        </View>
      ) : null}
      <View style={styles.gps}>
        <Button
          label="Use my location once"
          icon="location"
          variant="secondary"
          loading={locating}
          onPress={() => void locateMe()}
          testID="use-my-location"
        />
        <Text variant="caption" tone="muted" style={styles.note}>
          We round it to about 11 km and never store the exact spot.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  results: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radii.md, overflow: 'hidden' },
  result: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 52,
    paddingHorizontal: spacing.md,
  },
  flex: { flex: 1 },
  gps: { gap: spacing.sm },
  note: { maxWidth: 360 },
});
