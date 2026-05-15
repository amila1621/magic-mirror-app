import React from 'react';
import { View, Text, FlatList, StyleSheet } from 'react-native';
import { COLORS } from '../constants/colors';
import { CalendarIcon } from '../utils/MaterialIcons';

const scoreColor = (score) => {
  if (score >= 8.5) return COLORS.primary || '#B87EA8';
  if (score >= 6.0) return COLORS.gold || '#C9A870';
  return COLORS.muted || '#9A8AA8';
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
      <View style={styles.card}>
        <View style={styles.sectionHeaderRow}>
          <CalendarIcon size={15} color={COLORS.primary} />
          <Text style={styles.sectionTitle}>Occasion Suggestions</Text>
        </View>
        <FlatList
          data={occasions}
          renderItem={renderItem}
          keyExtractor={(item, i) => `${item.occasion || item.name || i}-${i}`}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container:       { marginBottom: 16, marginHorizontal: 16 },
  card:            { backgroundColor: COLORS.surface || '#FFFFFF', borderRadius: 16, paddingTop: 18, paddingBottom: 6, shadowColor: '#1C1428', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  sectionHeaderRow:{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14, paddingHorizontal: 16 },
  sectionTitle:    { fontSize: 16, fontWeight: '700', color: COLORS.text?.primary || '#333333', letterSpacing: 0.1 },
  listContent:     { paddingHorizontal: 16, paddingBottom: 14 },
  item:            { backgroundColor: COLORS.background || '#FAF7F3', borderRadius: 12, padding: 12, marginRight: 10, width: 128 },
  occasionLabel:   { fontSize: 13, fontWeight: '700', color: COLORS.text?.primary || '#333333', marginBottom: 10, lineHeight: 17 },
  scoreRow:        { flexDirection: 'row', alignItems: 'center' },
  scoreTrack:      { flex: 1, height: 6, backgroundColor: COLORS.lightGray || '#F5F5F5', borderRadius: 3, overflow: 'hidden', marginRight: 6 },
  scoreFill:       { height: '100%', borderRadius: 3 },
  scoreValue:      { fontSize: 13, fontWeight: '700', width: 28 },
});

export default OccasionScoreList;
