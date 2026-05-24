import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../utils/ThemeContext';

/**
 * OverallImpressionCard — Shows Claude's overall impression narrative
 * @param {string} text - The main narrative text from Claude
 * @param {string[]} tone - Array of tone descriptors e.g. ["confident", "approachable"]
 * @param {number} vibeScore - Numeric vibe score e.g. 9.1
 * @param {object} style - Optional container style override
 */
const OverallImpressionCard = ({ text, tone = [], vibeScore, style }) => {
  const { theme } = useTheme();
  const safeText = typeof text === 'string'
    ? text.replace(/<[^>]*>/g, '').trim()
    : '';

  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }, style]}>
      <View style={styles.header}>
        <Text style={[styles.sectionTitle, { color: theme.text.secondary }]}>Overall Impression</Text>
        {vibeScore != null && (
          <View style={[styles.vibeBadge, { backgroundColor: theme.primary }]}>
            <Text style={[styles.vibeText, { color: theme.text.inverse }]}>{Number(vibeScore).toFixed(1)} Vibe</Text>
          </View>
        )}
      </View>

      {safeText.length > 0 && (
        <Text style={[styles.impressionText, { color: theme.text.primary }]}>"{safeText}"</Text>
      )}

      {tone.length > 0 && (
        <View style={styles.toneRow}>
          {tone.map((t, i) => (
            <View key={i} style={[styles.toneChip, { backgroundColor: theme.primaryPale }]}>
              <Text style={[styles.toneChipText, { color: theme.text.secondary }]}>{t}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card:           { padding: 18, marginBottom: 12, borderWidth: 1, borderRadius: 12, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 6, elevation: 2 },
  header:         { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sectionTitle:   { fontSize: 12, fontWeight: '600', letterSpacing: 0.3, textTransform: 'uppercase' },
  vibeBadge:      { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 },
  vibeText:       { fontSize: 12, fontWeight: '600' },
  impressionText: { fontSize: 14, lineHeight: 22, fontStyle: 'italic', marginBottom: 14 },
  toneRow:        { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  toneChip:       { paddingHorizontal: 12, paddingVertical: 5 },
  toneChipText:   { fontSize: 12, textTransform: 'capitalize' },
});

export default OverallImpressionCard;
