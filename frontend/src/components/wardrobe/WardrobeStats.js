import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { COLORS } from '../../constants/colors';

const StatCell = ({ icon, value, label, flex = 1 }) => (
  <View style={[styles.cell, { flex }]}>
    <MaterialCommunityIcons name={icon} size={20} color={COLORS.primary} style={styles.cellIcon} />
    <Text style={styles.cellValue}>{value}</Text>
    <Text style={styles.cellLabel}>{label}</Text>
  </View>
);

const WardrobeStats = ({ stats }) => {
  if (!stats) return null;

  const categoryCount = stats.items_by_category
    ? Object.keys(stats.items_by_category).length
    : 0;
  const colorCount = stats.items_by_color
    ? Object.keys(stats.items_by_color).length
    : 0;
  return (
    <View style={styles.container}>
      <View style={styles.row}>
        <StatCell icon="hanger" value={stats.total_items || 0} label="Items" />
        <View style={styles.divider} />
        <StatCell icon="shape-outline" value={categoryCount} label="Categories" />
        <View style={styles.divider} />
        <StatCell icon="palette-outline" value={colorCount} label="Colors" />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: COLORS.white,
    marginHorizontal: 8,
    marginTop: 12,
    marginBottom: 4,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.lightGray,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 8,
  },
  divider: {
    width: StyleSheet.hairlineWidth,
    height: 36,
    backgroundColor: COLORS.lightGray,
  },
  cell: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  cellIcon: {
    marginBottom: 4,
  },
  cellValue: {
    fontSize: 20,
    fontWeight: '200',
    color: COLORS.text.primary,
    marginBottom: 2,
  },
  cellLabel: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    color: COLORS.text.secondary,
    textAlign: 'center',
  },
});

export default WardrobeStats;
