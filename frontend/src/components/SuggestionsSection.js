import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { COLORS } from '../constants/colors';
import {
  WardrobeIcon,
  StyleIcon,
  FilterIcon,
  CalendarIcon,
  ColorLensIcon,
  FullBodyIcon,
  SparkleIcon,
} from '../utils/MaterialIcons';

const CATEGORY_ICONS = {
  layering:        WardrobeIcon,
  accessories:     StyleIcon,
  variation:       FilterIcon,
  seasonal:        CalendarIcon,
  color:           ColorLensIcon,
  fit:             FullBodyIcon,
  experimentation: SparkleIcon,
};


/**
 * SuggestionsSection — Prioritized styling suggestions from Claude
 * @param {Array} suggestions - Array of {priority, category, suggestion, reasoning}
 * @param {object} style - Optional container style override
 */
const SuggestionsSection = ({ suggestions = [], style }) => {
  const [showLow, setShowLow] = useState(false);

  const high   = suggestions.filter(s => s.priority === 'high');
  const medium = suggestions.filter(s => s.priority === 'medium');
  const low    = suggestions.filter(s => s.priority === 'low');
  const visible = [...high, ...medium, ...(showLow ? low : [])];

  if (suggestions.length === 0) return null;

  return (
    <View style={[styles.container, style]}>
      <View style={styles.card}>
        <View style={styles.sectionHeaderRow}>
          <SparkleIcon size={15} color={COLORS.primary} />
          <Text style={styles.sectionTitle}>Styling Suggestions</Text>
        </View>

        {visible.map((item, i) => {
          const isHigh = item.priority === 'high';
          const categoryLabel = item.category
            ? item.category.charAt(0).toUpperCase() + item.category.slice(1)
            : 'Style';
          return (
            <View key={i} style={[styles.item, isHigh && styles.itemHigh]}>
              <View style={styles.itemMeta}>
                <Text style={styles.categoryLabel}>{categoryLabel}</Text>
                {isHigh && (
                  <View style={styles.priorityBadge}>
                    <Text style={styles.priorityBadgeText}>Priority</Text>
                  </View>
                )}
              </View>
              <Text style={styles.itemTitle}>{item.suggestion}</Text>
              {item.reasoning ? (
                <View style={styles.reasoningBox}>
                  <Text style={styles.reasoning}>{item.reasoning}</Text>
                </View>
              ) : null}
            </View>
          );
        })}

        {low.length > 0 && !showLow && (
          <TouchableOpacity style={styles.showMore} onPress={() => setShowLow(true)}>
            <Text style={styles.showMoreText}>Show {low.length} more tip{low.length > 1 ? 's' : ''}</Text>
          </TouchableOpacity>
        )}
        {showLow && low.length > 0 && (
          <TouchableOpacity style={styles.showMore} onPress={() => setShowLow(false)}>
            <Text style={styles.showMoreText}>Show less</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container:         { marginBottom: 12, marginHorizontal: 16 },
  card:              { backgroundColor: COLORS.surface || '#FFFFFF', borderRadius: 16, paddingTop: 18, paddingHorizontal: 16, paddingBottom: 6, shadowColor: '#1C1428', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  sectionHeaderRow:  { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 },
  sectionTitle:      { fontSize: 16, fontWeight: '700', color: COLORS.text?.primary || '#333333' },
  item:              { borderRadius: 12, padding: 12, marginBottom: 10, backgroundColor: COLORS.background || '#FAF7F3' },
  itemHigh:          { backgroundColor: COLORS.primaryPale || '#F5EDF3' },
  itemMeta:          { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 8 },
  categoryLabel:     { fontSize: 11, color: COLORS.muted || '#9A8AA8', fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5, flex: 1 },
  priorityBadge:     { backgroundColor: COLORS.accent || '#7B2D42', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  priorityBadgeText: { fontSize: 10, color: '#FFFFFF', fontWeight: '700', letterSpacing: 0.3 },
  itemTitle:         { fontSize: 15, fontWeight: '700', color: COLORS.text?.primary || '#333333', lineHeight: 21, marginBottom: 8 },
  reasoningBox:      { backgroundColor: COLORS.surface || '#FFFFFF', borderRadius: 8, padding: 10 },
  reasoning:         { fontSize: 13, color: COLORS.text?.secondary || '#757575', lineHeight: 19 },
  showMore:          { alignItems: 'center', paddingVertical: 10 },
  showMoreText:      { fontSize: 13, color: COLORS.primary || '#B87EA8', fontWeight: '600' },
});

export default SuggestionsSection;
