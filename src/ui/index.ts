/**
 * Leafnote design system. Screens import everything from `@/ui`.
 *
 * Root layout must wrap the app in:
 *   <GestureHandlerRootView style={{ flex: 1 }}>      (optional for src/ui; harmless)
 *     <SafeAreaProvider>
 *       <ThemeProvider scheme={settings.theme}>
 *         <ReceiptHost>{…}</ReceiptHost>
 *       </ThemeProvider>
 *     </SafeAreaProvider>
 * and hold the splash screen until `useAppFonts()` returns true.
 */

// Foundations
export * from './tokens';
export { ThemeProvider, useTheme, useThemedStyles } from './theme';
export type { SchemePreference, Theme, ThemeProviderProps } from './theme';
export { useAppFonts, fontAssets } from './fonts';
export * as haptics from './haptics';
export { durations, springs, easings, timing, useMotionEnabled } from './motion';
export { contrastRatio, relativeLuminance, withAlpha } from './contrast';
export { Touchable, useFocusRing, useFocusRingStyle } from './Touchable';
export type { TouchableProps } from './Touchable';

// Type, icons, art
export { Text, variantStyle } from './Text';
export type { TextProps, TextTone, TextVariant } from './Text';
export { Icon, iconNames } from './icons';
export type { IconName, IconProps, WeatherIconName } from './icons';
export {
  AllDone,
  ChatEmpty,
  EmptyPlants,
  LightLevel,
  NoAlerts,
  Onboarding,
  SoilIllustration,
  lightLevelLabels,
} from './illustrations';
export type { IllustrationProps, LightLevelProps, SoilIllustrationProps } from './illustrations';
export { PlantPhoto, SeedIllustration, isSeedUri, seedKeyFromUri, seedPhotoKeys } from './seedPhotos';
export type { PlantPhotoProps, SeedPhotoKey } from './seedPhotos';

// Components
export { AlertCard, alertTypeIcon, severityLabel } from './AlertCard';
export type { AlertCardData, AlertCardProps } from './AlertCard';
export { Badge } from './Badge';
export type { BadgeProps, BadgeTone } from './Badge';
export { Button } from './Button';
export type { ButtonProps, ButtonSize, ButtonVariant } from './Button';
export { Card } from './Card';
export type { CardProps, CardVariant } from './Card';
export { ChatBubble } from './ChatBubble';
export type { ChatActionReceipt, ChatBubbleProps } from './ChatBubble';
export { Chip, ChipGroup } from './Chip';
export type { ChipGroupProps, ChipOption, ChipProps } from './Chip';
export { Divider } from './Divider';
export type { DividerProps } from './Divider';
export { DueRow } from './DueRow';
export type { DueRowProps } from './DueRow';
export { EmptyState } from './EmptyState';
export type { EmptyStateIllustration, EmptyStateProps } from './EmptyState';
export { IconButton } from './IconButton';
export type { IconButtonProps } from './IconButton';
export { ListRow } from './ListRow';
export type { ListRowProps } from './ListRow';
export { MoodBadge, moodMeta } from './MoodBadge';
export type { MoodBadgeProps } from './MoodBadge';
export { PlantCard } from './PlantCard';
export type { PlantCardProps } from './PlantCard';
export { Receipt, ReceiptHost, useReceipts } from './Receipt';
export type { ReceiptHostProps, ReceiptInput, ReceiptProps, ReceiptsApi } from './Receipt';
export { Screen } from './Screen';
export type { ScreenProps } from './Screen';
export { SectionHeader } from './SectionHeader';
export type { SectionHeaderProps } from './SectionHeader';
export { SegmentedControl } from './SegmentedControl';
export type { SegmentOption, SegmentedControlProps } from './SegmentedControl';
export { Sheet } from './Sheet';
export type { SheetProps } from './Sheet';
export { Skeleton } from './Skeleton';
export type { SkeletonProps } from './Skeleton';
export { SoilReadingPicker, soilReadingMeta, soilReadings } from './SoilReadingPicker';
export type { SoilReadingPickerProps } from './SoilReadingPicker';
export { Stat } from './Stat';
export type { StatProps } from './Stat';
export { Switch, Toggle } from './Switch';
export type { SwitchProps } from './Switch';
export { Tag } from './Tag';
export type { TagProps } from './Tag';
export { TextField } from './TextField';
export type { TextFieldProps } from './TextField';
export { WaterRipple } from './WaterRipple';
export type { WaterRippleProps } from './WaterRipple';
export { WeatherStrip, formatTemp, toDisplayTemp, weatherIconLabels } from './WeatherStrip';
export type { WeatherStripDay, WeatherStripProps } from './WeatherStrip';
