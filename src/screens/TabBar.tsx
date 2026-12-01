/**
 * Leafnote's tab bar: paper background, hairline top border, line icon + label,
 * moss for the active tab (with a short rule above it — never colour alone).
 * On wide web/tablet layouts it becomes a quiet left rail with the wordmark.
 */
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { BottomTabBarProps } from 'expo-router/js-tabs';

import {
  Icon,
  Text,
  Touchable,
  contentMaxWidth,
  fontFamilies,
  fontScaleCaps,
  haptics,
  spacing,
  useTheme,
  type IconName,
} from '@/ui';

/** Visual height of the bar above the bottom safe area. */
export const TAB_BAR_HEIGHT = 60;

/** Window width from which the tabs move into a left rail. */
export const RAIL_BREAKPOINT = 1000;
export const RAIL_WIDTH = 232;
/** Page gutter beside the rail. */
export const RAIL_GUTTER = 40;

/** Layout props for a tab screen: content sits against the rail on wide screens. */
export function useTabLayout(): { rail: boolean; align: 'center' | 'start'; gutter: number | undefined } {
  const { width } = useWindowDimensions();
  const rail = width >= RAIL_BREAKPOINT;
  return { rail, align: rail ? 'start' : 'center', gutter: rail ? RAIL_GUTTER : undefined };
}

const META: Record<string, { label: string; icon: IconName }> = {
  index: { label: 'Today', icon: 'today' },
  plants: { label: 'Plants', icon: 'grid' },
  assistant: { label: 'Assistant', icon: 'assistant' },
  settings: { label: 'Settings', icon: 'settings' },
};

export interface LeafTabBarProps extends BottomTabBarProps {
  /** Unread counts per route name, e.g. `{ index: 2 }`. */
  badges?: Record<string, number>;
  /** Render as a vertical left rail (wide screens). */
  rail?: boolean;
}

/** The sprout-on-a-ruled-line brand mark (same drawing as the app icon). */
function BrandMark({ size = 28, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="300 260 480 510" aria-hidden>
      <Path
        d="M512 742 C512 650 506 580 520 500 M520 500 C548 392 628 318 742 290 C752 404 690 494 588 520 C562 526 538 520 520 500 Z M545 495 C600 452 646 404 688 352 M510 598 C486 528 418 482 330 476 C340 560 400 614 476 618 C490 619 502 612 510 598 Z M372 742 L652 742"
        fill="none"
        stroke={color}
        strokeWidth={40}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function LeafTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
  badges = {},
  rail = false,
}: LeafTabBarProps) {
  const { colors } = useTheme();
  return (
    <View
      style={
        rail
          ? [
              styles.rail,
              {
                backgroundColor: colors.paper,
                borderRightColor: colors.hairline,
                paddingTop: insets.top + spacing.xl,
              },
            ]
          : [
              styles.bar,
              {
                backgroundColor: colors.paper,
                borderTopColor: colors.hairline,
                paddingBottom: Math.max(insets.bottom, spacing.xs),
              },
            ]
      }
    >
      {rail ? (
        <View style={styles.brand}>
          <BrandMark color={colors.moss} />
          <Text variant="heading" style={styles.wordmark}>
            Leafnote
          </Text>
        </View>
      ) : null}
      <View role="tablist" style={rail ? styles.railInner : styles.inner}>
        {state.routes.map((route, index) => {
          const focused = index === state.index;
          const options = descriptors[route.key]?.options;
          if (options?.hidden) return null;
          const meta = META[route.name] ?? { label: options?.title ?? route.name, icon: 'leaf' as IconName };
          const badge = badges[route.name] ?? 0;
          const onPress = () => {
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) {
              haptics.tick();
              navigateToTab(route.key);
            }
          };
          const color = focused ? colors.mossInk : colors.inkMuted;
          return (
            <Touchable
              key={route.key}
              role="tab"
              accessibilityState={{ selected: focused }}
              aria-selected={focused}
              accessibilityLabel={`${meta.label}${badge ? `, ${badge} unread` : ''}`}
              onPress={onPress}
              onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
              focusRadius={8}
              style={({ pressed }) => [
                rail ? styles.railTab : styles.tab,
                rail && pressed && { backgroundColor: colors.paperSunken },
                rail && focused && { backgroundColor: colors.mossSoft },
              ]}
              testID={`tab-${route.name}`}
            >
              {rail ? null : (
                <View style={[styles.rule, { backgroundColor: focused ? colors.moss : 'transparent' }]} />
              )}
              <View>
                <Icon name={meta.icon} size={24} color={color} strokeWidth={focused ? 1.8 : 1.5} />
                {badge > 0 ? (
                  <View style={[styles.badge, { backgroundColor: colors.clay, borderColor: colors.paper }]}>
                    <Text variant="caption" style={[styles.badgeText, { color: colors.onClay }]}>
                      {badge > 9 ? '9+' : String(badge)}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text
                variant={rail ? 'label' : 'caption'}
                style={[
                  rail ? styles.railLabel : styles.label,
                  { color: rail && focused ? colors.ink : color },
                ]}
                numberOfLines={1}
                maxFontSizeMultiplier={fontScaleCaps.dense}
              >
                {meta.label}
              </Text>
            </Touchable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { borderTopWidth: StyleSheet.hairlineWidth },
  inner: {
    flexDirection: 'row',
    width: '100%',
    maxWidth: contentMaxWidth,
    alignSelf: 'center',
    minHeight: TAB_BAR_HEIGHT,
  },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, minHeight: 48, paddingBottom: 4 },
  rule: { position: 'absolute', top: 0, width: 28, height: 2, borderRadius: 1 },
  rail: {
    width: RAIL_WIDTH,
    borderRightWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.lg,
    gap: spacing.xxl,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.sm },
  wordmark: { fontSize: 22, lineHeight: 28 },
  railInner: { gap: spacing.xxs },
  railTab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 44,
    paddingHorizontal: spacing.sm + 2,
    borderRadius: 10,
  },
  railLabel: { fontFamily: fontFamilies.sansMedium },
  label: { fontFamily: fontFamilies.sansMedium, letterSpacing: 0.2 },
  badge: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeText: { fontSize: 10, lineHeight: 12, fontFamily: fontFamilies.sansSemibold },
});
