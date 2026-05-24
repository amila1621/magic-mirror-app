import { StyleSheet } from 'react-native';

/**
 * Mirror Mirror design system — warm, rounded, shadow-based aesthetic.
 * Matches the original UI: mauve/burgundy palette, rounded corners, soft shadows.
 *
 * Usage:
 *   const { theme, isDarkMode } = useTheme();
 *   const E = makeEditorialStyles(theme, isDarkMode);
 */
export const makeEditorialStyles = (theme, isDarkMode) => ({

  // ── Root ───────────────────────────────────────────────────────
  container:  { flex: 1, backgroundColor: theme.background },
  scroll:     { paddingBottom: 48 },
  center:     { flex: 1, alignItems: 'center', justifyContent: 'center' },

  // ── Section panels ─────────────────────────────────────────────
  section:      { backgroundColor: theme.surface, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 16, marginBottom: 12, borderRadius: 12 },
  sectionHead:  { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  sectionTitle: { fontSize: 16, fontWeight: '600', letterSpacing: 0.3, color: theme.text.primary },
  sectionMeta:  { fontSize: 13, color: theme.text.secondary },
  sectionSub:   { fontSize: 14, color: theme.text.secondary, marginBottom: 14, lineHeight: 20 },

  // ── Cards ───────────────────────────────────────────────────────
  card: {
    backgroundColor: theme.surface,
    borderRadius: 12,
    padding: 20,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: isDarkMode ? 0.3 : 0.08,
    shadowRadius: 6,
    elevation: isDarkMode ? 6 : 2,
  },
  cardBordered: {
    borderWidth: 1,
    borderColor: isDarkMode ? 'rgba(255,255,255,0.10)' : 'rgba(184,126,168,0.20)',
    backgroundColor: isDarkMode ? 'rgba(255,255,255,0.05)' : '#FAFAFA',
    borderRadius: 12,
    padding: 16,
  },

  // ── Dividers ───────────────────────────────────────────────────
  divider: {
    height: 1,
    backgroundColor: isDarkMode ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)',
    marginVertical: 8,
  },

  // ── Typography ─────────────────────────────────────────────────
  displayNum: { fontSize: 32, fontWeight: 'bold', color: theme.text.primary, letterSpacing: 0, lineHeight: 38 },
  heading:    { fontSize: 24, fontWeight: 'bold', letterSpacing: 0.2, color: theme.text.primary },
  subheading: { fontSize: 18, fontWeight: '600', letterSpacing: 0.1, color: theme.text.primary },
  label:      { fontSize: 12, fontWeight: '500', color: theme.text.secondary, letterSpacing: 0.2 },
  labelLg:    { fontSize: 14, fontWeight: '600', color: theme.text.secondary, letterSpacing: 0.2 },
  body:       { fontSize: 16, color: theme.text.primary, lineHeight: 24 },
  bodySmall:  { fontSize: 14, color: theme.text.secondary, lineHeight: 22 },
  caption:    { fontSize: 12, color: theme.text.secondary, letterSpacing: 0.1 },

  // ── Buttons ────────────────────────────────────────────────────
  btnFilled: {
    backgroundColor: theme.primary,
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: theme.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    
  },
  btnOutline: {
    borderWidth: 1.5,
    borderColor: theme.primary,
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnOutlinePrimary: {
    borderWidth: 1.5,
    borderColor: theme.primary,
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnDanger: {
    backgroundColor: '#C0392B',
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnGhost: {
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnFullWidth: { width: '100%' },
  btnText:         { fontSize: 15, fontWeight: '600', letterSpacing: 0.3, color: '#FFFFFF' },
  btnTextDark:     { fontSize: 15, fontWeight: '600', letterSpacing: 0.3, color: theme.text.primary },
  btnTextPrimary:  { fontSize: 15, fontWeight: '600', letterSpacing: 0.3, color: theme.primary },
  btnTextDanger:   { fontSize: 15, fontWeight: '600', letterSpacing: 0.3, color: '#C0392B' },

  // ── Inputs ─────────────────────────────────────────────────────
  inputWrap:  { marginBottom: 16 },
  inputLabel: { fontSize: 14, fontWeight: '500', letterSpacing: 0.2, color: theme.text.secondary, marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: isDarkMode ? 'rgba(255,255,255,0.15)' : 'rgba(184,126,168,0.30)',
    backgroundColor: theme.surface,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 8,
    fontSize: 16,
    color: theme.text.primary,
  },
  inputError: {
    borderColor: '#C0392B',
  },
  inputErrorText: {
    fontSize: 12,
    color: '#C0392B',
    marginTop: 4,
  },

  // ── Settings rows ──────────────────────────────────────────────
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: isDarkMode ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.06)',
  },
  settingLbl: { fontSize: 16, color: theme.text.primary },

  // ── List items ─────────────────────────────────────────────────
  listItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 0,
    borderBottomWidth: 1,
    borderBottomColor: isDarkMode ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.06)',
  },
  listItemText: { fontSize: 16, color: theme.text.primary, flex: 1 },
  listItemMeta: { fontSize: 13, color: theme.text.secondary },

  // ── Stats row ──────────────────────────────────────────────────
  statsRow:  { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', width: '100%' },
  statBlock: { flex: 1, alignItems: 'center' },
  statNum:   { fontSize: 28, fontWeight: 'bold', color: theme.text.primary, letterSpacing: 0, lineHeight: 34 },
  statLbl:   { fontSize: 12, fontWeight: '500', color: theme.text.secondary, letterSpacing: 0.2, marginTop: 3 },
  statSep:   { fontSize: 20, color: isDarkMode ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.12)', paddingBottom: 10 },

  // ── Progress bar ───────────────────────────────────────────────
  progressTrack: {
    height: 6,
    backgroundColor: isDarkMode ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.07)',
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: { height: 6, borderRadius: 3 },

  // ── Chips / Tags ───────────────────────────────────────────────
  chipWrap:  { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip:      { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20, borderWidth: 1, borderColor: isDarkMode ? 'rgba(255,255,255,0.15)' : 'rgba(184,126,168,0.30)' },
  chipOn:    { backgroundColor: theme.primary, borderColor: theme.primary },
  chipTxt:   { fontSize: 13, fontWeight: '500', color: theme.text.secondary },
  chipTxtOn: { color: '#FFFFFF' },

  // ── Quota cards ────────────────────────────────────────────────
  quotaGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  quotaCard: {
    flex: 1,
    minWidth: '45%',
    borderRadius: 12,
    padding: 14,
    backgroundColor: isDarkMode ? 'rgba(255,255,255,0.05)' : theme.surface,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: isDarkMode ? 0.2 : 0.06,
    shadowRadius: 4,
    elevation: isDarkMode ? 3 : 1,
  },
  quotaCardDim:  { opacity: 0.4 },
  quotaCardName: { fontSize: 12, fontWeight: '600', color: theme.text.secondary, letterSpacing: 0.2, marginBottom: 8 },
  quotaCount:    { fontSize: 24, fontWeight: 'bold', color: theme.text.primary },
  quotaOf:       { fontSize: 13, fontWeight: '400', color: theme.text.secondary },
  quotaBar:      { height: 4, backgroundColor: isDarkMode ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.07)', borderRadius: 2, marginVertical: 8, overflow: 'hidden' },
  quotaFill:     { height: 4, borderRadius: 2, backgroundColor: theme.primary },
  quotaFillEmpty:{ backgroundColor: '#C0392B' },
  quotaMeta:     { fontSize: 11, color: theme.text.secondary },

  // ── Empty states ───────────────────────────────────────────────
  emptyWrap:  { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 48, paddingHorizontal: 32 },
  emptyTitle: { fontSize: 18, fontWeight: '600', letterSpacing: 0.2, color: theme.text.primary, marginBottom: 10, textAlign: 'center' },
  emptySub:   { fontSize: 14, color: theme.text.secondary, textAlign: 'center', lineHeight: 20 },

  // ── Header ─────────────────────────────────────────────────────
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: theme.surface,
    borderBottomWidth: 1,
    borderBottomColor: isDarkMode ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)',
  },
  headerTitle:   { fontSize: 18, fontWeight: '700', letterSpacing: 0.2, color: theme.text.primary },
  headerAction:  { fontSize: 14, fontWeight: '600', color: theme.primary },
  headerBack:    { padding: 4 },

  // ── Auth forms ─────────────────────────────────────────────────
  authContainer: { flex: 1, backgroundColor: theme.background },
  authInner:     { flex: 1, paddingHorizontal: 28, justifyContent: 'center' },
  authLogo:      { fontSize: 28, fontWeight: 'bold', letterSpacing: 1, color: theme.primary, textAlign: 'center', marginBottom: 4 },
  authTagline:   { fontSize: 14, fontWeight: '400', letterSpacing: 0.3, color: theme.text.secondary, textAlign: 'center', marginBottom: 40 },
  authTitle:     { fontSize: 22, fontWeight: '700', letterSpacing: 0.2, color: theme.text.primary, marginBottom: 28 },
  authSwitch:    { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 24 },
  authSwitchTxt: { fontSize: 14, color: theme.text.secondary },
  authSwitchLink:{ fontSize: 14, fontWeight: '700', color: theme.primary, marginLeft: 4 },

  // ── Score display ──────────────────────────────────────────────
  scoreBig:      { fontSize: 64, fontWeight: 'bold', color: theme.text.primary, letterSpacing: 0, lineHeight: 72 },
  scoreLabel:    { fontSize: 14, fontWeight: '600', letterSpacing: 0.3, color: theme.text.secondary, marginTop: 4 },
  scoreSub:      { fontSize: 13, color: theme.text.secondary, marginTop: 2 },

  // ── Pill / badge ───────────────────────────────────────────────
  pill:           { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 20, borderWidth: 1, borderColor: isDarkMode ? 'rgba(255,255,255,0.15)' : 'rgba(184,126,168,0.25)' },
  pillTxt:        { fontSize: 12, fontWeight: '500', color: theme.text.secondary },
  pillPrimary:    { borderColor: theme.primary, backgroundColor: theme.primary + '18' },
  pillPrimaryTxt: { color: theme.primary },
});
