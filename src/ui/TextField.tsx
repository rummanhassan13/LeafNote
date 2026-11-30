import { forwardRef, useState } from 'react';
import {
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputInstance,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

import { Icon } from './icons';
import { Text, variantStyle } from './Text';
import { useTheme } from './theme';
import { radii, spacing } from './tokens';

export interface TextFieldProps extends Omit<TextInputProps, 'style' | 'placeholderTextColor'> {
  label: string;
  helper?: string;
  /** Shows the error text (with an icon) and an error border; announced politely. */
  error?: string | null;
  /** Hide the visible label (still used for screen readers). */
  hideLabel?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
  inputStyle?: TextInputProps['style'];
}

export const TextField = forwardRef<TextInputInstance, TextFieldProps>(function TextField(
  {
    label,
    helper,
    error,
    hideLabel = false,
    containerStyle,
    inputStyle,
    onFocus,
    onBlur,
    multiline,
    editable,
    ...rest
  },
  ref,
) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const borderColor = error ? colors.danger : focused ? colors.moss : colors.border;
  return (
    <View style={[styles.container, containerStyle]}>
      {!hideLabel ? (
        <Text variant="label" tone="muted">
          {label}
        </Text>
      ) : null}
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        accessibilityHint={error ?? helper}
        accessibilityState={{ disabled: editable === false }}
        placeholderTextColor={colors.inkSubtle}
        selectionColor={colors.moss}
        cursorColor={colors.moss}
        multiline={multiline}
        editable={editable}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          variantStyle('body'),
          styles.input,
          multiline && styles.multiline,
          {
            color: colors.ink,
            backgroundColor: colors.paperRaised,
            borderColor,
            borderWidth: focused || error ? 1.5 : 1,
          },
          editable === false && styles.disabled,
          inputStyle,
        ]}
        {...rest}
      />
      {error ? (
        <View style={styles.message} accessibilityLiveRegion="polite" aria-live="polite">
          <Icon name="alert" size={14} color={colors.danger} />
          <Text variant="caption" tone="danger" style={styles.flex}>
            {error}
          </Text>
        </View>
      ) : helper ? (
        <Text variant="caption" tone="muted">
          {helper}
        </Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  container: { gap: spacing.xs + 2 },
  input: {
    minHeight: 48,
    paddingHorizontal: spacing.md + 2,
    paddingVertical: spacing.sm + 2,
    borderRadius: radii.md,
  },
  multiline: { minHeight: 104, textAlignVertical: 'top' },
  message: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  flex: { flex: 1 },
  disabled: { opacity: 0.55 },
});
