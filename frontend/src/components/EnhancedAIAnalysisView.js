import React from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../utils/ThemeContext';

const EnhancedAIAnalysisView = ({ analysisData, onClose }) => {
  const { theme } = useTheme();

  if (!analysisData || !analysisData.enhanced) {
    return null;
  }

  const {
    wardrobeInsights,
    styleAssessment,
    colorAnalysis,
    fitAnalysis,
    occasionAnalysis,
    overallRating,
    confidenceScore,
    suggestions
  } = analysisData.enhanced;

  const renderRatingBar = (rating, label, color) => (
    <View style={styles.ratingContainer}>
      <Text style={[styles.ratingLabel, { color: theme.text.secondary }]}>{label}</Text>
      <View style={[styles.ratingBarContainer, { backgroundColor: theme.border }]}>
        <View style={[styles.ratingBar, { width: `${rating * 100}%`, backgroundColor: color || theme.primary }]} />
      </View>
      <Text style={[styles.ratingValue, { color: theme.text.primary }]}>{Math.round(rating * 100)}%</Text>
    </View>
  );

  const renderColorChip = (color) => (
    <View key={color.name} style={[styles.colorChip, { backgroundColor: color.hex }]}>
      <Text style={[styles.colorName, {
        color: isLightColor(color.hex) ? theme.text.primary : theme.white
      }]}>
        {color.name}
      </Text>
    </View>
  );

  const isLightColor = (hex) => {
    const r = parseInt(hex.substr(1, 2), 16);
    const g = parseInt(hex.substr(3, 2), 16);
    const b = parseInt(hex.substr(5, 2), 16);
    const brightness = ((r * 299) + (g * 587) + (b * 114)) / 1000;
    return brightness > 155;
  };

  const renderWardrobeItem = (item, index) => (
    <View key={index} style={[styles.wardrobeItem, { backgroundColor: theme.background }]}>
      <View style={styles.itemHeader}>
        <Text style={[styles.itemType, { color: theme.text.primary }]}>{item.type}</Text>
        <View style={[styles.confidenceBadge, {
          backgroundColor: item.confidence > 0.8 ? '#4CAF50' : item.confidence > 0.6 ? '#FF9800' : '#F44336'
        }]}>
          <Text style={styles.confidenceText}>{Math.round(item.confidence * 100)}%</Text>
        </View>
      </View>
      <Text style={[styles.itemDetails, { color: theme.text.secondary }]}>Category: {item.category}</Text>
      <Text style={[styles.itemDetails, { color: theme.text.secondary }]}>Color: {item.color}</Text>
      {item.pattern && item.pattern !== 'solid' && (
        <Text style={[styles.itemDetails, { color: theme.text.secondary }]}>Pattern: {item.pattern}</Text>
      )}
      {item.material && (
        <Text style={[styles.itemDetails, { color: theme.text.secondary }]}>Material: {item.material}</Text>
      )}
      <Text style={[styles.itemDetails, { color: theme.text.secondary }]}>Formality: {item.formality}</Text>
    </View>
  );

  const renderSuggestion = (suggestion, index) => {
    const getPriorityColor = (priority) => {
      switch (priority?.toLowerCase()) {
        case 'high': return '#F44336';
        case 'medium': return '#FF9800';
        case 'low': return '#4CAF50';
        default: return '#2196F3';
      }
    };

    return (
      <View key={index} style={[styles.suggestionItem, { backgroundColor: theme.background }]}>
        <View style={[styles.priorityIndicator, {
          backgroundColor: getPriorityColor(suggestion.priority)
        }]} />
        <View style={styles.suggestionContent}>
          <Text style={[styles.suggestionCategory, { color: theme.text.primary }]}>{suggestion.category}</Text>
          <Text style={[styles.suggestionText, { color: theme.text.secondary }]}>{suggestion.suggestion}</Text>
        </View>
      </View>
    );
  };

  return (
    <ScrollView style={[styles.container, { backgroundColor: theme.background }]}>
      {/* Header */}
      <LinearGradient
        colors={[theme.primary, theme.accent]}
        style={styles.header}
      >
        <View style={styles.headerContent}>
          <Text style={styles.title}>AI Fashion Analysis</Text>
          <TouchableOpacity onPress={onClose} style={styles.closeButton}>
            <MaterialCommunityIcons name="close" size={24} color="white" />
          </TouchableOpacity>
        </View>
        <View style={styles.overallScores}>
          <View style={styles.scoreItem}>
            <Text style={styles.scoreValue}>{Math.round(overallRating * 100)}%</Text>
            <Text style={styles.scoreLabel}>Overall Rating</Text>
          </View>
          <View style={styles.scoreItem}>
            <Text style={styles.scoreValue}>{Math.round(confidenceScore * 100)}%</Text>
            <Text style={styles.scoreLabel}>AI Confidence</Text>
          </View>
        </View>
      </LinearGradient>

      {/* Style Assessment */}
      {styleAssessment && (
        <View style={[styles.section, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.sectionTitle, { color: theme.text.secondary }]}>Style Assessment</Text>
          <Text style={[styles.primaryStyle, { color: theme.primary }]}>{styleAssessment.primary_style}</Text>
          {renderRatingBar(styleAssessment.style_confidence || 0.7, 'Style Confidence', theme.primary)}
          {styleAssessment.style_notes && (
            <Text style={[styles.notes, { color: theme.text.secondary }]}>{styleAssessment.style_notes}</Text>
          )}
        </View>
      )}

      {/* Color Analysis */}
      {colorAnalysis && (
        <View style={[styles.section, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.sectionTitle, { color: theme.text.secondary }]}>Color Analysis</Text>
          <View style={styles.colorSection}>
            {colorAnalysis.primary_color && (
              <View style={styles.primaryColorContainer}>
                <Text style={[styles.colorSectionTitle, { color: theme.text.primary }]}>Primary Color</Text>
                {renderColorChip(colorAnalysis.primary_color)}
              </View>
            )}
            {colorAnalysis.accent_colors && colorAnalysis.accent_colors.length > 0 && (
              <View style={styles.accentColorsContainer}>
                <Text style={[styles.colorSectionTitle, { color: theme.text.primary }]}>Accent Colors</Text>
                <View style={styles.colorChipsContainer}>
                  {colorAnalysis.accent_colors.map(renderColorChip)}
                </View>
              </View>
            )}
          </View>
          {renderRatingBar(colorAnalysis.color_harmony || 0.7, 'Color Harmony', theme.accent)}
          {colorAnalysis.color_notes && (
            <Text style={[styles.notes, { color: theme.text.secondary }]}>{colorAnalysis.color_notes}</Text>
          )}
        </View>
      )}

      {/* Fit Analysis */}
      {fitAnalysis && (
        <View style={[styles.section, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.sectionTitle, { color: theme.text.secondary }]}>Fit & Silhouette</Text>
          <Text style={[styles.silhouette, { color: theme.text.secondary }]}>{fitAnalysis.silhouette}</Text>
          {renderRatingBar(fitAnalysis.fit_rating || 0.7, 'Fit Quality', theme.primary)}
          {fitAnalysis.fit_notes && (
            <Text style={[styles.notes, { color: theme.text.secondary }]}>{fitAnalysis.fit_notes}</Text>
          )}
        </View>
      )}

      {/* Occasion Analysis */}
      {occasionAnalysis && (
        <View style={[styles.section, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.sectionTitle, { color: theme.text.secondary }]}>Occasion Suitability</Text>
          <Text style={[styles.formalityLevel, { color: theme.text.secondary }]}>Formality: {occasionAnalysis.formality_level}</Text>
          <Text style={[styles.season, { color: theme.text.secondary }]}>Season: {occasionAnalysis.season}</Text>

          {occasionAnalysis.suitable_occasions && (
            <View style={styles.occasionsContainer}>
              <Text style={[styles.occasionsTitle, { color: theme.text.primary }]}>Suitable For:</Text>
              <View style={styles.occasionTags}>
                {occasionAnalysis.suitable_occasions.map((occasion, index) => (
                  <View key={index} style={[styles.occasionTag, { backgroundColor: theme.primaryPale, borderColor: theme.primary }]}>
                    <Text style={[styles.occasionText, { color: theme.primary }]}>{occasion}</Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          {renderRatingBar(
            occasionAnalysis.appropriateness_rating || 0.7,
            'Appropriateness',
            theme.text.secondary
          )}
        </View>
      )}

      {/* Wardrobe Insights */}
      {wardrobeInsights && wardrobeInsights.length > 0 && (
        <View style={[styles.section, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.sectionTitle, { color: theme.text.secondary }]}>Wardrobe Breakdown</Text>
          {wardrobeInsights.map(renderWardrobeItem)}
        </View>
      )}

      {/* Suggestions */}
      {suggestions && suggestions.length > 0 && (
        <View style={[styles.section, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.sectionTitle, { color: theme.text.secondary }]}>Style Suggestions</Text>
          {suggestions.map(renderSuggestion)}
        </View>
      )}

      <View style={styles.footer} />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingTop: 50,
    paddingBottom: 20,
    paddingHorizontal: 20,
  },
  headerContent: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  title: {
    fontSize: 24,
    fontWeight: '200',
    letterSpacing: 1,
    color: '#FFFFFF',
  },
  closeButton: {
    padding: 8,
  },
  overallScores: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  scoreItem: {
    alignItems: 'center',
  },
  scoreValue: {
    fontSize: 32,
    fontWeight: '200',
    color: '#FFFFFF',
  },
  scoreLabel: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.8)',
    marginTop: 4,
  },
  section: {
    margin: 16,
    padding: 20,
    borderWidth: StyleSheet.hairlineWidth,
  },
  sectionTitle: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2.5,
    textTransform: 'uppercase',
    marginBottom: 16,
  },
  primaryStyle: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 12,
    textTransform: 'capitalize',
  },
  ratingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 8,
  },
  ratingLabel: {
    fontSize: 14,
    width: 100,
  },
  ratingBarContainer: {
    flex: 1,
    height: 2,
    marginHorizontal: 12,
  },
  ratingBar: {
    height: '100%',
  },
  ratingValue: {
    fontSize: 14,
    fontWeight: '600',
    minWidth: 40,
    textAlign: 'right',
  },
  notes: {
    fontSize: 14,
    fontStyle: 'italic',
    marginTop: 8,
    lineHeight: 20,
  },
  colorSection: {
    marginBottom: 16,
  },
  primaryColorContainer: {
    marginBottom: 16,
  },
  accentColorsContainer: {
    marginBottom: 16,
  },
  colorSectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 8,
  },
  colorChipsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  colorChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    minWidth: 60,
    alignItems: 'center',
  },
  colorName: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  silhouette: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 12,
    textTransform: 'capitalize',
  },
  formalityLevel: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 8,
    textTransform: 'capitalize',
  },
  season: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 16,
    textTransform: 'capitalize',
  },
  occasionsContainer: {
    marginBottom: 16,
  },
  occasionsTitle: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 8,
  },
  occasionTags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  occasionTag: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: StyleSheet.hairlineWidth,
  },
  occasionText: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  wardrobeItem: {
    padding: 16,
    marginBottom: 12,
    borderLeftWidth: 2,
    borderLeftColor: '#4CAF50',
  },
  itemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  itemType: {
    fontSize: 16,
    fontWeight: 'bold',
    textTransform: 'capitalize',
  },
  confidenceBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  confidenceText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: 'bold',
  },
  itemDetails: {
    fontSize: 14,
    marginBottom: 4,
    textTransform: 'capitalize',
  },
  suggestionItem: {
    flexDirection: 'row',
    padding: 16,
    marginBottom: 12,
  },
  priorityIndicator: {
    width: 2,
    marginRight: 12,
  },
  suggestionContent: {
    flex: 1,
  },
  suggestionCategory: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 4,
    textTransform: 'capitalize',
  },
  suggestionText: {
    fontSize: 14,
    lineHeight: 20,
  },
  footer: {
    height: 40,
  },
});

export default EnhancedAIAnalysisView;