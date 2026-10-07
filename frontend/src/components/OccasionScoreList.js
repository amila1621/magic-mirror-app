import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../utils/ThemeContext';

const formatOccasion = (str) =>
  str.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

const OccasionScoreList = ({ occasions = [], style }) => {
  const { theme } = useTheme();

  const scoreColor = (score) => {
    if (score >= 8.5) return theme.primary;
    if (score >= 6.0) return theme.gold;
    return theme.muted;
  };

  if (occasions.length === 0) return null;

  return (
    <View style={[styles.container, { backgroundColor: theme.surface }, style]}>
      {occasions.slice(0, 6).map((item, i) => {
        const label = item.occasion || item.name || '';
        const color = scoreColor(item.score);
        const isLast = i === Math.min(occasions.length, 6) - 1;
        return (
          <View key={i} style={[styles.row, !isLast && { borderBottomWidth: 1, borderBottomColor: theme.border }]}>
            <Text style={[styles.occasionName, { color: theme.text.primary }]}>{formatOccasion(label)}</Text>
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
  occasionName: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
    letterSpacing: -0.1,
  },
  occasionScore: {
    fontSize: 26,
    fontWeight: '600',
    lineHeight: 30,
  },
});

export default OccasionScoreList;
