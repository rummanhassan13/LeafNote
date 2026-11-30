import { Text as RNText, type TextProps as RNTextProps, type TextStyle } from 'react-native';

import { useTheme } from './theme';
import type { ColorTokens, TypeVariant } from './tokens';
import { fontScaleCaps, typeScale } from './tokens';

export type TextTone =
  'ink' | 'muted' | 'subtle' | 'moss' | 'clay' | 'water' | 'danger' | 'onMoss' | 'onClay' | 'onDanger';

export type TextVariant = TypeVariant;

const toneToColor: Record<TextTone, keyof ColorTokens> = {
  ink: 'ink',
  muted: 'inkMuted',
  subtle: 'inkSubtle',
  moss: 'mossInk',
  clay: 'clayInk',
  water: 'waterInk',
  danger: 'danger',
  onMoss: 'onMoss',
  onClay: 'onClay',
  onDanger: 'onDanger',
};

export interface TextProps extends RNTextProps {
  variant?: TextVariant;
  tone?: TextTone;
  /** Shortcut for `textAlign`. */
  align?: TextStyle['textAlign'];
}

export function variantStyle(variant: TextVariant): TextStyle {
  const t = typeScale[variant];
  return {
    fontFamily: t.fontFamily,
    fontSize: t.fontSize,
    lineHeight: t.lineHeight,
    letterSpacing: t.letterSpacing,
    ...(t.textTransform ? { textTransform: t.textTransform } : null),
    ...(t.fontVariant ? { fontVariant: t.fontVariant } : null),
  };
}

/**
 * Themed text. Font scaling stays on (dynamic type); display sizes are capped
 * a little so huge headlines don't wrap one word per line.
 */
export function Text({
  variant = 'body',
  tone = 'ink',
  align,
  style,
  role,
  maxFontSizeMultiplier,
  ...rest
}: TextProps) {
  const { colors } = useTheme();
  const isHeading = variant === 'display' || variant === 'title' || variant === 'heading';
  return (
    <RNText
      role={role ?? (isHeading ? 'heading' : undefined)}
      maxFontSizeMultiplier={
        maxFontSizeMultiplier ??
        (variant === 'display' || variant === 'title' ? fontScaleCaps.display : undefined)
      }
      style={[
        variantStyle(variant),
        { color: colors[toneToColor[tone]] },
        align ? { textAlign: align } : null,
        style,
      ]}
      {...rest}
    />
  );
}
