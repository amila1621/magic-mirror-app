import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { COLORS } from '../constants/colors';

/**
 * UpgradePromptBanner — Free-to-premium upgrade CTA shown below Quick Score results
 * @param {number} remainingCount - Remaining free detailed analyses (0 = show upgrade CTA)
 * @param {boolean} isPremium - If true, renders nothing
 * @param {function} onPressDetailed - Called when user taps "Get Detailed Analysis"
 * @param {function} onPressUpgrade - Called when user taps "Upgrade to Premium"
 * @param {object} style - Optional container style override
 */
const UpgradePromptBanner = ({
  remainingCount = 0,
  isPremium = false,
  onPressDetailed,
  onPressUpgrade,
  style,
}) => {
  const { t } = useTranslation();

  if (isPremium) {
    return (
      <View style={[styles.container, style]}>
        <Text style={styles.title}>{t('subscription.features.unlimitedDetailed')}</Text>
        <TouchableOpacity
          style={[styles.button, { backgroundColor: COLORS.primary }]}
          onPress={onPressDetailed}
          activeOpacity={0.8}
        >
          <Text style={styles.buttonText}>{t('subscription.features.unlimitedDetailed')}</Text>
        </TouchableOpacity>
        <Text style={styles.unlimited}>{t('quota.unlimited')} ✓</Text>
      </View>
    );
  }

  const hasRemaining = remainingCount > 0;

  return (
    <View style={[styles.container, style]}>

      <Text style={styles.title}>
        {hasRemaining ? t('subscription.features.unlimitedDetailed') : t('subscription.upgradeToPremium')}
      </Text>

       <TouchableOpacity
        style={[styles.button, { backgroundColor: hasRemaining ? COLORS.primary : COLORS.accent }]}
        onPress={hasRemaining ? onPressDetailed : onPressUpgrade}
        activeOpacity={0.8}
      >
        <Text style={styles.buttonText}>
          {hasRemaining
            ? t('subscription.features.unlimitedDetailed')
            : t('common.upgrade')}
        </Text>
      </TouchableOpacity>

      <Text style={styles.subtitle}>
        {hasRemaining
          ? t('subscription.features.personalizedDesc')
          : t('quota.upgradeForMore')}
      </Text>

    </View>
  );
};

const styles = StyleSheet.create({
  container:  { backgroundColor: '#F8F4FF', borderRadius: 16, padding: 20, marginTop: 16, alignItems: 'center' },
  emoji:      { fontSize: 28, marginBottom: 8 },
  title:      { fontSize: 16, fontWeight: '700', color: COLORS.text?.primary || '#333333', textAlign: 'center', marginBottom: 6 },
  subtitle:   { fontSize: 13, color: COLORS.text?.secondary || '#757575', textAlign: 'center', lineHeight: 18, marginBottom: 16, marginTop: 10 },
  button:     { paddingHorizontal: 24, paddingVertical: 13, borderRadius: 24, width: '100%', alignItems: 'center' },
  buttonText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  unlimited:  { fontSize: 12, color: '#4CAF50', fontWeight: '600', marginTop: 10 },
});

export default UpgradePromptBanner;
