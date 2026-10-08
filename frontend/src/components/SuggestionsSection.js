import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme } from '../utils/ThemeContext';

// collapsedCount: how many notes show before "N more notes" (default: high + medium)
const SuggestionsSection = ({ suggestions = [], style, collapsedCount }) => {
  const { theme } = useTheme();
  const [showLow, setShowLow] = useState(false);

  const high    = suggestions.filter(s => s.priority === 'high');
  const medium  = suggestions.filter(s => s.priority === 'medium');
  const rest    = suggestions.filter(s => s.priority !== 'high' && s.priority !== 'medium');
  const ordered = [...high, ...medium, ...rest];
  const shownByDefault = collapsedCount ?? high.length + medium.length;
  const visible = showLow ? ordered : ordered.slice(0, shownByDefault);
  const low     = ordered.slice(shownByDefault);

  if (suggestions.length === 0) return null;

  return (
    <View style={[styles.container, { backgroundColor: theme.surface }, style]}>
      {visible.map((item, i) => {
        const isHigh = item.priority === 'high';
        const num = String(i + 1).padStart(2,);
        const isLast = i === visible.length - 1 && !(!showLow && low.length > 0);
        return (
          <View
            key={i}
            style={[
              styles.noteItem,
              !isLast && { borderBottomWidth: 1, borderBottomColor: theme.border },
              isHigh && styles.noteItemHighlight,
            ]}
          >
            <Text style={[styles.noteNum, { color: theme.muted }]}>{num}</Text>
            <View style={styles.noteBody}>
              {item.category && (
                <Text style={[styles.noteCategory, { color: theme.primary }]}>{item.category.toUpperCase()}</Text>
              )}
              <Text style={[styles.noteSuggestion, { color: theme.text.primary }]}>{item.suggestion}</Text>
              {item.reasoning ? (
                <Text style={[styles.noteReasoning, { color: theme.text.secondary }]}>{item.reasoning}</Text>
              ) : null}
            </View>
          </View>
        );
      })}

      {low.length > 0 && !showLow && (
        <TouchableOpacity style={[styles.showMore, { borderTopColor: theme.border }]} onPress={() => setShowLow(true)}>
          <Text style={[styles.showMoreText, { color: theme.primary }]}>{low.length} more suggestion{low.length > 1 ? 's' : ''} →</Text>
        </TouchableOpacity>
      )}
      {showLow && low.length > 0 && (
        <TouchableOpacity style={[styles.showMore, { borderTopColor: theme.border }]} onPress={() => setShowLow(false)}>
          <Text style={[styles.showMoreText, { color: theme.primary }]}>Show less ↑</Text>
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
  noteItemHighlight: {
    paddingLeft: 12,
    marginLeft: -12,
  },
  noteNum: {
    fontSize: 40,
    fontWeight: '800',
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
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  noteSuggestion: {
    fontSize: 15,
    fontWeight: '500',
    lineHeight: 22,
  },
  noteReasoning: {
    fontSize: 13,
    lineHeight: 19,
    fontStyle: 'italic',
  },
  showMore: {
    paddingVertical: 14,
    alignItems: 'flex-start',
    borderTopWidth: 1,
  },
  showMoreText: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
});

export default SuggestionsSection;
