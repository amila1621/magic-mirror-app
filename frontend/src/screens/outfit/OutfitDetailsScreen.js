import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  Image,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { COLORS } from '../../constants/colors';
import { BackIcon, HeartIcon, ShareIcon } from '../../utils/MaterialIcons';
import outfitApi from '../../api/outfitApi';

const OutfitDetailsScreen = ({ route, navigation }) => {
  // Extract the outfitId from navigation params - support both 'id' and 'outfitId' for compatibility
  const { outfitId, id } = route.params || {};
  const outfitIdentifier = outfitId || id;
  
  const [outfit, setOutfit] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isFavorite, setIsFavorite] = useState(false);

  useEffect(() => {
    fetchOutfitDetails();
  }, [outfitIdentifier]);

  const fetchOutfitDetails = async () => {
    if (!outfitIdentifier) {
      setError('No outfit ID provided');
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError(null);
      
      // Get outfit passed from navigation params first if available
      const outfitParam = route.params?.outfit;
      if (outfitParam) {
        console.log('Using outfit data from navigation params:', outfitParam);
        setOutfit(outfitParam);
        setIsFavorite(outfitParam.is_favorite);
        setLoading(false);
        return;
      }
      
      console.log('Fetching outfit details for ID:', outfitIdentifier);
      const response = await outfitApi.getOutfit(outfitIdentifier);
      console.log('API response for outfit details:', response);
      
      if (response && (response.data || response)) {
        // Handle different API response formats
        let outfitData;
        if (response.data && response.data.data) {
          outfitData = response.data.data;
        } else if (response.data) {
          outfitData = response.data;
        } else {
          outfitData = response;
        }
        
        console.log('Parsed outfit data:', outfitData);
        setOutfit(outfitData);
        setIsFavorite(outfitData.is_favorite);
      } else {
        console.error('Invalid response format:', response);
        setError('Failed to load outfit details - invalid data format');
      }
    } catch (err) {
      console.error('Error fetching outfit details:', err);
      setError('Failed to load outfit details. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const toggleFavorite = async () => {
    try {
      const updatedValue = !isFavorite;
      setIsFavorite(updatedValue); // Optimistic update

      await outfitApi.updateOutfit(outfitIdentifier, {
        is_favorite: updatedValue
      });
    } catch (err) {
      console.error('Error updating favorite status:', err);
      setIsFavorite(isFavorite); // Revert on failure
      // Could show an error toast here
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={[styles.header, {marginTop: 30}]}>
          <TouchableOpacity 
            style={styles.backButton}
            onPress={() => navigation.goBack()}
          >
            <BackIcon size={24} color={COLORS.primary} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Outfit Details</Text>
          <View style={styles.placeholderRight} />
        </View>
        
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.loadingText}>Loading outfit details...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error || !outfit) {
    return (
      <SafeAreaView style={styles.container}>
         <View style={[styles.header, {marginTop: 30}]}>
          <TouchableOpacity 
            style={styles.backButton}
            onPress={() => navigation.goBack()}
          >
            <BackIcon size={24} color={COLORS.primary} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Outfit Details</Text>
          <View style={styles.placeholderRight} />
        </View>
        
        <View style={styles.errorContainer}>
          <Text style={styles.errorTitle}>Oops!</Text>
          <Text style={styles.errorMessage}>{error || 'Could not load outfit details'}</Text>
          <TouchableOpacity
            style={styles.retryButton}
            onPress={fetchOutfitDetails}
          >
            <Text style={styles.retryButtonText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={[styles.header, {marginTop: 30}]}>
        <TouchableOpacity 
          style={styles.backButton}
          onPress={() => navigation.goBack()}
        >
          <BackIcon size={24} color={COLORS.primary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Outfit Details</Text>
        <View style={styles.placeholderRight} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Outfit Image */}
        <View style={styles.imageContainer}>
          <Image 
            source={{ uri: outfit.image_url || outfit.image_path || outfit.image || outfit.imageUrl }}
            style={styles.outfitImage}
            defaultSource={require('../../../assets/images/placeholder-outfit.png')}
          />
          
          {/* Action buttons overlay */}
          <View style={styles.actionButtons}>
            <TouchableOpacity 
              style={styles.actionButton}
              onPress={toggleFavorite}
            >
              <HeartIcon 
                size={24} 
                color={isFavorite ? '#FF3B30' : COLORS.white} 
              />
            </TouchableOpacity>
            
            <TouchableOpacity style={styles.actionButton}>
              <ShareIcon size={24} color={COLORS.white} />
            </TouchableOpacity>
          </View>
        </View>
        
        {/* Analysis Info */}
        <View style={styles.analysisContainer}>
          <Text style={styles.analysisTitle}>
            {outfit.title || 'Outfit Analysis'}
          </Text>
          
          <View style={styles.analysisDate}>
            <Text style={styles.dateLabel}>
              Analyzed on {new Date(outfit.created_at).toLocaleDateString()}
            </Text>
          </View>
          
          {/* Style Insights */}
          {outfit.insights && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Style Insights</Text>
              
              {/* Parse insights data - handle both string and object formats */}
              {(() => {
                let insightsData = outfit.insights;
                
                // Parse if it's a string (JSON)
                if (typeof insightsData === 'string') {
                  try {
                    insightsData = JSON.parse(insightsData);
                  } catch (e) {
                    console.log('Error parsing insights JSON:', e);
                  }
                }
                
                return (
                  <>
                    {/* Style Information */}
                    {insightsData.style && (
                      <View style={styles.insightItem}>
                        <Text style={styles.insightSubtitle}>Style Details</Text>
                        <View style={styles.insightContent}>
                          {/* Overall Assessment */}
                          <View style={styles.overallAssessmentContainer}>
                            <Text style={styles.overallAssessmentTitle}>
                              Overall Assessment
                            </Text>
                            <Text style={styles.overallAssessmentText}>
                              {insightsData.fit?.overall_assessment || 
                                `This outfit creates a ${insightsData.style.vibe?.toLowerCase() || 'stylish'} impression, 
                                suitable for ${insightsData.style.occasion?.toLowerCase() || 'everyday'} wear with a 
                                ${insightsData.style.formality ? ` ${insightsData.style.formality.toLowerCase()}` : ' versatile'} appeal.`
                              }
                            </Text>
                          </View>
                          
                          {/* Fit Details */}
                          {insightsData.fit && insightsData.fit.details && insightsData.fit.details.length > 0 && (
                            <View style={styles.fitDetailsContainer}>
                              <Text style={styles.insightLabel}>Fit Details:</Text>
                              {insightsData.fit.details.map((detail, idx) => (
                                <Text key={idx} style={styles.fitDetailItem}>
                                  • {detail}
                                </Text>
                              ))}
                            </View>
                          )}
                          
                          {/* Style Category */}
                          {insightsData.style.category && (
                            <Text style={styles.insightText}>
                              <Text style={styles.insightLabel}>Category:</Text> {insightsData.style.category.replace(/_/g, ' ')}
                            </Text>
                          )}
                          
                          {/* Style Elements */}
                          {insightsData.style.elements && insightsData.style.elements.length > 0 && (
                            <View style={styles.styleElementsContainer}>
                              <Text style={styles.insightLabel}>Elements:</Text>
                              <View style={styles.styleElementsWrapper}>
                                {insightsData.style.elements.map((element, idx) => (
                                  <View key={idx} style={styles.styleElementBadge}>
                                    <Text style={styles.styleElementText}>
                                      {element.replace(/_/g, ' ')}
                                    </Text>
                                  </View>
                                ))}
                              </View>
                            </View>
                          )}
                          
                          {/* Occasion */}
                          {insightsData.style.occasion && (
                            <Text style={styles.insightText}>
                              <Text style={styles.insightLabel}>Occasion:</Text> {insightsData.style.occasion.replace(/_/g, ' ')}
                            </Text>
                          )}
                          
                          {/* Formality */}
                          {insightsData.style.formality && (
                            <Text style={styles.insightText}>
                              <Text style={styles.insightLabel}>Formality:</Text> {insightsData.style.formality}
                            </Text>
                          )}
                          
                          {/* Legacy fields for backward compatibility */}
                          {insightsData.style.vibe && !insightsData.style.elements && (
                            <Text style={styles.insightText}>
                              <Text style={styles.insightLabel}>Vibe:</Text> {insightsData.style.vibe}
                            </Text>
                          )}
                        </View>
                      </View>
                    )}
                    
                    {/* Colors Information */}
                    {insightsData.colors && (
                      <View style={styles.insightItem}>
                        <Text style={styles.insightSubtitle}>Color Analysis</Text>
                        <View style={styles.insightContent}>
                          {/* Color Harmony Assessment */}
                          {insightsData.colors.harmony_assessment && (
                            <View style={styles.harmonyAssessmentContainer}>
                              <Text style={styles.harmonyAssessmentText}>
                                {insightsData.colors.harmony_assessment}
                              </Text>
                            </View>
                          )}
                          
                          {/* Color Palette */}
                          {insightsData.colors.palette && (
                            <Text style={styles.insightText}>
                              <Text style={styles.insightLabel}>Palette:</Text> {insightsData.colors.palette}
                            </Text>
                          )}
                          
                          {/* Primary Color */}
                          {insightsData.colors.primary && (
                            <View style={styles.colorItemContainer}>
                              <Text style={styles.insightText}>
                                <Text style={styles.insightLabel}>Primary:</Text> {insightsData.colors.primary}
                              </Text>
                              <View 
                                style={[
                                  styles.colorPreview, 
                                  {backgroundColor: insightsData.colors.primary}
                                ]} 
                              />
                            </View>
                          )}
                          
                          {/* Secondary Colors */}
                          {insightsData.colors.secondary && insightsData.colors.secondary.length > 0 && (
                            <View style={styles.secondaryColorsContainer}>
                              <Text style={styles.insightLabel}>Secondary Colors:</Text>
                              <View style={styles.secondaryColorsRow}>
                                {insightsData.colors.secondary.map((color, idx) => (
                                  <View key={idx} style={styles.secondaryColorItem}>
                                    <View 
                                      style={[
                                        styles.colorPreview, 
                                        {backgroundColor: color}
                                      ]} 
                                    />
                                    <Text style={styles.colorName}>{color}</Text>
                                  </View>
                                ))}
                              </View>
                            </View>
                          )}
                          
                          {/* Color Harmony Rating */}
                          {(insightsData.colors.harmony_rating || insightsData.colors.harmony) && (
                            <View style={styles.harmonyContainer}>
                              <Text style={styles.insightLabel}>Color Harmony: </Text>
                              <View style={styles.harmonyBarContainer}>
                                <View 
                                  style={[
                                    styles.harmonyBar, 
                                    { width: `${(insightsData.colors.harmony_rating || insightsData.colors.harmony) * 100}%` }
                                  ]} 
                                />
                              </View>
                              <Text style={styles.harmonyText}>
                                {Math.round((insightsData.colors.harmony_rating || insightsData.colors.harmony) * 100)}%
                              </Text>
                            </View>
                          )}
                        </View>
                      </View>
                    )}
                    
                    {/* Trends Information */}
                    {insightsData.trends && insightsData.trends.length > 0 && (
                      <View style={styles.insightItem}>
                        <Text style={styles.insightSubtitle}>Trend Matches</Text>
                        <View style={styles.insightContent}>
                          {insightsData.trends.map((trend, index) => (
                            <View key={index} style={styles.trendItem}>
                              <Text style={styles.trendName}>{trend.name}</Text>
                              <View style={styles.trendDetails}>
                                {trend.match && (
                                  <Text style={styles.trendMatch}>
                                    {Math.round(trend.match * 100)}% Match
                                  </Text>
                                )}
                                {trend.seasonality && (
                                  <Text style={styles.trendSeasonality}>
                                    {trend.seasonality}
                                  </Text>
                                )}
                              </View>
                            </View>
                          ))}
                        </View>
                      </View>
                    )}
                  </>
                );
              })()}
            </View>
          )}
          
          {/* Color Palette */}
          {outfit.colors && outfit.colors.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Color Palette</Text>
              <View style={styles.colorPalette}>
                {outfit.colors.map((color, index) => (
                  <View 
                    key={index} 
                    style={[styles.colorSwatch, { backgroundColor: color }]}
                  />
                ))}
              </View>
            </View>
          )}
          
          {/* Suggestions Section */}
          {outfit.suggestions && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Style Suggestions</Text>
              
              {(() => {
                let suggestionsData = outfit.suggestions;
                
                // Parse if it's a string (JSON)
                if (typeof suggestionsData === 'string') {
                  try {
                    suggestionsData = JSON.parse(suggestionsData);
                  } catch (e) {
                    console.log('Error parsing suggestions JSON:', e);
                    return (
                      <Text style={styles.recommendationsText}>
                        {suggestionsData}
                      </Text>
                    );
                  }
                }
                
                if (Array.isArray(suggestionsData)) {
                  return (
                    <View style={styles.suggestionsContainer}>
                      {suggestionsData.map((suggestion, index) => {
                        const suggestionText = typeof suggestion === 'object' 
                          ? suggestion.text || String(suggestion) 
                          : suggestion;
                        
                        const suggestionType = typeof suggestion === 'object' && suggestion.type
                          ? suggestion.type
                          : 'improvement';
                          
                        return (
                          <View 
                            key={index} 
                            style={[
                              styles.suggestionCard,
                              suggestionType === 'improvement' 
                                ? styles.improvementCard 
                                : suggestionType === 'complement' 
                                  ? styles.complementCard 
                                  : styles.neutralCard
                            ]}
                          >
                            <View style={styles.suggestionHeader}>
                              <View 
                                style={[
                                  styles.suggestionTypeIndicator,
                                  suggestionType === 'improvement' 
                                    ? styles.improvementIndicator 
                                    : suggestionType === 'complement' 
                                      ? styles.complementIndicator 
                                      : styles.neutralIndicator
                                ]}
                              />
                              <Text 
                                style={[
                                  styles.suggestionTypeText,
                                  suggestionType === 'improvement' 
                                    ? styles.improvementText 
                                    : suggestionType === 'complement' 
                                      ? styles.complementText 
                                      : styles.neutralText
                                ]}
                              >
                                {suggestionType === 'improvement' 
                                  ? 'Improvement' 
                                  : suggestionType === 'complement' 
                                    ? 'Complement' 
                                    : 'Suggestion'}
                              </Text>
                            </View>
                            <Text style={styles.suggestionText}>
                              {suggestionText}
                            </Text>
                            <View style={styles.suggestionFooter}>
                              <Text style={styles.suggestionTip}>
                                {suggestionType === 'improvement' 
                                  ? 'Try this to elevate your look' 
                                  : suggestionType === 'complement' 
                                    ? 'This works well with your style' 
                                    : 'Consider this style tip'}
                              </Text>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  );
                } else {
                  return (
                    <Text style={styles.recommendationsText}>
                      {String(suggestionsData)}
                    </Text>
                  );
                }
              })()}
            </View>
          )}
          
          {/* Recommendations */}
          {outfit.recommendations && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Recommendations</Text>
              <Text style={styles.recommendationsText}>
                {outfit.recommendations}
              </Text>
            </View>
          )}
          
          {/* Tags */}
          {outfit.tags && outfit.tags.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Tags</Text>
              <View style={styles.tagsContainer}>
                {outfit.tags.map((tag, index) => (
                  <View key={index} style={styles.tag}>
                    <Text style={styles.tagText}>
                      {typeof tag === 'string' ? tag : tag.name || `Tag ${index + 1}`}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.lightGray,
    backgroundColor: COLORS.white,
  },
  backButton: {
    padding: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.text.primary,
  },
  placeholderRight: {
    width: 40,
  },
  scrollContent: {
    paddingBottom: 24,
  },
  imageContainer: {
    position: 'relative',
    width: '100%',
    height: 450,
  },
  outfitImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  actionButtons: {
    position: 'absolute',
    bottom: 16,
    right: 16,
    flexDirection: 'row',
  },
  actionButton: {
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  analysisContainer: {
    padding: 16,
  },
  analysisTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 8,
  },
  analysisDate: {
    marginBottom: 16,
  },
  dateLabel: {
    fontSize: 14,
    color: COLORS.text.secondary,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: 8,
  },
  summaryText: {
    fontSize: 16,
    lineHeight: 24,
    color: COLORS.text.primary,
  },
  analysisText: {
    fontSize: 15,
    lineHeight: 22,
    color: COLORS.text.primary,
  },
  colorPalette: {
    flexDirection: 'row',
    marginTop: 8,
  },
  colorSwatch: {
    width: 40,
    height: 40,
    borderRadius: 20,
    marginRight: 12,
    borderWidth: 1,
    borderColor: COLORS.lightGray,
  },
  tagsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 8,
  },
  tag: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: COLORS.lightGray,
    borderRadius: 16,
    marginRight: 8,
    marginBottom: 8,
  },
  tagText: {
    fontSize: 14,
    color: COLORS.text.primary,
  },
  recommendationsText: {
    fontSize: 15,
    lineHeight: 22,
    color: COLORS.text.primary,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  loadingText: {
    fontSize: 16,
    color: COLORS.text.secondary,
    marginTop: 12,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  errorTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 8,
  },
  errorMessage: {
    fontSize: 16,
    color: COLORS.text.secondary,
    textAlign: 'center',
    marginBottom: 24,
  },
  retryButton: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: COLORS.primary,
    borderRadius: 8,
  },
  retryButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.white,
  },
  insightItem: {
    marginBottom: 16,
  },
  insightSubtitle: {
    fontSize: 16,
    fontWeight: '500',
    color: COLORS.text.primary,
    marginBottom: 8,
  },
  insightContent: {
    paddingLeft: 12,
    borderLeftWidth: 2,
    borderLeftColor: COLORS.primary,
  },
  insightText: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.text.primary,
    marginBottom: 4,
  },
  insightLabel: {
    fontWeight: 'bold',
  },
  harmonyContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  harmonyBarContainer: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.lightGray,
    overflow: 'hidden',
    marginLeft: 8,
    marginRight: 8,
  },
  harmonyBar: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: COLORS.primary,
  },
  harmonyText: {
    fontSize: 14,
    color: COLORS.text.primary,
    marginLeft: 8,
  },
  trendItem: {
    marginBottom: 12,
  },
  trendName: {
    fontSize: 14,
    fontWeight: '500',
    color: COLORS.text.primary,
  },
  trendDetails: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  trendMatch: {
    fontSize: 14,
    color: COLORS.success,
    marginRight: 8,
  },
  trendSeasonality: {
    fontSize: 14,
    color: COLORS.text.secondary,
  },
  suggestionsContainer: {
    marginTop: 8,
    marginBottom: 16,
  },
  suggestionCard: {
    padding: 16,
    borderRadius: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: COLORS.lightGray,
    backgroundColor: COLORS.white,
    shadowColor: COLORS.black,
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  suggestionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  suggestionTypeIndicator: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 8,
  },
  suggestionTypeText: {
    fontSize: 14,
    fontWeight: '500',
    color: COLORS.text.primary,
  },
  improvementCard: {
    borderColor: COLORS.success,
  },
  complementCard: {
    borderColor: COLORS.warning,
  },
  neutralCard: {
    borderColor: COLORS.lightGray,
  },
  improvementIndicator: {
    backgroundColor: COLORS.success,
  },
  complementIndicator: {
    backgroundColor: COLORS.warning,
  },
  neutralIndicator: {
    backgroundColor: COLORS.lightGray,
  },
  suggestionText: {
    fontSize: 15,
    lineHeight: 22,
    color: COLORS.text.primary,
  },
  suggestionFooter: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.lightGray + '80',
  },
  suggestionTip: {
    fontSize: 13,
    color: COLORS.text.secondary,
    fontStyle: 'italic',
  },
  
  // Color styling and assessment elements
  harmonyAssessmentContainer: {
    padding: 12,
    borderRadius: 8,
    backgroundColor: 'rgba(67, 160, 71, 0.15)',
    marginBottom: 12,
    borderLeftWidth: 3,
    borderLeftColor: COLORS.success,
  },
  harmonyAssessmentText: {
    fontSize: 14,
    color: COLORS.text.primary,
    lineHeight: 20,
  },
  colorItemContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  colorPreview: {
    width: 24,
    height: 24,
    borderRadius: 12,
    marginLeft: 8,
    borderWidth: 1,
    borderColor: COLORS.lightGray,
  },
  secondaryColorsContainer: {
    marginTop: 8,
    marginBottom: 16,
  },
  secondaryColorsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 4,
  },
  secondaryColorItem: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '50%',
    marginBottom: 8,
  },
  colorName: {
    fontSize: 14,
    color: COLORS.text.primary,
    marginLeft: 4,
  },
  
  // Style elements badges
  styleElementsContainer: {
    marginTop: 8,
    marginBottom: 12,
  },
  styleElementsWrapper: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 4,
  },
  styleElementBadge: {
    backgroundColor: COLORS.primary + '20',
    borderRadius: 12,
    paddingVertical: 4,
    paddingHorizontal: 8,
    marginRight: 8,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: COLORS.primary,
  },
  styleElementText: {
    color: COLORS.primary,
    fontSize: 13,
    fontWeight: '500',
  },
  
  // Fit details styling
  fitDetailsContainer: {
    marginTop: 8,
    marginBottom: 12,
    backgroundColor: COLORS.lightGray + '40',
    padding: 8,
    borderRadius: 8,
  },
  fitDetailItem: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.text.primary,
    marginBottom: 4,
    paddingLeft: 8,
  },
  
  // Overall assessment styling
  overallAssessmentContainer: {
    marginBottom: 16,
    backgroundColor: COLORS.primary + '10',
    padding: 12,
    borderRadius: 8,
    borderLeftWidth: 3,
    borderLeftColor: COLORS.primary,
  },
  overallAssessmentTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.primary,
    marginBottom: 4,
  },
  overallAssessmentText: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.text.primary,
  },
});

export default OutfitDetailsScreen;