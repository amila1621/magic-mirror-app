import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../utils/ThemeContext';
import { makeEditorialStyles } from '../design-system/editorial';

/**
 * UpgradePromptBanner — Free-to-premium upgrade CTA shown below Quick Score results
 * @param {number} remainingCount - Remaining free detailed analyses (0 = show upgrade CTA)
 * @param {boolean} isPremium - If true, renders premium action variant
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
  const { theme, isDarkMode } = useTheme();
  const E = makeEditorialStyles(theme, isDarkMode);

  const bannerBg = isDarkMode ? 'rgba(255,255,255,0.04)' : '#F8F4FF';
  const hairlineBorder = {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: isDarkMode ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.10)',
  };

  if (isPremium) {
    return (
      <View style={[styles.container, hairlineBorder, { backgroundColor: bannerBg }, style]}>
        <Text style={[E.sectionTitle, { marginBottom: 12, textAlign: 'center' }]}>
          {t('subscription.features.unlimitedDetailed').toUpperCase()}
        </Text>
        <TouchableOpacity
          style={[E.btnFilled, E.btnFullWidth]}
          onPress={onPressDetailed}
          activeOpacity={0.8}
        >
          <Text style={[E.btnText, { textTransform: 'uppercase' }]}>
            {t('subscription.features.unlimitedDetailed')}
          </Text>
        </TouchableOpacity>
        <Text style={[E.label, { color: theme.primary, marginTop: 10, textAlign: 'center' }]}>
          {t('quota.unlimited').toUpperCase()} ✓
        </Text>
      </View>
    );
  }

  const hasRemaining = remainingCount > 0;

  return (
    <View style={[styles.container, hairlineBorder, { backgroundColor: bannerBg }, style]}>
      <Text style={[E.sectionTitle, { marginBottom: 12, textAlign: 'center' }]}>
        {hasRemaining
          ? t('subscription.features.unlimitedDetailed').toUpperCase()
          : t('subscription.upgradeToPremium').toUpperCase()}
      </Text>

      <TouchableOpacity
        style={[
          E.btnFilled,
          E.btnFullWidth,
          !hasRemaining && { backgroundColor: theme.accent || theme.primary },
        ]}
        onPress={hasRemaining ? onPressDetailed : onPressUpgrade}
        activeOpacity={0.8}
      >
        <Text style={[E.btnText, { textTransform: 'uppercase' }]}>
          {hasRemaining
            ? t('subscription.features.unlimitedDetailed')
            : t('common.upgrade')}
        </Text>
      </TouchableOpacity>

      <Text style={[E.caption, { textAlign: 'center', marginTop: 10, lineHeight: 18 }]}>
        {hasRemaining
          ? t('subscription.features.personalizedDesc')
          : t('quota.upgradeForMore')}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: 20,
    marginTop: 16,
    alignItems: 'center',
  },
});

export default UpgradePromptBanner;
