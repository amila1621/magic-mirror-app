/**
 * Design System Tokens for Fashion Insight App
 * Centralized design tokens for consistent theming
 */

// Base units
export const BASE_UNIT = 4;
export const SPACING_UNIT = 8;

// Colors — Mirror Mirror v5 palette
export const COLORS = {
  // Brand
  primary:      '#B87EA8',   // Mauve
  primaryLight: '#C99ABD',
  primaryDark:  '#9A6890',
  primaryPale:  '#F5EDF3',

  accent:       '#7B2D42',   // Burgundy (CTAs, buttons, FAB)
  accentLight:  '#C4607A',
  accentDark:   '#5A1E30',
  accentPale:   '#F5E6EA',

  gold:         '#C9A870',   // Gold (premium, streaks)
  goldLight:    '#DDB87C',
  goldPale:     '#FBF0DC',

  deep:         '#1C1428',   // Plum (ink, dark surfaces)
  muted:        '#9A8AA8',   // Muted mauve (secondary labels)

  // Neutral
  white:        '#FFFFFF',
  black:        '#000000',
  gray: {
    50:  '#FAF7F3',   // Warm Ivory
    100: '#F5EDF3',   // Mauve pale
    200: '#F0E8F0',   // Subtle border
    300: '#E8DDE8',   // Hard border
    400: '#C4B8CC',
    500: '#9A8AA8',   // Muted
    600: '#7A6A88',
    700: '#5A4E6A',
    800: '#3A2E4A',
    900: '#1C1428',   // Plum/ink
  },

  // Semantic
  success:      '#5A9E7A',
  successLight: '#7BC4A8',
  successDark:  '#3A7A5A',

  warning:      '#C9A870',
  warningLight: '#DDB87C',
  warningDark:  '#A88050',

  error:        '#C0392B',
  errorLight:   '#E55A6A',
  errorDark:    '#9A2020',

  info:         '#B87EA8',
  infoLight:    '#C99ABD',
  infoDark:     '#9A6890',

  // Surfaces
  background:   '#FAF7F3',   // Warm Ivory
  surface:      '#FFFFFF',   // Pure white cards on ivory base
  overlay:      'rgba(28, 20, 40, 0.6)',

  // Text
  text: {
    primary:    '#1C1428',   // Plum/ink
    secondary:  '#9A8AA8',   // Muted mauve
    tertiary:   '#C4B8CC',
    disabled:   '#E8DDE8',
    inverse:    '#FFFFFF',
  },

  // Borders
  border: {
    primary:    '#F0E8F0',   // Subtle
    secondary:  '#E8DDE8',   // Hard
    focus:      '#B87EA8',   // Mauve focus ring
    error:      '#C0392B',
  },
};

// Typography
export const TYPOGRAPHY = {
  fontFamily: {
    primary: 'System', // Will use system font
    secondary: 'System',
    monospace: 'monospace',
  },
  
  fontSize: {
    xs: 12,
    sm: 14,
    base: 16,
    lg: 18,
    xl: 20,
    '2xl': 24,
    '3xl': 30,
    '4xl': 36,
    '5xl': 48,
    '6xl': 60,
  },
  
  fontWeight: {
    light: '300',
    normal: '400',
    medium: '500',
    semibold: '600',
    bold: '700',
    extrabold: '800',
  },
  
  lineHeight: {
    tight: 1.25,
    snug: 1.375,
    normal: 1.5,
    relaxed: 1.625,
    loose: 2,
  },
  
  letterSpacing: {
    tighter: -0.05,
    tight: -0.025,
    normal: 0,
    wide: 0.025,
    wider: 0.05,
    widest: 0.1,
  },
};

// Spacing
export const SPACING = {
  xs: SPACING_UNIT * 0.5,    // 4px
  sm: SPACING_UNIT,          // 8px
  md: SPACING_UNIT * 2,      // 16px
  lg: SPACING_UNIT * 3,      // 24px
  xl: SPACING_UNIT * 4,      // 32px
  '2xl': SPACING_UNIT * 6,   // 48px
  '3xl': SPACING_UNIT * 8,   // 64px
  '4xl': SPACING_UNIT * 12,  // 96px
  '5xl': SPACING_UNIT * 16,  // 128px
};

// Border radius
export const RADIUS = {
  none: 0,
  sm: 2,
  base: 4,
  md: 6,
  lg: 8,
  xl: 12,
  '2xl': 16,
  '3xl': 24,
  full: 9999,
};

// Shadows
export const SHADOWS = {
  sm: {
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 1,
    },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  base: {
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  md: {
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 4,
    },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 4,
  },
  lg: {
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 8,
    },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 8,
  },
  xl: {
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 16,
    },
    shadowOpacity: 0.2,
    shadowRadius: 24,
    elevation: 16,
  },
};

// Animation
export const ANIMATION = {
  duration: {
    fast: 150,
    normal: 200,
    slow: 300,
    slower: 500,
  },
  
  easing: {
    linear: 'linear',
    ease: 'ease',
    easeIn: 'ease-in',
    easeOut: 'ease-out',
    easeInOut: 'ease-in-out',
  },
};

// Breakpoints (for responsive design)
export const BREAKPOINTS = {
  xs: 0,
  sm: 576,
  md: 768,
  lg: 992,
  xl: 1200,
  '2xl': 1400,
};

// Z-index scale
export const Z_INDEX = {
  hide: -1,
  auto: 'auto',
  base: 0,
  docked: 10,
  dropdown: 1000,
  sticky: 1100,
  banner: 1200,
  overlay: 1300,
  modal: 1400,
  popover: 1500,
  skipLink: 1600,
  toast: 1700,
  tooltip: 1800,
};