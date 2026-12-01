/**
 * Leafnote's tab bar: paper background, hairline top border, line icon + label,
 * moss for the active tab (with a short rule above it — never colour alone).
 */
import { StyleSheet, View } from 'react-native';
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

const META: Record<string, { label: string; icon: IconName }> = {
  index: { label: 'Today', icon: 'today' },
  plants: { label: 'Plants', icon: 'grid' },
  assistant: { label: 'Assistant', icon: 'assistant' },
  settings: { label: 'Settings', icon: 'settings' },
};

export interface LeafTabBarProps extends BottomTabBarProps {
  /** Unread counts per route name, e.g. `{ index: 2 }`. */
  badges?: Record<string, number>;
}

export function LeafTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
  badges = {},
}: LeafTabBarProps) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: colors.paper,
          borderTopColor: colors.hairline,
          paddingBottom: Math.max(insets.bottom, spacing.xs),
        },
      ]}
    >
      <View role="tablist" style={styles.inner}>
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
              accessibilityLabel={`${meta.label}${badge ? `, ${badge} unread` : ''}`}
              onPress={onPress}
              onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
              focusRadius={8}
              style={styles.tab}
              testID={`tab-${route.name}`}
            >
              <View style={[styles.rule, { backgroundColor: focused ? colors.moss : 'transparent' }]} />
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
                variant="caption"
                style={[styles.label, { color }]}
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
