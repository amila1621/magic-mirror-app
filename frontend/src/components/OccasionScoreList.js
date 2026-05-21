import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { COLORS } from '../constants/colors';

const scoreColor = (score) => {
  if (score >= 8.5) return COLORS.primary || '#B87EA8';
  if (score >= 6.0) return COLORS.gold || '#C9A870';
  return COLORS.muted || '#9A8AA8';
};

const formatOccasion = (str) =>
  str.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

const OccasionScoreList = ({ occasions = [], style }) => {
  if (occasions.length === 0) return null;

  return (
    <View style={[styles.container, style]}>
      {occasions.slice(0, 6).map((item, i) => {
        const label = item.occasion || item.name || '';
        const color = scoreColor(item.score);
        const isLast = i === Math.min(occasions.length, 6) - 1;
        return (
          <View key={i} style={[styles.row, !isLast && styles.rowDivider]}>
            <Text style={styles.occasionName}>{formatOccasion(label)}</Text>
            <Text style={[styles.occasionScore, { color }]}>
              {Number(item.score).toFixed(1)}
            </Text>
          </View>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginHorizontal: 16,
    marginBottom: 12,
    paddingVertical: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 16,
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border || '#F0E8F0',
  },
  occasionName: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
    color: COLORS.text?.primary || '#1C1428',
    letterSpacing: -0.1,
  },
  occasionScore: {
    fontSize: 26,
    fontWeight: '200',
    letterSpacing: -1,
    lineHeight: 30,
  },
});

export default OccasionScoreList;
