import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

import { palettes, tokens, type ColorScheme, type ColorTokens, type Tokens } from './tokens';

export type SchemePreference = 'system' | 'light' | 'dark';

export interface Theme {
  colors: ColorTokens;
  scheme: ColorScheme;
  tokens: Tokens;
}

function makeTheme(scheme: ColorScheme): Theme {
  return { colors: palettes[scheme], scheme, tokens };
}

const lightTheme = makeTheme('light');
const darkTheme = makeTheme('dark');

/** Defaults to the light theme so components also render without a provider (tests, storybook-ish usage). */
const ThemeContext = createContext<Theme>(lightTheme);

export interface ThemeProviderProps {
  /** `system` (default) follows the OS appearance; `light`/`dark` override it. */
  scheme?: SchemePreference;
  children: ReactNode;
}

export function ThemeProvider({ scheme = 'system', children }: ThemeProviderProps) {
  const system = useColorScheme();
  const resolved: ColorScheme = scheme === 'system' ? (system === 'dark' ? 'dark' : 'light') : scheme;
  const theme = resolved === 'dark' ? darkTheme : lightTheme;
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  return useContext(ThemeContext);
}

/** Memoised style factory bound to the current theme: `const s = useThemedStyles(makeStyles)`. */
export function useThemedStyles<T>(factory: (theme: Theme) => T): T {
  const theme = useTheme();
  return useMemo(() => factory(theme), [factory, theme]);
}
