import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../../utils/ThemeContext';

const StatCell = ({ icon, value, label, flex = 1, theme }) => (
  <View style={[styles.cell, { flex }]}>
    <MaterialCommunityIcons name={icon} size={20} color={theme.primary} style={styles.cellIcon} />
    <Text style={[styles.cellValue, { color: theme.text.primary }]}>{value}</Text>
    <Text style={[styles.cellLabel, { color: theme.text.secondary }]}>{label}</Text>
  </View>
);

const WardrobeStats = ({ stats }) => {
  const { theme } = useTheme();
  if (!stats) return null;

  const categoryCount = stats.items_by_category
    ? Object.keys(stats.items_by_category).length
    : 0;
  const colorCount = stats.items_by_color
    ? Object.keys(stats.items_by_color).length
    : 0;
  return (
    <View style={[styles.container, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={styles.row}>
        <StatCell icon="hanger" value={stats.total_items || 0} label="Items" theme={theme} />
        <View style={[styles.divider, { backgroundColor: theme.border }]} />
        <StatCell icon="shape-outline" value={categoryCount} label="Categories" theme={theme} />
        <View style={[styles.divider, { backgroundColor: theme.border }]} />
        <StatCell icon="palette-outline" value={colorCount} label="Colors" theme={theme} />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginHorizontal: 8,
    marginTop: 12,
    marginBottom: 4,
    overflow: 'hidden',
    borderRadius: 8,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 8,
  },
  divider: {
    width: 1,
    height: 36,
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
    fontWeight: '600',
    marginBottom: 2,
  },
  cellLabel: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    textAlign: 'center',
  },
});

export default WardrobeStats;
