// Typography styles for Fashion Insight App
import { Platform } from 'react-native';

// Base font families - Using Avenir-Heavy as specified
const FONT_FAMILY = {
  REGULAR: Platform.OS === 'ios' ? 'Avenir' : 'Roboto',
  MEDIUM: Platform.OS === 'ios' ? 'Avenir-Medium' : 'Roboto-Medium',
  BOLD: Platform.OS === 'ios' ? 'Avenir-Heavy' : 'Roboto-Bold', // Using Avenir-Heavy as requested
  LIGHT: Platform.OS === 'ios' ? 'Avenir-Light' : 'Roboto-Light',
};

// Font sizes - Following a modular scale for consistency
const FONT_SIZE = {
  TINY: 10,
  SMALL: 12,
  MEDIUM: 14,
  REGULAR: 16,
  LARGE: 18,
  XLARGE: 20,
  XXLARGE: 24,
  HERO: 32,
  DISPLAY: 40,
};

// Line heights - Proportional to font sizes for good readability
const LINE_HEIGHT = {
  TIGHT: 1.2, // For headings
  NORMAL: 1.5, // For body text
  LOOSE: 1.8, // For improved readability in dense text
};

// Letter spacing
const LETTER_SPACING = {
  TIGHT: -0.5,
  NORMAL: 0,
  LOOSE: 0.5,
  WIDE: 1,
};

// Text styles for different purposes
export const TEXT_STYLE = {
  HEADLINE: {
    fontFamily: FONT_FAMILY.BOLD, // Avenir-Heavy on iOS
    fontSize: FONT_SIZE.HERO,
    lineHeight: FONT_SIZE.HERO * LINE_HEIGHT.TIGHT,
    letterSpacing: LETTER_SPACING.TIGHT,
  },
  TITLE: {
    fontFamily: FONT_FAMILY.BOLD,
    fontSize: FONT_SIZE.XXLARGE,
    lineHeight: FONT_SIZE.XXLARGE * LINE_HEIGHT.TIGHT,
    letterSpacing: LETTER_SPACING.TIGHT,
  },
  SUBTITLE: {
    fontFamily: FONT_FAMILY.MEDIUM,
    fontSize: FONT_SIZE.XLARGE,
    lineHeight: FONT_SIZE.XLARGE * LINE_HEIGHT.TIGHT,
    letterSpacing: LETTER_SPACING.NORMAL,
  },
  BODY: {
    fontFamily: FONT_FAMILY.REGULAR,
    fontSize: FONT_SIZE.REGULAR,
    lineHeight: FONT_SIZE.REGULAR * LINE_HEIGHT.NORMAL,
    letterSpacing: LETTER_SPACING.NORMAL,
  },
  BODY_BOLD: {
    fontFamily: FONT_FAMILY.BOLD,
    fontSize: FONT_SIZE.REGULAR,
    lineHeight: FONT_SIZE.REGULAR * LINE_HEIGHT.NORMAL,
    letterSpacing: LETTER_SPACING.NORMAL,
  },
  CAPTION: {
    fontFamily: FONT_FAMILY.REGULAR,
    fontSize: FONT_SIZE.SMALL,
    lineHeight: FONT_SIZE.SMALL * LINE_HEIGHT.NORMAL,
    letterSpacing: LETTER_SPACING.NORMAL,
  },
  BUTTON: {
    fontFamily: FONT_FAMILY.MEDIUM,
    fontSize: FONT_SIZE.REGULAR,
    lineHeight: FONT_SIZE.REGULAR * LINE_HEIGHT.TIGHT,
    letterSpacing: LETTER_SPACING.LOOSE,
    textTransform: 'uppercase',
  },
  LABEL: {
    fontFamily: FONT_FAMILY.MEDIUM,
    fontSize: FONT_SIZE.MEDIUM,
    lineHeight: FONT_SIZE.MEDIUM * LINE_HEIGHT.NORMAL,
    letterSpacing: LETTER_SPACING.NORMAL,
  },
  DISPLAY: {
    fontFamily: FONT_FAMILY.BOLD,
    fontSize: FONT_SIZE.DISPLAY,
    lineHeight: FONT_SIZE.DISPLAY * LINE_HEIGHT.TIGHT,
    letterSpacing: LETTER_SPACING.TIGHT,
  },
  PREMIUM_LABEL: {
    fontFamily: FONT_FAMILY.BOLD,
    fontSize: FONT_SIZE.MEDIUM,
    lineHeight: FONT_SIZE.MEDIUM * LINE_HEIGHT.TIGHT,
    letterSpacing: LETTER_SPACING.WIDE,
    textTransform: 'uppercase',
  },
};

// Export all typography constants
export default {
  FONT_FAMILY,
  FONT_SIZE,
  LINE_HEIGHT,
  LETTER_SPACING,
  TEXT_STYLE,
};