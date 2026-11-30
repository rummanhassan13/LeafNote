import { useEffect } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import type { PlantMood } from '@/core/types';

import { MoodBadge, moodMeta } from './MoodBadge';
import { springs, useMotionEnabled } from './motion';
import { PlantPhoto } from './seedPhotos';
import { Tag } from './Tag';
import { Text } from './Text';
import { useTheme } from './theme';
import { radii, spacing } from './tokens';
import { Touchable } from './Touchable';
import { withAlpha } from './contrast';

export interface PlantCardProps {
  nickname: string;
  /** Common name, e.g. "Sweet basil". */
  species?: string;
  zone?: string;
  photoUri?: string | null;
  mood: PlantMood;
  /** Short status line, e.g. "Water today" or "Next drink in 3 days". */
  status?: string;
  onPress?: () => void;
  /** `tall` (grid, photo on top — default) or `wide` (list, photo left). */
  layout?: 'tall' | 'wide';
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * The plant's photo is the hero. Mood is shown as a badge and felt in motion:
 * thirsty plants droop a touch and recover with a soft spring once watered;
 * soggy ones get a cool water wash; stressed ones a clay outline.
 */
export function PlantCard({
  nickname,
  species,
  zone,
  photoUri,
  mood,
  status,
  onPress,
  layout = 'tall',
  style,
  testID,
}: PlantCardProps) {
  const { colors } = useTheme();
  const motionEnabled = useMotionEnabled();
  const droop = useSharedValue(mood === 'thirsty' ? 1 : 0);

  useEffect(() => {
    const target = mood === 'thirsty' ? 1 : 0;
    droop.value = motionEnabled ? withSpring(target, springs.droop) : target;
  }, [mood, motionEnabled, droop]);

  const photoMotion = useAnimatedStyle(() => ({
    transform: [{ scale: 1.06 }, { translateY: droop.value * 4 }, { rotate: `${droop.value * -1.4}deg` }],
  }));

  const label = [nickname, moodMeta[mood].label, zone, status].filter(Boolean).join(', ');
  const wide = layout === 'wide';

  return (
    <Touchable
      onPress={onPress}
      disabled={!onPress}
      role={onPress ? 'button' : undefined}
      accessibilityLabel={label}
      accessibilityHint={onPress ? 'Opens plant details' : undefined}
      focusRadius={radii.lg}
      testID={testID}
      style={({ pressed }) => [
        styles.card,
        wide && styles.wide,
        {
          backgroundColor: colors.paperRaised,
          borderColor: mood === 'stressed' ? colors.clay : colors.hairline,
          borderWidth: mood === 'stressed' ? 1.5 : StyleSheet.hairlineWidth,
        },
        pressed && { opacity: 0.94 },
        style,
      ]}
    >
      <View style={[styles.photoFrame, wide ? styles.photoWide : styles.photoTall]}>
        <Animated.View style={[StyleSheet.absoluteFill, photoMotion]} testID="plant-card-photo">
          <PlantPhoto uri={photoUri} style={StyleSheet.absoluteFill} />
        </Animated.View>
        {mood === 'soggy' ? (
          <View
            pointerEvents="none"
            testID="plant-card-soggy-tint"
            style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(colors.water, 0.22) }]}
          />
        ) : null}
      </View>
      <View style={[styles.body, wide && styles.bodyWide]}>
        <Text variant="heading" numberOfLines={1} role="none">
          {nickname}
        </Text>
        {species ? (
          <Text variant="caption" tone="muted" numberOfLines={1} style={styles.species}>
            {species}
          </Text>
        ) : null}
        <View style={styles.meta}>
          <MoodBadge mood={mood} />
          {zone ? <Tag label={zone} icon="location" /> : null}
        </View>
        {status ? (
          <Text variant="bodySmall" tone="muted" numberOfLines={2}>
            {status}
          </Text>
        ) : null}
      </View>
    </Touchable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radii.lg, overflow: 'hidden' },
  wide: { flexDirection: 'row' },
  photoFrame: { overflow: 'hidden' },
  photoTall: { width: '100%', aspectRatio: 4 / 5 },
  photoWide: { width: 104, alignSelf: 'stretch', minHeight: 128 },
  body: { padding: spacing.md + 2, gap: spacing.xs + 2 },
  bodyWide: { flex: 1, justifyContent: 'center' },
  species: { marginTop: -4, fontStyle: 'normal' },
  meta: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs + 2, marginTop: spacing.xs },
});
