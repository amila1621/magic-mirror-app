// src/components/insights/ColorAnalysis.js
import React from 'react';
import { View, Text, StyleSheet, Dimensions } from 'react-native';
import { colors as appColors } from '../../constants/colors';
import { typography } from '../../constants/typography';

const { width } = Dimensions.get('window');
const SWATCH_SIZE = (width - 64) / 4; // 4 colors per row with margins

const ColorAnalysis = ({ colorData }) => {
  if (!colorData) return null;
  
  const { primary, secondary = [], palette, harmony } = colorData;
  
  // Format harmony score as percentage
  const harmonyPercentage = harmony ? Math.round(harmony * 100) : null;
  
  // Get suitable text color (black or white) based on background color
  const getContrastText = (hexColor) => {
    // Convert hex to RGB
    const r = parseInt(hexColor.slice(1, 3), 16);
    const g = parseInt(hexColor.slice(3, 5), 16);
    const b = parseInt(hexColor.slice(5, 7), 16);
    
    // Calculate luminance - simplified version
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    
    // Return white for dark colors, black for light colors
    return luminance > 0.5 ? '#000000' : '#FFFFFF';
  };
  
  // Ensure color string has # prefix for hex colors
  const formatColorString = (color) => {
    if (typeof color !== 'string') return '#CCCCCC';
    return color.startsWith('#') ? color : `#${color}`;
  };
  
  // Format color name for display
  const formatColorName = (colorString) => {
    // For hex values, show a more user-friendly representation
    if (colorString.startsWith('#')) {
      // This is just a placeholder. In a real app, you might have a map of hex to names
      return 'Custom';
    }
    
    // For named colors, capitalize first letter of each word
    return colorString
      .split(' ')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Color Analysis</Text>
      
      {/* Primary Color */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Primary Color</Text>
        <View style={styles.colorRow}>
          <View 
            style={[
              styles.colorSwatch, 
              { backgroundColor: formatColorString(primary) }
            ]}
          >
            <Text 
              style={[
                styles.colorText, 
                { color: getContrastText(formatColorString(primary)) }
              ]}
            >
              {formatColorName(primary)}
            </Text>
          </View>
        </View>
      </View>
      
      {/* Secondary Colors */}
      {secondary.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Accent Colors</Text>
          <View style={styles.colorRow}>
            {secondary.map((color, index) => (
              <View 
                key={`${color}-${index}`}
                style={[
                  styles.colorSwatch, 
                  { backgroundColor: formatColorString(color) }
                ]}
              >
                <Text 
                  style={[
                    styles.colorText, 
                    { color: getContrastText(formatColorString(color)) }
                  ]}
                >
                  {formatColorName(color)}
                </Text>
              </View>
            ))}
          </View>
        </View>
      )}
      
      {/* Color Palette */}
      {palette && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Color Palette</Text>
          <View style={styles.paletteContainer}>
            <Text style={styles.paletteText}>
              {palette.charAt(0).toUpperCase() + palette.slice(1)}
            </Text>
          </View>
        </View>
      )}
      
      {/* Color Harmony */}
      {harmonyPercentage && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Color Harmony</Text>
          <View style={styles.harmonyContainer}>
            <View style={styles.harmonyBarContainer}>
              <View 
                style={[
                  styles.harmonyBar, 
                  { width: `${harmonyPercentage}%` }
                ]}
              />
            </View>
            <Text style={styles.harmonyText}>{harmonyPercentage}%</Text>
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: 16,
    backgroundColor: appColors.white,
    borderRadius: 12,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  title: {
    ...typography.h2,
    color: appColors.text,
    marginBottom: 16,
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    ...typography.h3,
    color: appColors.text,
    marginBottom: 12,
  },
  colorRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -8,
  },
  colorSwatch: {
    width: SWATCH_SIZE,
    height: SWATCH_SIZE,
    margin: 8,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 1,
    elevation: 2,
  },
  colorText: {
    ...typography.caption,
    fontWeight: '500',
    textAlign: 'center',
    padding: 4,
  },
  paletteContainer: {
    padding: 12,
    backgroundColor: appColors.lightGray,
    borderRadius: 8,
  },
  paletteText: {
    ...typography.body,
    color: appColors.text,
  },
  harmonyContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  harmonyBarContainer: {
    flex: 1,
    height: 12,
    backgroundColor: appColors.lightGray,
    borderRadius: 6,
    overflow: 'hidden',
    marginRight: 12,
  },
  harmonyBar: {
    height: '100%',
    backgroundColor: appColors.primary,
    borderRadius: 6,
  },
  harmonyText: {
    ...typography.body,
    color: appColors.text,
    fontWeight: '500',
    width: 50,
    textAlign: 'right',
  },
});

export default ColorAnalysis;