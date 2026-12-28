// theme.js - Shared design tokens and palette exports (useTheme() provides active Light/Dark colors).

export {
  lightColors,
  darkColors,
  lightColors as COLORS,
  SPACING,
  RADII,
  SIZES,
  createShadows,
  ThemeProvider,
  useTheme,
} from '../theme/ThemeProvider';

import { lightColors, createShadows } from '../theme/ThemeProvider';
export const SHADOWS = createShadows(lightColors);
