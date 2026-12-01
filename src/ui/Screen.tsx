import type { ReactElement, ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type RefreshControlProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from './Text';
import { useTheme } from './theme';
import { contentMaxWidth, spacing } from './tokens';

export interface ScreenProps {
  children?: ReactNode;
  /** Large left-aligned serif title. */
  title?: string;
  /** Small letter-spaced line above the title, e.g. "Tuesday, 3 June". */
  eyebrow?: string;
  subtitle?: string;
  /** Right accessory aligned with the title (e.g. an IconButton). */
  right?: ReactNode;
  /** Row above the header, e.g. a back button. */
  top?: ReactNode;
  /** Scrollable content (default true). */
  scroll?: boolean;
  /** Sticky area pinned to the bottom (e.g. a chat composer or a primary CTA). */
  footer?: ReactNode;
  refreshControl?: ReactElement<RefreshControlProps>;
  /** Which safe-area edges to pad (default top + bottom). Bottom is skipped when a tab bar handles it. */
  edges?: readonly ('top' | 'bottom')[];
  /** Horizontal padding (default 20). */
  gutter?: number;
  contentContainerStyle?: StyleProp<ViewStyle>;
  /** Horizontal placement of the content column: centred (default) or against the start edge (beside a nav rail). */
  align?: 'center' | 'start';
  /** Use the display size title (default) or the smaller `title` size. */
  titleSize?: 'display' | 'title';
  testID?: string;
}

/**
 * Page scaffold: paper background, safe areas, editorial left-aligned header,
 * and a readable max width (~720) centred on web / tablets.
 */
export function Screen({
  children,
  title,
  eyebrow,
  subtitle,
  right,
  top,
  scroll = true,
  footer,
  refreshControl,
  edges = ['top', 'bottom'],
  gutter = spacing.gutter,
  contentContainerStyle,
  titleSize = 'display',
  align = 'center',
  testID,
}: ScreenProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const padTop = edges.includes('top') ? insets.top : 0;
  const padBottom = edges.includes('bottom') ? insets.bottom : 0;

  const header =
    title || eyebrow || subtitle || right || top ? (
      <View style={styles.header}>
        {top}
        {title || eyebrow || subtitle || right ? (
          <View style={styles.headerRow}>
            <View style={styles.headerText}>
              {eyebrow ? (
                <Text variant="overline" tone="moss">
                  {eyebrow}
                </Text>
              ) : null}
              {title ? <Text variant={titleSize}>{title}</Text> : null}
              {subtitle ? (
                <Text variant="body" tone="muted" style={styles.subtitle}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
            {right ? <View style={styles.right}>{right}</View> : null}
          </View>
        ) : null}
      </View>
    ) : null;

  const inner = [styles.inner, { paddingHorizontal: gutter }, align === 'start' && styles.start];

  const body = scroll ? (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={[
        styles.scrollContent,
        { paddingTop: padTop + spacing.lg, paddingBottom: (footer ? 0 : padBottom) + spacing.xxxl },
      ]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      refreshControl={refreshControl}
    >
      <View style={[inner, contentContainerStyle]}>
        {header}
        {children}
      </View>
    </ScrollView>
  ) : (
    <View style={[styles.flex, { paddingTop: padTop + spacing.lg }]}>
      <View style={[inner, styles.flex, contentContainerStyle]}>
        {header}
        {children}
      </View>
    </View>
  );

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: colors.paper }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      testID={testID}
    >
      {body}
      {footer ? (
        <View
          style={[
            styles.footer,
            {
              paddingBottom: padBottom + spacing.sm,
              borderTopColor: colors.hairline,
              backgroundColor: colors.paper,
            },
          ]}
        >
          <View style={[inner]}>{footer}</View>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  inner: { width: '100%', maxWidth: contentMaxWidth, alignSelf: 'center' },
  start: { alignSelf: 'flex-start' },
  header: { marginBottom: spacing.xl, gap: spacing.md },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  headerText: { flex: 1, gap: spacing.xs + 2 },
  subtitle: { maxWidth: 520 },
  right: { marginTop: spacing.xs },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.sm },
});
