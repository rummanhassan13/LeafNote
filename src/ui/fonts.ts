import { Fraunces_400Regular } from '@expo-google-fonts/fraunces/400Regular';
import { Fraunces_400Regular_Italic } from '@expo-google-fonts/fraunces/400Regular_Italic';
import { Fraunces_600SemiBold } from '@expo-google-fonts/fraunces/600SemiBold';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { useFonts } from 'expo-font';

import { fontFamilies } from './tokens';

export { fontFamilies };

/** Font map keyed by the family names used in `typeScale`. Only the weights we use are bundled. */
export const fontAssets = {
  [fontFamilies.serif]: Fraunces_400Regular,
  [fontFamilies.serifItalic]: Fraunces_400Regular_Italic,
  [fontFamilies.serifSemibold]: Fraunces_600SemiBold,
  [fontFamilies.sans]: Inter_400Regular,
  [fontFamilies.sansMedium]: Inter_500Medium,
  [fontFamilies.sansSemibold]: Inter_600SemiBold,
};

/**
 * Loads Fraunces 400/400 italic/600 and Inter 400/500/600.
 * Returns `true` once loaded — or once loading failed, so the app falls back to
 * system fonts instead of hanging on the splash screen.
 */
export function useAppFonts(): boolean {
  const [loaded, error] = useFonts(fontAssets);
  return loaded || error != null;
}
