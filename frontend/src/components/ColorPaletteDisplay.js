import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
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

/**
 * ColorPaletteDisplay — Shows detected color palette with swatches and psychology
 * @param {string[]} colors - Array of color name strings
 * @param {string} scheme - Color scheme name e.g. "complementary"
 * @param {object} psychology - Map of color → meaning string
 * @param {string} explanation - Color theory explanation text
 * @param {object} style - Optional container style override
 */
const ColorPaletteDisplay = ({ colors = [], scheme, psychology = {}, explanation, style }) => {
  const [expanded, setExpanded] = useState(false);
  const hasPsychology = Object.keys(psychology).length > 0;

  return (
    <View style={[styles.card, style]}>
      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionTitle}>Color Palette</Text>
      </View>

      <View style={styles.swatchRow}>
        {colors.map((item, i) => {
          // Accept both plain strings ("navy") and objects ({name, hex, role})
          const colorName = typeof item === 'string' ? item : (item?.name || '');
          const key = colorName?.toLowerCase?.() || '';
          const hex = (typeof item === 'object' && item?.hex) ? item.hex : (COLOR_MAP[key] || '#CCCCCC');
          const isLight = LIGHT_COLORS.has(key);
          return (
            <View key={i} style={styles.swatchItem}>
              <View style={[
                styles.swatch,
                { backgroundColor: hex },
                isLight && styles.swatchBorder,
              ]} />
              <Text style={styles.swatchLabel}>{colorName}</Text>
              <Text style={styles.swatchHex}>{hex !== '#CCCCCC' ? hex.toUpperCase() : ''}</Text>
            </View>
          );
        })}
      </View>

      {scheme ? (
        <View style={styles.schemeChip}>
          <Text style={styles.schemeText}>{scheme}</Text>
        </View>
      ) : null}

      {explanation ? (
        <Text style={styles.explanation}>{explanation}</Text>
      ) : null}

      {hasPsychology && (
        <TouchableOpacity style={styles.expandBtn} onPress={() => setExpanded(!expanded)}>
          <Text style={styles.expandText}>{expanded ? 'Hide' : 'Show'} color psychology</Text>
        </TouchableOpacity>
      )}

      {expanded && hasPsychology && (
        <View style={styles.psychologyContainer}>
          {Object.entries(psychology).map(([color, meaning], i) => (
            <View key={i} style={styles.psychologyRow}>
              <Text style={styles.psychologyColor}>{color}:</Text>
              <Text style={styles.psychologyMeaning}>{meaning}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card:                { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 18, marginBottom: 12, marginHorizontal: 16, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  sectionHeaderRow:    { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 },
  sectionTitle:        { fontSize: 16, fontWeight: '700', color: COLORS.text?.primary || '#333333', letterSpacing: 0.1 },
  swatchRow:           { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginBottom: 12 },
  swatchItem:          { alignItems: 'center' },
  swatch:              { width: 54, height: 54, borderRadius: 27, marginBottom: 4 },
  swatchBorder:        { borderWidth: 1, borderColor: '#E0E0E0' },
  swatchLabel:         { fontSize: 11, color: COLORS.text?.secondary || '#757575', textTransform: 'capitalize' },
  swatchHex:           { fontSize: 10, color: COLORS.muted, letterSpacing: 0.3 },
  schemeChip:          { alignSelf: 'flex-start', paddingHorizontal: 0, paddingVertical: 4, marginBottom: 10, lineHeight:30, },
  schemeText:          { fontSize: 13, color: COLORS.primary, textTransform: 'capitalize', fontWeight: '500' },
  explanation:         { fontSize: 13, color: COLORS.text?.secondary || '#757575', lineHeight: 19, marginBottom: 10 },
  expandBtn:           { paddingVertical: 6 },
  expandText:          { fontSize: 13, color: COLORS.primary, fontWeight: '500' },
  psychologyContainer: { marginTop: 8, gap: 6 },
  psychologyRow:       { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 4 },
  psychologyColor:     { fontSize: 13, fontWeight: '600', color: COLORS.text?.primary || '#333333', marginRight: 6, textTransform: 'capitalize' },
  psychologyMeaning:   { fontSize: 13, color: COLORS.text?.secondary || '#757575', flex: 1 },
});

export default ColorPaletteDisplay;
