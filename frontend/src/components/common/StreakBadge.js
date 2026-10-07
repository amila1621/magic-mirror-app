import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../../utils/ThemeContext';
import useStreakStore from '../../store/zustand/streakStore';

const StreakBadge = ({ size = 'normal' }) => {
  const { theme, isDarkMode } = useTheme();
  const { currentStreak } = useStreakStore();

  if (currentStreak === 0) return null;

  const isHot = currentStreak >= 7;
  const badgeBg = isDarkMode ? 'rgba(221,184,124,0.15)' : theme.goldPale;

  return (
    <View style={[styles.container, size === 'small' && styles.small, { backgroundColor: badgeBg, borderColor: theme.gold }]}>
      <MaterialCommunityIcons
        name={isHot ? 'fire' : 'lightning-bolt'}
        size={size === 'small' ? 14 : 16}
        color={theme.gold}
      />
      <Text style={[styles.count, size === 'small' && styles.smallText, { color: theme.gold }]}>
        {currentStreak}
      </Text>
      <Text style={[styles.label, size === 'small' && styles.smallLabel, { color: theme.text.secondary }]}>
        day streak
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    gap: 6,
    borderWidth: 1,
    borderRadius: 8,
    alignSelf: 'flex-start',
    marginHorizontal: 16,
    marginTop: 8,
  },
  small: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  count: {
    fontSize: 20,
    fontWeight: '600',
    letterSpacing: 0,
  },
  label: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  smallText: { fontSize: 16 },
  smallLabel: { fontSize: 8 },
});

export default StreakBadge;
