import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { COLORS } from '../../constants/colors';
import useStreakStore from '../../store/zustand/streakStore';

const StreakBadge = ({ size = 'normal' }) => {
  const { currentStreak } = useStreakStore();

  if (currentStreak === 0) return null;

  const isHot = currentStreak >= 7;

  return (
    <View style={[styles.container, size === 'small' && styles.small]}>
      <MaterialCommunityIcons
        name={isHot ? 'fire' : 'lightning-bolt'}
        size={size === 'small' ? 14 : 16}
        color={COLORS.gold}
      />
      <Text style={[styles.count, size === 'small' && styles.smallText]}>
        {currentStreak}
      </Text>
      <Text style={[styles.label, size === 'small' && styles.smallLabel]}>
        day streak
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.goldPale,
    paddingHorizontal: 12,
    paddingVertical: 6,
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.gold,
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
    fontWeight: '200',
    color: COLORS.gold,
    letterSpacing: 1,
  },
  label: {
    fontSize: 9,
    color: COLORS.gold,
    fontWeight: '800',
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  smallText: { fontSize: 16 },
  smallLabel: { fontSize: 8 },
});

export default StreakBadge;
