import React from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';

const EnhancedAIAnalysisView = ({ analysisData, onClose }) => {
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

  const renderRatingBar = (rating, label, color = '#4CAF50') => (
    <View style={styles.ratingContainer}>
      <Text style={styles.ratingLabel}>{label}</Text>
      <View style={styles.ratingBarContainer}>
        <View style={[styles.ratingBar, { width: `${rating * 100}%`, backgroundColor: color }]} />
      </View>
      <Text style={styles.ratingValue}>{Math.round(rating * 100)}%</Text>
    </View>
  );

  const renderColorChip = (color) => (
    <View key={color.name} style={[styles.colorChip, { backgroundColor: color.hex }]}>
      <Text style={[styles.colorName, { 
        color: isLightColor(color.hex) ? '#333' : '#fff' 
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
    <View key={index} style={styles.wardrobeItem}>
      <View style={styles.itemHeader}>
        <Text style={styles.itemType}>{item.type}</Text>
        <View style={[styles.confidenceBadge, { 
          backgroundColor: item.confidence > 0.8 ? '#4CAF50' : item.confidence > 0.6 ? '#FF9800' : '#F44336' 
        }]}>
          <Text style={styles.confidenceText}>{Math.round(item.confidence * 100)}%</Text>
        </View>
      </View>
      <Text style={styles.itemDetails}>Category: {item.category}</Text>
      <Text style={styles.itemDetails}>Color: {item.color}</Text>
      {item.pattern && item.pattern !== 'solid' && (
        <Text style={styles.itemDetails}>Pattern: {item.pattern}</Text>
      )}
      {item.material && (
        <Text style={styles.itemDetails}>Material: {item.material}</Text>
      )}
      <Text style={styles.itemDetails}>Formality: {item.formality}</Text>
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
      <View key={index} style={styles.suggestionItem}>
        <View style={[styles.priorityIndicator, { 
          backgroundColor: getPriorityColor(suggestion.priority) 
        }]} />
        <View style={styles.suggestionContent}>
          <Text style={styles.suggestionCategory}>{suggestion.category}</Text>
          <Text style={styles.suggestionText}>{suggestion.suggestion}</Text>
        </View>
      </View>
    );
  };

  return (
    <ScrollView style={styles.container}>
      {/* Header */}
      <LinearGradient
        colors={['#667eea', '#764ba2']}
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
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Style Assessment</Text>
          <Text style={styles.primaryStyle}>{styleAssessment.primary_style}</Text>
          {renderRatingBar(styleAssessment.style_confidence || 0.7, 'Style Confidence', '#9C27B0')}
          {styleAssessment.style_notes && (
            <Text style={styles.notes}>{styleAssessment.style_notes}</Text>
          )}
        </View>
      )}

      {/* Color Analysis */}
      {colorAnalysis && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Color Analysis</Text>
          <View style={styles.colorSection}>
            {colorAnalysis.primary_color && (
              <View style={styles.primaryColorContainer}>
                <Text style={styles.colorSectionTitle}>Primary Color</Text>
                {renderColorChip(colorAnalysis.primary_color)}
              </View>
            )}
            {colorAnalysis.accent_colors && colorAnalysis.accent_colors.length > 0 && (
              <View style={styles.accentColorsContainer}>
                <Text style={styles.colorSectionTitle}>Accent Colors</Text>
                <View style={styles.colorChipsContainer}>
                  {colorAnalysis.accent_colors.map(renderColorChip)}
                </View>
              </View>
            )}
          </View>
          {renderRatingBar(colorAnalysis.color_harmony || 0.7, 'Color Harmony', '#FF5722')}
          {colorAnalysis.color_notes && (
            <Text style={styles.notes}>{colorAnalysis.color_notes}</Text>
          )}
        </View>
      )}

      {/* Fit Analysis */}
      {fitAnalysis && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Fit & Silhouette</Text>
          <Text style={styles.silhouette}>{fitAnalysis.silhouette}</Text>
          {renderRatingBar(fitAnalysis.fit_rating || 0.7, 'Fit Quality', '#00BCD4')}
          {fitAnalysis.fit_notes && (
            <Text style={styles.notes}>{fitAnalysis.fit_notes}</Text>
          )}
        </View>
      )}

      {/* Occasion Analysis */}
      {occasionAnalysis && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Occasion Suitability</Text>
          <Text style={styles.formalityLevel}>Formality: {occasionAnalysis.formality_level}</Text>
          <Text style={styles.season}>Season: {occasionAnalysis.season}</Text>
          
          {occasionAnalysis.suitable_occasions && (
            <View style={styles.occasionsContainer}>
              <Text style={styles.occasionsTitle}>Suitable For:</Text>
              <View style={styles.occasionTags}>
                {occasionAnalysis.suitable_occasions.map((occasion, index) => (
                  <View key={index} style={styles.occasionTag}>
                    <Text style={styles.occasionText}>{occasion}</Text>
                  </View>
                ))}
              </View>
            </View>
          )}
          
          {renderRatingBar(
            occasionAnalysis.appropriateness_rating || 0.7, 
            'Appropriateness', 
            '#607D8B'
          )}
        </View>
      )}

      {/* Wardrobe Insights */}
      {wardrobeInsights && wardrobeInsights.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Wardrobe Breakdown</Text>
          {wardrobeInsights.map(renderWardrobeItem)}
        </View>
      )}

      {/* Suggestions */}
      {suggestions && suggestions.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Style Suggestions</Text>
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
    backgroundColor: '#f8f9fa',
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
    fontWeight: 'bold',
    color: 'white',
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
    fontWeight: 'bold',
    color: 'white',
  },
  scoreLabel: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.8)',
    marginTop: 4,
  },
  section: {
    backgroundColor: 'white',
    margin: 16,
    padding: 20,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 16,
  },
  primaryStyle: {
    fontSize: 18,
    color: '#9C27B0',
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
    color: '#666',
    width: 100,
  },
  ratingBarContainer: {
    flex: 1,
    height: 8,
    backgroundColor: '#e0e0e0',
    borderRadius: 4,
    marginHorizontal: 12,
  },
  ratingBar: {
    height: '100%',
    borderRadius: 4,
  },
  ratingValue: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
    minWidth: 40,
    textAlign: 'right',
  },
  notes: {
    fontSize: 14,
    color: '#666',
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
    color: '#333',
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
    borderRadius: 16,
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
    color: '#00BCD4',
    fontWeight: '600',
    marginBottom: 12,
    textTransform: 'capitalize',
  },
  formalityLevel: {
    fontSize: 16,
    color: '#607D8B',
    fontWeight: '600',
    marginBottom: 8,
    textTransform: 'capitalize',
  },
  season: {
    fontSize: 16,
    color: '#607D8B',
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
    color: '#333',
    marginBottom: 8,
  },
  occasionTags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  occasionTag: {
    backgroundColor: '#E3F2FD',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#2196F3',
  },
  occasionText: {
    color: '#2196F3',
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  wardrobeItem: {
    backgroundColor: '#f8f9fa',
    padding: 16,
    borderRadius: 8,
    marginBottom: 12,
    borderLeftWidth: 4,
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
    color: '#333',
    textTransform: 'capitalize',
  },
  confidenceBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  confidenceText: {
    color: 'white',
    fontSize: 12,
    fontWeight: 'bold',
  },
  itemDetails: {
    fontSize: 14,
    color: '#666',
    marginBottom: 4,
    textTransform: 'capitalize',
  },
  suggestionItem: {
    flexDirection: 'row',
    backgroundColor: '#f8f9fa',
    padding: 16,
    borderRadius: 8,
    marginBottom: 12,
  },
  priorityIndicator: {
    width: 4,
    borderRadius: 2,
    marginRight: 12,
  },
  suggestionContent: {
    flex: 1,
  },
  suggestionCategory: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
    marginBottom: 4,
    textTransform: 'capitalize',
  },
  suggestionText: {
    fontSize: 14,
    color: '#666',
    lineHeight: 20,
  },
  footer: {
    height: 40,
  },
});

export default EnhancedAIAnalysisView;