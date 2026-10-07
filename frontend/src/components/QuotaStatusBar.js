import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../utils/ThemeContext';

/**
 * QuotaStatusBar — Subtle inline quota usage display
 * @param {string} featureType - e.g. "detailed_analysis"
 * @param {number} used - Number of uses consumed
 * @param {number} limit - Total quota limit
 * @param {string} resetPeriod - "daily" or "monthly"
 * @param {boolean} isPremium - If true, renders nothing
 * @param {object} style - Optional style override
 */
const QuotaStatusBar = ({ featureType, used, limit, resetPeriod, isPremium, style }) => {
  const { theme } = useTheme();

  if (isPremium) return null;

  const remaining = Math.max(0, limit - used);
  const label = featureType ? featureType.replace(/_/g, ' ') : 'analyses';

  return (
    <View style={[styles.container, style]}>
      <Text style={[
        styles.text,
        { color: theme.text.secondary },
        remaining === 0 && styles.exhausted,
      ]}>
        {remaining === 0
          ? `No ${label} remaining this ${resetPeriod}`.toUpperCase()
          : `${remaining} of ${limit} ${label} remaining this ${resetPeriod}`.toUpperCase()}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { paddingVertical: 6, alignItems: 'center' },
  text:      { fontSize: 12, fontWeight: '600', letterSpacing: 0.3 },
  exhausted: { color: '#FF3B30' },
});

export default QuotaStatusBar;
