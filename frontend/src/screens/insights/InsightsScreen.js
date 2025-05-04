import React from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { COLORS } from '../../constants/colors';
import { 
  BackIcon, 
  HeartIcon, 
  ShareIcon,
  StarIcon,
  CheckIcon
} from '../../utils/MaterialIcons';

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
        {/* Style Category Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Style Category</Text>
          <View style={styles.styleContainer}>
            <Text style={styles.styleText}>{analysisResults.style}</Text>
          </View>
          <Text style={styles.sectionSubtitle}>
            This outfit best represents a {analysisResults.style.toLowerCase()} style, 
            which is appropriate for {analysisResults.occasion} settings.
          </Text>
        </View>
        
        {/* Color Analysis Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Color Analysis</Text>
          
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
            {renderHarmonyScore(analysisResults.colors.harmony)}
          </View>
        </View>
        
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
        
        {/* Trend Match - Placeholder for now */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Trend Match</Text>
          <TouchableOpacity 
            style={styles.trendButton}
            onPress={() => navigation.navigate('TrendReports')}
          >
            <Text style={styles.trendButtonText}>
              View Related Trends
            </Text>
          </TouchableOpacity>
        </View>
        
        {/* Save & Share Buttons */}
        <View style={styles.actionButtons}>
          <TouchableOpacity style={styles.saveButton}>
            <HeartIcon size={18} color={COLORS.white} style={styles.actionButtonIcon} />
            <Text style={styles.saveButtonText}>Save to Lookbook</Text>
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
});

export default InsightsScreen;