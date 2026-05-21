import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { COLORS } from '../constants/colors';
import {
  WardrobeIcon,
  StyleIcon,
  ShoppingIcon,
  FullBodyIcon,
} from '../utils/MaterialIcons';

const CATEGORY_ICONS = {
  top:         WardrobeIcon,
  tops:        WardrobeIcon,
  bottom:      WardrobeIcon,
  bottoms:     WardrobeIcon,
  dress:       WardrobeIcon,
  outerwear:   WardrobeIcon,
  footwear:    FullBodyIcon,
  accessory:   StyleIcon,
  accessories: StyleIcon,
  hat:         StyleIcon,
  bag:         ShoppingIcon,
};

/**
 * DetectedItemBadge — Shows a detected garment with category icon and color swatch
 * @param {string} category - Item category (top, bottom, footwear, etc.)
 * @param {string} type - Specific item type (e.g. "button_down_shirt")
 * @param {string} color - Detected color name
 * @param {string} color_hex - Hex color code for the swatch (e.g. "#1B4B8A")
 * @param {number} confidence - Confidence score 0-1
 * @param {object} style - Optional container style override
 */
const DetectedItemBadge = ({ category, type, color, color_hex, confidence, style }) => {
  const IconComponent = CATEGORY_ICONS[category?.toLowerCase()] || WardrobeIcon;
  const label = type
    ? type.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
    : category;

  const isValidHex = color_hex && /^#[0-9A-Fa-f]{6}$/.test(color_hex);

  return (
    <View style={[styles.container, style]}>
      <IconComponent size={20} color={COLORS.primary || '#FF8370'} style={styles.icon} />
      <Text style={styles.label} numberOfLines={1}>{label}</Text>
      {(color || isValidHex) && (
        <View style={styles.colorRow}>
          {isValidHex && (
            <View style={[styles.swatch, { backgroundColor: color_hex }]} />
          )}
          {color && (
            <Text style={styles.colorText} numberOfLines={1}>{color}</Text>
          )}
        </View>
      )}
      {confidence != null && (
        <Text style={styles.confidence}>{Math.round(confidence * 100)}%</Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container:  { flexDirection: 'row', alignItems: 'center', paddingVertical: 7, paddingHorizontal: 2 },
  icon:       { marginRight: 10 },
  label:      { flex: 1, fontSize: 14, color: COLORS.text?.primary || '#333333' },
  colorRow:   { flexDirection: 'row', alignItems: 'center', marginLeft: 8 },
  swatch:     { width: 12, height: 12, marginRight: 5, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(0,0,0,0.12)' },
  colorText:  { fontSize: 12, color: COLORS.text?.secondary || '#757575', maxWidth: 80 },
  confidence: { fontSize: 12, color: COLORS.text?.secondary || '#757575', marginLeft: 8 },
});

export default DetectedItemBadge;
