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

const PRIORITY_BORDER = {
  high:   COLORS.primary || '#FF8370',
  medium: '#E0E0E0',
  low:    '#E0E0E0',
};

const PRIORITY_BG = {
  high:   '#FFF5F3',
  medium: '#FFFFFF',
  low:    '#FAFAFA',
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
      <Text style={styles.sectionTitle}>Styling Suggestions</Text>

      {visible.map((item, i) => {
        const IconComponent = CATEGORY_ICONS[item.category?.toLowerCase()] || SparkleIcon;
        return (
          <View
            key={i}
            style={[
              styles.card,
              { borderColor: PRIORITY_BORDER[item.priority] || '#E0E0E0', backgroundColor: PRIORITY_BG[item.priority] || '#FFFFFF' },
            ]}
          >
            <View style={styles.cardHeader}>
              <IconComponent size={18} color={PRIORITY_BORDER[item.priority] || COLORS.text?.secondary || '#757575'} style={styles.icon} />
              <Text style={styles.cardTitle} numberOfLines={2}>{item.suggestion}</Text>
            </View>
            {item.reasoning ? (
              <Text style={styles.reasoning}>{item.reasoning}</Text>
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
  );
};

const styles = StyleSheet.create({
  container:    { marginBottom: 12 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: COLORS.text?.primary || '#333333', marginBottom: 10 },
  card:         { borderWidth: 1, borderRadius: 12, padding: 14, marginBottom: 8 },
  cardHeader:   { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 6 },
  icon:         { marginRight: 10, marginTop: 1 },
  cardTitle:    { flex: 1, fontSize: 14, fontWeight: '600', color: COLORS.text?.primary || '#333333', lineHeight: 20 },
  reasoning:    { fontSize: 13, color: COLORS.text?.secondary || '#757575', lineHeight: 18, marginLeft: 28 },
  showMore:     { alignItems: 'center', paddingVertical: 10 },
  showMoreText: { fontSize: 13, color: COLORS.deepTeal || '#006D77', fontWeight: '600' },
});

export default SuggestionsSection;
