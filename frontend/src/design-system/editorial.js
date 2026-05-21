import { StyleSheet } from 'react-native';

/**
 * Editorial design system — Mirror Mirror aesthetic.
 * Square geometry, tracked uppercase labels, hairline borders, light-weight numerals.
 *
 * Usage:
 *   const { theme, isDarkMode } = useTheme();
 *   const E = makeEditorialStyles(theme, isDarkMode);
 *
 * Every screen uses E.* instead of defining its own local S object.
 * Screen-specific overrides are spread or composed on top of these tokens.
 */
export const makeEditorialStyles = (theme, isDarkMode) => ({

  // ── Root ───────────────────────────────────────────────────────
  container:  { flex: 1, backgroundColor: theme.background },
  scroll:     { paddingBottom: 48 },
  center:     { flex: 1, alignItems: 'center', justifyContent: 'center' },

  // ── Section panels ─────────────────────────────────────────────
  section:      { backgroundColor: theme.surface, paddingHorizontal: 24, paddingTop: 20, paddingBottom: 12, marginBottom: 2 },
  sectionHead:  { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  sectionTitle: { fontSize: 9, fontWeight: '800', letterSpacing: 2.5, color: theme.text.primary },
  sectionMeta:  { fontSize: 9, color: theme.text.secondary, letterSpacing: 1 },
  sectionSub:   { fontSize: 12, color: theme.text.secondary, marginBottom: 14, lineHeight: 18 },

  // ── Cards ───────────────────────────────────────────────────────
  card: {
    backgroundColor: theme.surface,
    padding: 20,
    marginBottom: 2,
  },
  cardBordered: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: isDarkMode ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.10)',
    backgroundColor: isDarkMode ? 'rgba(255,255,255,0.03)' : '#FAFAFA',
    padding: 16,
  },

  // ── Dividers ───────────────────────────────────────────────────
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: isDarkMode ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)',
    marginVertical: 0,
  },

  // ── Typography ─────────────────────────────────────────────────
  displayNum: { fontSize: 28, fontWeight: '200', color: theme.text.primary, letterSpacing: 2, lineHeight: 32 },
  heading:    { fontSize: 22, fontWeight: '300', letterSpacing: 4, color: theme.text.primary },
  subheading: { fontSize: 16, fontWeight: '300', letterSpacing: 2, color: theme.text.primary },
  label:      { fontSize: 8,  fontWeight: '700', color: theme.text.secondary, letterSpacing: 2 },
  labelLg:    { fontSize: 10, fontWeight: '700', color: theme.text.secondary, letterSpacing: 2 },
  body:       { fontSize: 16, color: theme.text.primary, lineHeight: 24 },
  bodySmall:  { fontSize: 14, color: theme.text.secondary, lineHeight: 22 },
  caption:    { fontSize: 10, color: theme.text.secondary, letterSpacing: 0.5 },

  // ── Buttons ────────────────────────────────────────────────────
  btnFilled: {
    backgroundColor: theme.primary,
    paddingVertical: 14,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnOutline: {
    borderWidth: 1,
    borderColor: theme.text.primary,
    paddingVertical: 14,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnOutlinePrimary: {
    borderWidth: 1,
    borderColor: theme.primary,
    paddingVertical: 14,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnDanger: {
    backgroundColor: '#FF3B30',
    paddingVertical: 14,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnGhost: {
    paddingVertical: 14,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnFullWidth: { width: '100%' },
  btnText:         { fontSize: 9, fontWeight: '800', letterSpacing: 2.5, color: theme.white },
  btnTextDark:     { fontSize: 9, fontWeight: '800', letterSpacing: 2.5, color: theme.text.primary },
  btnTextPrimary:  { fontSize: 9, fontWeight: '800', letterSpacing: 2.5, color: theme.primary },
  btnTextDanger:   { fontSize: 9, fontWeight: '800', letterSpacing: 2.5, color: '#FF3B30' },

  // ── Inputs ─────────────────────────────────────────────────────
  inputWrap:  { marginBottom: 16 },
  inputLabel: { fontSize: 9, fontWeight: '800', letterSpacing: 2, color: theme.text.secondary, marginBottom: 6 },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: isDarkMode ? 'rgba(255,255,255,0.20)' : 'rgba(0,0,0,0.15)',
    backgroundColor: theme.surface,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 14,
    color: theme.text.primary,
  },
  inputError: {
    borderColor: '#FF3B30',
  },
  inputErrorText: {
    fontSize: 10,
    color: '#FF3B30',
    letterSpacing: 0.5,
    marginTop: 4,
  },

  // ── Settings rows ──────────────────────────────────────────────
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: isDarkMode ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)',
  },
  settingLbl: { fontSize: 14, color: theme.text.primary, letterSpacing: 0.2 },

  // ── List items ─────────────────────────────────────────────────
  listItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 0,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: isDarkMode ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)',
  },
  listItemText: { fontSize: 14, color: theme.text.primary, flex: 1 },
  listItemMeta: { fontSize: 11, color: theme.text.secondary, letterSpacing: 0.3 },

  // ── Stats row ──────────────────────────────────────────────────
  statsRow:  { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', width: '100%' },
  statBlock: { flex: 1, alignItems: 'center' },
  statNum:   { fontSize: 26, fontWeight: '200', color: theme.text.primary, letterSpacing: 2, lineHeight: 30 },
  statLbl:   { fontSize: 8, fontWeight: '700', color: theme.text.secondary, letterSpacing: 1.5, marginTop: 3 },
  statSep:   { fontSize: 14, color: isDarkMode ? 'rgba(255,255,255,0.20)' : 'rgba(0,0,0,0.15)', paddingBottom: 10 },

  // ── Progress bar ───────────────────────────────────────────────
  progressTrack: {
    height: 2,
    backgroundColor: isDarkMode ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)',
    overflow: 'hidden',
  },
  progressFill: { height: 2 },

  // ── Chips / Tags ───────────────────────────────────────────────
  chipWrap:  { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip:      { paddingHorizontal: 14, paddingVertical: 7, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.text.secondary },
  chipOn:    { backgroundColor: theme.text.primary, borderColor: theme.text.primary },
  chipTxt:   { fontSize: 8, fontWeight: '700', color: theme.text.secondary, letterSpacing: 1.5 },
  chipTxtOn: { color: theme.white },

  // ── Quota cards ────────────────────────────────────────────────
  quotaGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  quotaCard: {
    flex: 1,
    minWidth: '45%',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: isDarkMode ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.10)',
    padding: 12,
    backgroundColor: isDarkMode ? 'rgba(255,255,255,0.03)' : '#FAFAFA',
  },
  quotaCardDim:  { opacity: 0.4 },
  quotaCardName: { fontSize: 7, fontWeight: '800', color: theme.text.secondary, letterSpacing: 1.5, marginBottom: 8 },
  quotaCount:    { fontSize: 22, fontWeight: '200', color: theme.text.primary, letterSpacing: 1 },
  quotaOf:       { fontSize: 11, fontWeight: '400', color: theme.text.secondary },
  quotaBar:      { height: 2, backgroundColor: isDarkMode ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)', marginVertical: 6, overflow: 'hidden' },
  quotaFill:     { height: 2, backgroundColor: theme.primary },
  quotaFillEmpty:{ backgroundColor: '#FF3B30' },
  quotaMeta:     { fontSize: 8, color: theme.text.secondary, letterSpacing: 1 },

  // ── Empty states ───────────────────────────────────────────────
  emptyWrap:  { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 48, paddingHorizontal: 32 },
  emptyTitle: { fontSize: 11, fontWeight: '800', letterSpacing: 2.5, color: theme.text.primary, marginBottom: 8, textAlign: 'center' },
  emptySub:   { fontSize: 12, color: theme.text.secondary, textAlign: 'center', lineHeight: 18 },

  // ── Header ─────────────────────────────────────────────────────
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: theme.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: isDarkMode ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)',
  },
  headerTitle:   { fontSize: 9, fontWeight: '800', letterSpacing: 3, color: theme.text.primary },
  headerAction:  { fontSize: 9, fontWeight: '700', letterSpacing: 1.5, color: theme.primary },
  headerBack:    { padding: 4 },

  // ── Auth forms ─────────────────────────────────────────────────
  authContainer: { flex: 1, backgroundColor: theme.background },
  authInner:     { flex: 1, paddingHorizontal: 28, justifyContent: 'center' },
  authLogo:      { fontSize: 11, fontWeight: '800', letterSpacing: 4, color: theme.primary, textAlign: 'center', marginBottom: 4 },
  authTagline:   { fontSize: 9, fontWeight: '400', letterSpacing: 2, color: theme.text.secondary, textAlign: 'center', marginBottom: 40 },
  authTitle:     { fontSize: 18, fontWeight: '300', letterSpacing: 3, color: theme.text.primary, marginBottom: 28 },
  authSwitch:    { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 24 },
  authSwitchTxt: { fontSize: 12, color: theme.text.secondary },
  authSwitchLink:{ fontSize: 12, fontWeight: '700', color: theme.primary, marginLeft: 4 },

  // ── Score display ──────────────────────────────────────────────
  scoreBig:      { fontSize: 64, fontWeight: '200', color: theme.text.primary, letterSpacing: -2, lineHeight: 68 },
  scoreLabel:    { fontSize: 9, fontWeight: '800', letterSpacing: 3, color: theme.text.secondary, marginTop: 4 },
  scoreSub:      { fontSize: 11, color: theme.text.secondary, letterSpacing: 1, marginTop: 2 },

  // ── Pill / badge ───────────────────────────────────────────────
  pill:       { paddingHorizontal: 10, paddingVertical: 4, borderWidth: StyleSheet.hairlineWidth, borderColor: isDarkMode ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.10)' },
  pillTxt:    { fontSize: 8, fontWeight: '700', letterSpacing: 1.5, color: theme.text.secondary },
  pillPrimary:    { borderColor: theme.primary, backgroundColor: theme.primary + '15' },
  pillPrimaryTxt: { color: theme.primary },
});
