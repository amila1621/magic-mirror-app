import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { COLORS } from '../constants/colors';

const SuggestionsSection = ({ suggestions = [], style }) => {
  const [showLow, setShowLow] = useState(false);

  const high    = suggestions.filter(s => s.priority === 'high');
  const medium  = suggestions.filter(s => s.priority === 'medium');
  const low     = suggestions.filter(s => s.priority === 'low');
  const visible = [...high, ...medium, ...(showLow ? low : [])];

  if (suggestions.length === 0) return null;

  return (
    <View style={[styles.container, style]}>
      {visible.map((item, i) => {
        const isHigh = item.priority === 'high';
        const num = String(i + 1).padStart(2,);
        const isLast = i === visible.length - 1 && !(!showLow && low.length > 0);
        return (
          <View
            key={i}
            style={[
              styles.noteItem,
              !isLast && styles.noteItemDivider,
              isHigh && styles.noteItemHighlight,
            ]}
          >
            <Text style={styles.noteNum}>{num}</Text>
            <View style={styles.noteBody}>
              {item.category && (
                <Text style={styles.noteCategory}>{item.category.toUpperCase()}</Text>
              )}
              <Text style={styles.noteSuggestion}>{item.suggestion}</Text>
              {item.reasoning ? (
                <Text style={styles.noteReasoning}>{item.reasoning}</Text>
              ) : null}
            </View>
          </View>
        );
      })}

      {low.length > 0 && !showLow && (
        <TouchableOpacity style={styles.showMore} onPress={() => setShowLow(true)}>
          <Text style={styles.showMoreText}>{low.length} more note{low.length > 1 ? 's' : ''} →</Text>
        </TouchableOpacity>
      )}
      {showLow && low.length > 0 && (
        <TouchableOpacity style={styles.showMore} onPress={() => setShowLow(false)}>
          <Text style={styles.showMoreText}>Show less ↑</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginHorizontal: 16,
    marginBottom: 12,
  },
  noteItem: {
    flexDirection: 'row',
    gap: 16,
    paddingVertical: 18,
  },
  noteItemDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border || '#F0E8F0',
  },
  noteItemHighlight: {
    paddingLeft: 12,
    marginLeft: -12,
  },
  noteNum: {
    fontSize: 40,
    fontWeight: '800',
    color: COLORS.muted,
    letterSpacing: 0.5,
    lineHeight: 30,
    alignSelf: 'flex-start',
    width: 25,
  },
  noteBody: {
    flex: 1,
    gap: 6,
  },
  noteCategory: {
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 1.5,
    color: COLORS.primary,
  },
  noteSuggestion: {
    fontSize: 15,
    fontWeight: '500',
    color: COLORS.text?.primary || '#1C1428',
    lineHeight: 22,
  },
  noteReasoning: {
    fontSize: 13,
    color: COLORS.text?.secondary || '#6B5B7B',
    lineHeight: 19,
    fontStyle: 'italic',
  },
  showMore: {
    paddingVertical: 14,
    alignItems: 'flex-start',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border || '#F0E8F0',
  },
  showMoreText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.primary,
    letterSpacing: 0.2,
  },
});

export default SuggestionsSection;
