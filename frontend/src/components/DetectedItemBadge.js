import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { COLORS } from '../constants/colors';

const CATEGORY_ICONS = {
  top:       '👔',
  bottom:    '👖',
  footwear:  '👞',
  outerwear: '🧥',
  accessory: '⌚',
  dress:     '👗',
  bag:       '👜',
  hat:       '🎩',
};

/**
 * DetectedItemBadge — Shows a detected garment item with category icon
 * @param {string} category - Item category (top, bottom, footwear, etc.)
 * @param {string} type - Specific item type (e.g. "button_down_shirt")
 * @param {string} color - Detected color name
 * @param {number} confidence - Confidence score 0-1
 * @param {object} style - Optional container style override
 */
const DetectedItemBadge = ({ category, type, color, confidence, style }) => {
  const icon = CATEGORY_ICONS[category?.toLowerCase()] || '👕';
  const label = type
    ? type.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
    : category;
  const colorLabel = color ? ` · ${color}` : '';

  return (
    <View style={[styles.container, style]}>
      <Text style={styles.icon}>{icon}</Text>
      <Text style={styles.label} numberOfLines={1}>
        {label}{colorLabel}
      </Text>
      {confidence != null && (
        <Text style={styles.confidence}>{Math.round(confidence * 100)}%</Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container:  { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, paddingHorizontal: 2 },
  icon:       { fontSize: 20, marginRight: 10 },
  label:      { flex: 1, fontSize: 14, color: COLORS.text?.primary || '#333333' },
  confidence: { fontSize: 12, color: COLORS.text?.secondary || '#757575', marginLeft: 8 },
});

export default DetectedItemBadge;
