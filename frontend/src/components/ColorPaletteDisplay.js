import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { COLORS } from '../constants/colors';


const COLOR_MAP = {
  white: '#FFFFFF', black: '#000000', navy: '#001F5B', blue: '#2196F3',
  red: '#F44336', green: '#4CAF50', brown: '#795548', gray: '#9E9E9E',
  grey: '#9E9E9E', beige: '#F5F5DC', cream: '#FFFDD0', khaki: '#C3B091',
  pink: '#E91E63', purple: '#9C27B0', orange: '#FF9800', yellow: '#FFEB3B',
  olive: '#808000', burgundy: '#800020', camel: '#C19A6B', ivory: '#FFFFF0',
  tan: '#D2B48C', rust: '#B7410E', sage: '#BCB88A', teal: '#008080',
};

const LIGHT_COLORS = new Set(['white', 'cream', 'ivory', 'beige', 'yellow']);

const ColorPaletteDisplay = ({ colors = [], scheme, psychology = {}, explanation, style }) => {
  const [expanded, setExpanded] = useState(false);
  const hasPsychology = Object.keys(psychology).length > 0;

  const resolvedColors = colors.map(item => {
    const name = typeof item === 'string' ? item : (item?.name || '');
    const key = name.toLowerCase();
    const hex = (typeof item === 'object' && item?.hex) ? item.hex : (COLOR_MAP[key] || '#CCCCCC');
    const isLight = LIGHT_COLORS.has(key);
    return { name, key, hex, isLight };
  });

  return (
    <View style={[styles.card, style]}>

      {/* ── Header ── */}
     

      {/* ── Pure swatch strip — no text on tiles ── */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.swatchStrip}
      >
        {resolvedColors.map(({ hex, isLight }, i) => (
          <View
            key={i}
            style={[styles.swatchTile, { backgroundColor: hex }, isLight && styles.swatchTileBorder]}
          />
        ))}
      </ScrollView>

      {/* ── Color name list — completely separate from strip ── */}
      {/* <View style={styles.colorList}>
        {resolvedColors.map(({ name, hex, isLight }, i) => (
          <View key={i} style={styles.colorRow}>
            <View style={[styles.colorDot, { backgroundColor: hex }, isLight && styles.colorDotBorder]} />
            <Text style={styles.colorName}>{name}</Text>
          </View>
        ))}
      </View> */}

      {/* ── Explanation with psychology toggle on the divider row ── */}
      {explanation && (
        <View style={styles.explanationBlock}>
          <View style={styles.explanationDividerRow}>
            <View style={styles.explanationRule} />
          </View>

          <Text style={styles.explanationText}>{explanation}</Text>

          {hasPsychology && (
            <TouchableOpacity
              style={styles.expandBtn}
              onPress={() => setExpanded(!expanded)}
              activeOpacity={0.7}
            >
              <Text style={styles.expandText}>
                {expanded ? 'Hide' : 'Show'} psychology
              </Text>
              <MaterialCommunityIcons
                name={expanded ? 'chevron-up' : 'chevron-down'}
                size={14}
                color={COLORS.primary}
              />
            </TouchableOpacity>
          )}

          {expanded && (
            <View style={styles.psychologyList}>
              {Object.entries(psychology).map(([color, meaning], i) => (
                <View key={i} style={styles.psychologyItem}>
                  <Text style={styles.psychologyColor}>{color}</Text>
                  <Text style={styles.psychologyMeaning}>{meaning}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      )}

    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    paddingHorizontal: 16,
    paddingVertical: 4,
    marginBottom: 12,
  },

  // ── Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cardLabel: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: COLORS.muted,
  },
  schemeChip: {
    backgroundColor: COLORS.primary + '18',
    borderRadius: 6,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  schemeText: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: COLORS.primary,
  },

  // ── Swatch strip (visual only — no text)
  swatchStrip: {
    flexDirection: 'row',
    gap: 8,
    paddingBottom: 2,
  },
  swatchTile: {
    width: 56,
    height: 72,
    borderRadius: 10,
  },
  swatchTileBorder: {
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },

  // ── Color name list (text layer — fully separate)
  colorList: {
    marginTop: 16,
    gap: 10,
  },
  colorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  colorDot: {
    flex: 1,
    height: 20,
    borderRadius: 6,
  },
  colorDotBorder: {
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  colorName: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text?.primary || '#1C1428',
    textTransform: 'capitalize',
  },
  colorHex: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.muted,
    letterSpacing: 0.4,
  },

  // ── Explanation pull-quote
  explanationBlock: {
    marginTop: 18,
  },
  explanationDividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  explanationRule: {
    flex: 1,
    height: 1,
    backgroundColor: COLORS.border || '#F0E8F0',
  },
  explanationText: {
    fontSize: 16,
    color: COLORS.text?.secondary || '#6B5B7B',
    lineHeight: 24,
  },

  // ── Psychology
  expandBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 10,
  },
  expandText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
  },
  psychologyList: {
    marginTop: 14,
    gap: 12,
  },
  psychologyItem: {
    gap: 3,
  },
  psychologyColor: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text?.primary || '#1C1428',
    textTransform: 'capitalize',
  },
  psychologyMeaning: {
    fontSize: 14,
    color: COLORS.text?.secondary || '#6B5B7B',
    lineHeight: 20,
  },
});

export default ColorPaletteDisplay;
