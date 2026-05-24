import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../utils/ThemeContext';

/**
 * QuotaExceededState — Paywall shown when user exhausts quota
 * @param {string} featureName - Human-readable feature name (e.g. "detailed analysis")
 * @param {string} resetDate - ISO date string for quota reset
 * @param {function} onUpgrade - Called when "Upgrade to Premium" is tapped
 * @param {function} onRemind - Optional — called when "Remind me" is tapped
 * @param {object} style - Optional container style override
 */
const QuotaExceededState = ({ featureName = 'analysis', resetDate, onUpgrade, onRemind, style }) => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const formattedDate = resetDate
    ? new Date(resetDate).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
    : 'next period';

  return (
    <View style={[styles.container, { backgroundColor: theme.surface }, style]}>
      <Text style={styles.icon}>🔒</Text>
      <Text style={[styles.title, { color: theme.text.primary }]}>{t('quota.dailyLimitReached')}</Text>
      <Text style={[styles.subtitle, { color: theme.text.secondary }]}>{t('quota.upgradeForMore')}</Text>

      <TouchableOpacity style={[styles.upgradeBtn, { backgroundColor: theme.accent }]} onPress={onUpgrade} activeOpacity={0.8}>
        <Text style={[styles.upgradeBtnText, { color: theme.text.inverse }]}>{t('common.upgrade')}</Text>
      </TouchableOpacity>

      {onRemind && (
        <TouchableOpacity onPress={onRemind} style={styles.remindBtn}>
          <Text style={[styles.remindText, { color: theme.primary }]}>{t('quota.upgradeForMore')}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container:      { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  icon:           { fontSize: 56, marginBottom: 20 },
  title:          { fontSize: 28, fontWeight: '600', letterSpacing: 0, textAlign: 'center', marginBottom: 10, lineHeight: 34 },
  subtitle:       { fontSize: 14, marginBottom: 32, textAlign: 'center' },
  upgradeBtn:     { paddingHorizontal: 36, paddingVertical: 14, width: '100%', alignItems: 'center', marginBottom: 16, borderRadius: 8, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 6, elevation: 2 },
  upgradeBtnText: { fontWeight: '600', fontSize: 14, letterSpacing: 0.3, textTransform: 'uppercase' },
  remindBtn:      { paddingVertical: 8 },
  remindText:     { fontSize: 13 },
});

export default QuotaExceededState;
