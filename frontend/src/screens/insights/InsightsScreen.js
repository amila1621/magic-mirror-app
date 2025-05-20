import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from 'react-native';
import { COLORS } from '../../constants/colors';
import { 
  BackIcon, 
  HeartIcon, 
  ShareIcon,
  StarIcon,
  CheckIcon
} from '../../utils/MaterialIcons';
import outfitApi from '../../api/outfitApi';

const InsightsScreen = ({ route, navigation }) => {
  // Get the analysis results from navigation params
  const { analysisResults } = route.params || {
    // Default mock data if no params are provided
    analysisResults: {
      colors: {
        primary: 'Navy Blue',
        secondary: ['White', 'Gray'],
        harmony: 0.85
      },
      style: 'Business Casual',
      suggestions: [
        'Add a contrasting accessory',
        'Consider a lighter colored jacket'
      ],
      occasion: 'business'
    }
  };

  const [saving, setSaving] = useState(false);

  // Function to save outfit to lookbook
  const saveLookbook = async () => {
    setSaving(true);
    try {
      await outfitApi.saveToLookbook(analysisResults);
      Alert.alert('Success', 'Outfit saved to lookbook!', [
        { text: 'View Lookbook', onPress: () => navigation.navigate('Lookbook') },
        { text: 'OK', style: 'cancel' }
      ]);
    } catch (error) {
      console.error(error);
      Alert.alert('Error', 'Failed to save outfit. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  // Helper function to render harmony score
  const renderHarmonyScore = (score) => {
    const percentage = score * 100;
    return (
      <View style={styles.scoreContainer}>
        <View style={styles.scoreBarContainer}>
          <View style={[styles.scoreBar, { width: `${percentage}%` }]} />
        </View>
        <Text style={styles.scoreText}>{Math.round(percentage)}%</Text>
      </View>
    );
  };

  // Helper function to render color chips
  const renderColorChip = (color, index) => {
    return (
      <View key={index} style={styles.colorChipContainer}>
        <View 
          style={[
            styles.colorChip, 
            { backgroundColor: color.toLowerCase() }
          ]} 
        />
        <Text style={styles.colorChipText}>{color}</Text>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity 
          style={styles.backButton}
          onPress={() => navigation.goBack()}
        >
          <BackIcon size={24} color={COLORS.white} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Outfit Analysis</Text>
        <View style={{ width: 30 }} />
      </View>
      
      <ScrollView contentContainerStyle={styles.content}>
        {/* Fit Assessment Section */}
        {analysisResults.fit && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Fit Assessment</Text>
            <View style={styles.fitAssessmentContainer}>
              <Text style={styles.fitAssessmentText}>
                {analysisResults.fit.overall_assessment}
              </Text>
            </View>
            
            {analysisResults.fit.details && analysisResults.fit.details.length > 0 && (
              <View style={styles.fitDetailsContainer}>
                <Text style={styles.colorSectionTitle}>Fit Details</Text>
                {analysisResults.fit.details.map((detail, idx) => (
                  <View key={idx} style={styles.fitDetailItem}>
                    <View style={styles.fitDetailBullet} />
                    <Text style={styles.fitDetailText}>{detail}</Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}
        
        {/* Style Category Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Style Profile</Text>
          <View style={styles.styleContainer}>
            <Text style={styles.styleText}>
              {analysisResults.style.category 
                ? analysisResults.style.category.replace(/_/g, ' ')
                : analysisResults.style}
            </Text>
          </View>
          
          {/* Style Elements */}
          {analysisResults.style.elements && analysisResults.style.elements.length > 0 && (
            <View style={styles.styleElementsSection}>
              <Text style={styles.colorSectionTitle}>Key Elements</Text>
              <View style={styles.elementsContainer}>
                {analysisResults.style.elements.map((element, idx) => (
                  <View key={idx} style={styles.elementBadge}>
                    <Text style={styles.elementText}>
                      {element.replace(/_/g, ' ')}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          )}
          
          <View style={styles.occasionContainer}>
            <Text style={styles.colorSectionTitle}>Occasion</Text>
            <Text style={styles.occasionText}>
              {analysisResults.style.occasion || analysisResults.occasion || 'Casual'}
            </Text>
          </View>
          
          <View style={styles.formalityContainer}>
            <Text style={styles.colorSectionTitle}>Formality</Text>
            <Text style={styles.formalityText}>
              {analysisResults.style.formality || 'Casual'}
            </Text>
          </View>
        </View>
        
        {/* Color Analysis Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Color Analysis</Text>
          
          {/* Color Harmony Assessment */}
          {analysisResults.colors.harmony_assessment && (
            <View style={styles.harmonyAssessmentContainer}>
              <Text style={styles.harmonyAssessmentText}>
                {analysisResults.colors.harmony_assessment}
              </Text>
            </View>
          )}
          
          {/* Color Palette */}
          {analysisResults.colors.palette && (
            <View style={styles.paletteContainer}>
              <Text style={styles.colorSectionTitle}>Palette</Text>
              <Text style={styles.paletteText}>{analysisResults.colors.palette}</Text>
            </View>
          )}
          
          <View style={styles.colorSection}>
            <Text style={styles.colorSectionTitle}>Primary Color</Text>
            {renderColorChip(analysisResults.colors.primary, 'primary')}
          </View>
          
          <View style={styles.colorSection}>
            <Text style={styles.colorSectionTitle}>Secondary Colors</Text>
            <View style={styles.colorChipsRow}>
              {analysisResults.colors.secondary.map((color, index) => 
                renderColorChip(color, index)
              )}
            </View>
          </View>
          
          <View style={styles.harmonySection}>
            <Text style={styles.colorSectionTitle}>Color Harmony</Text>
            {renderHarmonyScore(analysisResults.colors.harmony_rating || analysisResults.colors.harmony || 0.5)}
          </View>
        </View>
        
        {/* Trend Match Section */}
        {analysisResults.trends && analysisResults.trends.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Trend Matches</Text>
            
            {analysisResults.trends.map((trend, idx) => (
              <View key={idx} style={styles.trendItem}>
                <View style={styles.trendHeader}>
                  <Text style={styles.trendName}>{trend.name.replace(/_/g, ' ')}</Text>
                  {trend.seasonality && (
                    <View style={styles.seasonalityBadge}>
                      <Text style={styles.seasonalityText}>{trend.seasonality}</Text>
                    </View>
                  )}
                </View>
                
                {trend.match && (
                  <View style={styles.trendMatchContainer}>
                    <Text style={styles.trendMatchLabel}>Match:</Text>
                    <View style={styles.trendScoreContainer}>
                      <View style={styles.trendScoreBarContainer}>
                        <View 
                          style={[
                            styles.trendScoreBar, 
                            { width: `${trend.match * 100}%` }
                          ]} 
                        />
                      </View>
                      <Text style={styles.trendScoreText}>{Math.round(trend.match * 100)}%</Text>
                    </View>
                  </View>
                )}
              </View>
            ))}
          </View>
        )}
        
        {/* Suggestions Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Style Suggestions</Text>
          
          {analysisResults.suggestions && analysisResults.suggestions.map((suggestion, index) => (
            <View key={index} style={styles.suggestionItem}>
              <CheckIcon size={18} color={COLORS.primary} style={styles.suggestionIcon} />
              <Text style={styles.suggestionText}>
                {typeof suggestion === 'object' ? suggestion.text || String(suggestion) : suggestion}
              </Text>
            </View>
          ))}
        </View>
        
        {/* Save & Share Buttons */}
        <View style={styles.actionButtons}>
          <TouchableOpacity 
            style={styles.saveButton}
            onPress={saveLookbook}
            disabled={saving}
          >
            <HeartIcon size={18} color={COLORS.white} style={styles.actionButtonIcon} />
            <Text style={styles.saveButtonText}>
              {saving ? 'Saving...' : 'Save to Lookbook'}
            </Text>
          </TouchableOpacity>
          
          <TouchableOpacity style={styles.shareButton}>
            <ShareIcon size={18} color={COLORS.text.primary} style={styles.actionButtonIcon} />
            <Text style={styles.shareButtonText}>Share Results</Text>
          </TouchableOpacity>
        </View>
        
        {/* Premium Promotion */}
        <TouchableOpacity 
          style={styles.premiumBox}
          onPress={() => navigation.navigate('Subscription')}
        >
          <Text style={styles.premiumTitle}>
            Want More Detailed Analysis?
          </Text>
          <Text style={styles.premiumText}>
            Upgrade to Premium for in-depth style recommendations and unlimited outfit analysis.
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    backgroundColor: COLORS.primary,
    paddingTop: 60,
    paddingBottom: 20,
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: COLORS.white,
  },
  content: {
    padding: 20,
    paddingBottom: 40,
  },
  section: {
    marginBottom: 24,
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 16,
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: 12,
  },
  sectionSubtitle: {
    fontSize: 14,
    color: COLORS.text.secondary,
    marginTop: 8,
  },
  styleContainer: {
    backgroundColor: COLORS.primary,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 8,
    alignSelf: 'flex-start',
  },
  styleText: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: '600',
  },
  colorSection: {
    marginBottom: 16,
  },
  colorSectionTitle: {
    fontSize: 16,
    color: COLORS.text.secondary,
    marginBottom: 8,
  },
  colorChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  colorChipContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 12,
    marginBottom: 8,
  },
  colorChip: {
    width: 24,
    height: 24,
    borderRadius: 12,
    marginRight: 8,
    borderWidth: 1,
    borderColor: COLORS.lightGray,
  },
  colorChipText: {
    fontSize: 14,
    color: COLORS.text.primary,
  },
  harmonySection: {
    marginTop: 4,
  },
  scoreContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  scoreBarContainer: {
    flex: 1,
    height: 12,
    backgroundColor: COLORS.lightGray,
    borderRadius: 6,
    overflow: 'hidden',
    marginRight: 12,
  },
  scoreBar: {
    height: '100%',
    backgroundColor: COLORS.primary,
  },
  scoreText: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.text.primary,
    width: 50,
    textAlign: 'right',
  },
  suggestionItem: {
    flexDirection: 'row',
    marginBottom: 10,
  },
  suggestionText: {
    flex: 1,
    fontSize: 14,
    color: COLORS.text.primary,
    lineHeight: 20,
  },
  trendButton: {
    backgroundColor: COLORS.secondary,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: COLORS.primary,
  },
  trendButtonText: {
    fontSize: 14,
    color: COLORS.primary,
    fontWeight: '500',
  },
  actionButtons: {
    flexDirection: 'row',
    marginBottom: 24,
  },
  saveButton: {
    flex: 1,
    backgroundColor: COLORS.primary,
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
    marginRight: 8,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  actionButtonIcon: {
    marginRight: 8,
  },
  shareButton: {
    flex: 1,
    backgroundColor: COLORS.white,
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
    marginLeft: 8,
    borderWidth: 1,
    borderColor: COLORS.lightGray,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  shareButtonText: {
    color: COLORS.text.primary,
    fontSize: 14,
    fontWeight: '600',
  },
  premiumBox: {
    backgroundColor: '#F0E5FF', // Light purple
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  premiumTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#5E35B1', // Deeper purple
    marginBottom: 8,
  },
  premiumText: {
    fontSize: 14,
    color: COLORS.text.primary,
    lineHeight: 20,
  },
  fitAssessmentContainer: {
    backgroundColor: 'rgba(67, 160, 71, 0.15)',
    borderRadius: 8,
    padding: 16,
    marginBottom: 16,
    borderLeftWidth: 3,
    borderLeftColor: COLORS.success,
  },
  fitAssessmentText: {
    fontSize: 15,
    color: COLORS.text.primary,
    lineHeight: 22,
  },
  fitDetailsContainer: {
    marginTop: 12,
  },
  fitDetailItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  fitDetailBullet: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.primary,
    marginRight: 8,
  },
  fitDetailText: {
    fontSize: 14,
    color: COLORS.text.primary,
  },
  styleElementsSection: {
    marginTop: 12,
  },
  elementsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  elementBadge: {
    backgroundColor: COLORS.secondary,
    borderRadius: 16,
    paddingVertical: 4,
    paddingHorizontal: 12,
    marginRight: 8,
    marginBottom: 8,
  },
  elementText: {
    fontSize: 14,
    color: COLORS.primary,
    fontWeight: '500',
  },
  occasionContainer: {
    marginTop: 12,
  },
  occasionText: {
    fontSize: 14,
    color: COLORS.text.primary,
  },
  formalityContainer: {
    marginTop: 8,
  },
  formalityText: {
    fontSize: 14,
    color: COLORS.text.primary,
  },
  harmonyAssessmentContainer: {
    backgroundColor: 'rgba(33, 150, 243, 0.15)',
    borderRadius: 8,
    padding: 16,
    marginBottom: 16,
    borderLeftWidth: 3,
    borderLeftColor: COLORS.primary,
  },
  harmonyAssessmentText: {
    fontSize: 15,
    color: COLORS.text.primary,
    lineHeight: 22,
  },
  paletteContainer: {
    marginTop: 12,
  },
  paletteText: {
    fontSize: 14,
    color: COLORS.text.primary,
  },
  trendItem: {
    marginBottom: 16,
  },
  trendHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  trendName: {
    fontSize: 16,
    color: COLORS.text.primary,
    fontWeight: '600',
  },
  seasonalityBadge: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  seasonalityText: {
    fontSize: 12,
    color: COLORS.white,
    fontWeight: '500',
  },
  trendMatchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
  },
  trendMatchLabel: {
    fontSize: 14,
    color: COLORS.text.primary,
    marginRight: 8,
  },
  trendScoreContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  trendScoreBarContainer: {
    flex: 1,
    height: 8,
    backgroundColor: COLORS.lightGray,
    borderRadius: 4,
    overflow: 'hidden',
    marginRight: 8,
  },
  trendScoreBar: {
    height: '100%',
    backgroundColor: COLORS.success,
    borderRadius: 4,
  },
  trendScoreText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text.primary,
    width: 40,
    textAlign: 'right',
  },
  saveButtonText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '600',
  },
  /* Additional style improvements */
  suggestionIcon: {
    marginRight: 8,
    marginTop: 2,
  },
});

export default InsightsScreen;