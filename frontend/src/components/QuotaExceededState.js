import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { COLORS } from '../constants/colors';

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
  const formattedDate = resetDate
    ? new Date(resetDate).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
    : 'next period';

  return (
    <View style={[styles.container, style]}>
      <Text style={styles.icon}>🔒</Text>
      <Text style={styles.title}>{t('quota.dailyLimitReached')}</Text>
      <Text style={styles.subtitle}>{t('quota.upgradeForMore')}</Text>

      <TouchableOpacity style={styles.upgradeBtn} onPress={onUpgrade} activeOpacity={0.8}>
        <Text style={styles.upgradeBtnText}>{t('common.upgrade')}</Text>
      </TouchableOpacity>

      {onRemind && (
        <TouchableOpacity onPress={onRemind} style={styles.remindBtn}>
          <Text style={styles.remindText}>{t('quota.upgradeForMore')}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container:      { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  icon:           { fontSize: 56, marginBottom: 20 },
  title:          { fontSize: 28, fontWeight: '200', letterSpacing: 2, color: COLORS.text?.primary || '#333333', textAlign: 'center', marginBottom: 10, lineHeight: 34 },
  subtitle:       { fontSize: 14, color: COLORS.text?.secondary || '#757575', marginBottom: 32, textAlign: 'center' },
  upgradeBtn:     { backgroundColor: COLORS.primary || '#FF8370', paddingHorizontal: 36, paddingVertical: 14, width: '100%', alignItems: 'center', marginBottom: 16 },
  upgradeBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 9, letterSpacing: 2.5, textTransform: 'uppercase' },
  remindBtn:      { paddingVertical: 8 },
  remindText:     { color: COLORS.deepTeal || '#006D77', fontSize: 13 },
});

export default QuotaExceededState;
