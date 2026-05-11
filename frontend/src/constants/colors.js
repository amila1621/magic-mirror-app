// ─── Mirror Mirror v5 Design System ─────────────────────────────────────────
//
//  Mauve  #B87EA8   primary — active states, highlights, links
//  Burg   #7B2D42   action  — CTAs, FAB, primary buttons
//  Plum   #1C1428   deep    — dark surfaces, text/ink, headers
//  Gold   #C9A870   accent  — streaks, premium badges, highlights
//  Ivory  #FAF7F3   base    — app background (warm paper, not clinical white)
//  White  #FFFFFF   surface — card backgrounds (lifts off the ivory base)
//
// ─────────────────────────────────────────────────────────────────────────────

export const LIGHT_THEME = {
  // Brand colors
  primary:       '#B87EA8',   // Mauve — active states, tab indicators, links
  accent:        '#7B2D42',   // Burgundy — CTAs, camera FAB, primary buttons
  deep:          '#1C1428',   // Plum — ink, dark surfaces, screen headers
  gold:          '#C9A870',   // Gold — streak badges, premium highlights
  muted:         '#9A8AA8',   // Muted mauve — secondary labels, placeholders

  // Pale tints (for backgrounds, pills, icon wraps)
  primaryPale:   '#F5EDF3',   // Mauve pale
  accentPale:    '#F5E6EA',   // Burgundy pale
  goldPale:      '#FBF0DC',   // Gold pale

  // Neutral
  white:         '#FFFFFF',
  black:         '#000000',
  gray:          '#E8DDE8',   // Hard border
  lightGray:     '#F0E8F0',   // Subtle border
  darkGray:      '#3A2E4A',   // Dark muted for text on dark surfaces

  // Backwards-compat aliases (used widely across screens)
  secondary:     '#FAFAFA',   // Card surface
  deepTeal:      '#1C1428',   // Was teal CTA — now plum (same role)
  mint:          '#C9A870',   // Was mint — now gold (same accent role)
  periwinkle:    '#F5EDF3',   // Was periwinkle — now mauve pale

  // Surfaces
  background:    '#FAF7F3',   // Warm Ivory — app background ("paper, not white")
  surface:       '#FFFFFF',   // Pure white — cards lift off the ivory base

  // Borders
  border:        '#F0E8F0',   // Subtle border
  borderHard:    '#E8DDE8',   // Visible border

  // Text
  text: {
    primary:     '#1C1428',   // Ink / plum
    secondary:   '#9A8AA8',   // Muted mauve
    tertiary:    '#C4B8CC',   // Very muted
    inverse:     '#FFFFFF',   // On dark surfaces
  },

  // Status — kept neutral, not brand-overloaded
  success:       '#5A9E7A',   // Green
  error:         '#C0392B',   // Red
  warning:       '#C9A870',   // Gold (reuse)
  info:          '#B87EA8',   // Mauve (reuse)
};

export const DARK_THEME = {
  // Brand colors (brightened for dark mode legibility)
  primary:       '#C99ABD',   // Lighter mauve on dark
  accent:        '#C4607A',   // Lighter burgundy on dark
  deep:          '#0D0A12',   // Deeper plum for dark bg
  gold:          '#DDB87C',   // Lighter gold on dark
  muted:         '#7A6A88',   // Darker muted

  // Pale tints
  primaryPale:   'rgba(184,126,168,0.15)',
  accentPale:    'rgba(123,45,66,0.20)',
  goldPale:      'rgba(201,168,112,0.15)',

  // Neutral
  white:         '#FFFFFF',
  black:         '#000000',
  gray:          '#2A1E3A',
  lightGray:     '#1E1428',
  darkGray:      '#3A2E4A',

  // Backwards-compat aliases
  secondary:     '#1C1428',
  deepTeal:      '#0D0A12',
  mint:          '#DDB87C',
  periwinkle:    'rgba(184,126,168,0.15)',

  // Surfaces
  background:    '#0D0A12',   // Deep plum/near-black
  surface:       '#1C1428',   // Plum card surface

  // Borders
  border:        'rgba(255,255,255,0.07)',
  borderHard:    'rgba(255,255,255,0.12)',

  // Text
  text: {
    primary:     '#FAF7F3',   // Warm white
    secondary:   '#9A8AA8',   // Muted mauve
    tertiary:    '#5A4E6A',   // Very muted
    inverse:     '#1C1428',   // On light surfaces
  },

  // Status
  success:       '#7BC4A8',
  error:         '#E55A6A',
  warning:       '#DDB87C',
  info:          '#C99ABD',
};

// Default export — used by the majority of the codebase via `import { COLORS }`
export const COLORS = LIGHT_THEME;
