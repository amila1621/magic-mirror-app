import React from 'react';
import { View, Text, FlatList, StyleSheet } from 'react-native';
import { COLORS } from '../constants/colors';

const scoreColor = (score) => {
  if (score >= 8.5) return COLORS.success || '#98D7C2';
  if (score >= 6.0) return '#FFC107';
  return COLORS.error || '#C64B8C';
};

const formatOccasion = (str) =>
  str.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

/**
 * OccasionScoreList — Horizontal scrolling list of occasion compatibility scores
 * @param {Array} occasions - Array of {occasion: string, score: number}
 * @param {object} style - Optional container style override
 */
const OccasionScoreList = ({ occasions = [], style }) => {
  if (occasions.length === 0) return null;

  const renderItem = ({ item }) => {
    const label = item.occasion || item.name || '';
    const color = scoreColor(item.score);
    const fillPct = `${Math.min((item.score / 10) * 100, 100)}%`;
    return (
      <View style={styles.item}>
        <Text style={styles.occasionLabel} numberOfLines={2}>
          {formatOccasion(label)}
        </Text>
        <View style={styles.scoreRow}>
          <View style={styles.scoreTrack}>
            <View style={[styles.scoreFill, { width: fillPct, backgroundColor: color }]} />
          </View>
          <Text style={[styles.scoreValue, { color }]}>{Number(item.score).toFixed(1)}</Text>
        </View>
      </View>
    );
  };

  return (
    <View style={[styles.container, style]}>
      <Text style={styles.sectionTitle}>Occasion Suitability</Text>
      <FlatList
        data={occasions}
        renderItem={renderItem}
        keyExtractor={(item, i) => `${item.occasion || item.name || i}-${i}`}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container:    { marginBottom: 12 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: COLORS.text?.primary || '#333333', marginBottom: 10 },
  listContent:  { paddingRight: 16 },
  item:         { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14, marginRight: 10, width: 130, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  occasionLabel:{ fontSize: 12, fontWeight: '600', color: COLORS.text?.primary || '#333333', marginBottom: 10, lineHeight: 16 },
  scoreRow:     { flexDirection: 'row', alignItems: 'center' },
  scoreTrack:   { flex: 1, height: 6, backgroundColor: COLORS.lightGray || '#F5F5F5', borderRadius: 3, overflow: 'hidden', marginRight: 6 },
  scoreFill:    { height: '100%', borderRadius: 3 },
  scoreValue:   { fontSize: 13, fontWeight: '700', width: 28 },
});

export default OccasionScoreList;
