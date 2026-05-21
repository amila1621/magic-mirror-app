import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { COLORS } from '../constants/colors';

/**
 * OverallImpressionCard — Shows Claude's overall impression narrative
 * @param {string} text - The main narrative text from Claude
 * @param {string[]} tone - Array of tone descriptors e.g. ["confident", "approachable"]
 * @param {number} vibeScore - Numeric vibe score e.g. 9.1
 * @param {object} style - Optional container style override
 */
const OverallImpressionCard = ({ text, tone = [], vibeScore, style }) => {
  const safeText = typeof text === 'string'
    ? text.replace(/<[^>]*>/g, '').trim()
    : '';

  return (
    <View style={[styles.card, style]}>
      <View style={styles.header}>
        <Text style={styles.sectionTitle}>Overall Impression</Text>
        {vibeScore != null && (
          <View style={styles.vibeBadge}>
            <Text style={styles.vibeText}>{Number(vibeScore).toFixed(1)} Vibe</Text>
          </View>
        )}
      </View>

      {safeText.length > 0 && (
        <Text style={styles.impressionText}>"{safeText}"</Text>
      )}

      {tone.length > 0 && (
        <View style={styles.toneRow}>
          {tone.map((t, i) => (
            <View key={i} style={styles.toneChip}>
              <Text style={styles.toneChipText}>{t}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card:           { backgroundColor: '#FFFFFF', padding: 18, marginBottom: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: '#F0F0F0' },
  header:         { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sectionTitle:   { fontSize: 9, fontWeight: '800', letterSpacing: 2.5, textTransform: 'uppercase', color: COLORS.text?.secondary || '#757575' },
  vibeBadge:      { backgroundColor: COLORS.primary || '#FF8370', paddingHorizontal: 10, paddingVertical: 4 },
  vibeText:       { fontSize: 12, color: '#FFFFFF', fontWeight: '600' },
  impressionText: { fontSize: 14, color: COLORS.text?.primary || '#333333', lineHeight: 22, fontStyle: 'italic', marginBottom: 14 },
  toneRow:        { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  toneChip:       { backgroundColor: '#F0F0F0', paddingHorizontal: 12, paddingVertical: 5 },
  toneChipText:   { fontSize: 12, color: COLORS.text?.secondary || '#757575', textTransform: 'capitalize' },
});

export default OverallImpressionCard;
