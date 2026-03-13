import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { COLORS } from '../constants/colors';

/**
 * QuotaStatusBar — Subtle inline quota usage display
 * @param {string} featureType - e.g. "detailed_analysis"
 * @param {number} used - Number of uses consumed
 * @param {number} limit - Total quota limit
 * @param {string} resetPeriod - "daily" or "monthly"
 * @param {boolean} isPremium - If true, shows "Unlimited ✓"
 * @param {object} style - Optional style override
 */
const QuotaStatusBar = ({ featureType, used, limit, resetPeriod, isPremium, style }) => {
  if (isPremium) {
    return (
      <View style={[styles.container, style]}>
        <Text style={styles.premium}>Unlimited ✓</Text>
      </View>
    );
  }

  const remaining = Math.max(0, limit - used);
  const label = featureType ? featureType.replace(/_/g, ' ') : 'analyses';

  return (
    <View style={[styles.container, style]}>
      <Text style={[styles.text, remaining === 0 && styles.exhausted]}>
        {remaining === 0
          ? `No ${label} remaining this ${resetPeriod}`
          : `${remaining} of ${limit} ${label} remaining this ${resetPeriod}`}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { paddingVertical: 6, alignItems: 'center' },
  text:      { fontSize: 12, color: COLORS.text?.secondary || '#757575' },
  exhausted: { color: COLORS.error || '#C64B8C' },
  premium:   { fontSize: 12, color: COLORS.success || '#98D7C2', fontWeight: '600' },
});

export default QuotaStatusBar;
