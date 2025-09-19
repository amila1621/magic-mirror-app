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
  Modal,
} from 'react-native';
import { COLORS } from '../../constants/colors';
import { BackIcon, HeartIcon, ShareIcon, ColorLensIcon, TrendingUpIcon, ChatIcon } from '../../utils/MaterialIcons';
import outfitApi from '../../api/outfitApi';
import { AppHeader } from '../../components';
import { AIChatModal } from '../../components/chat';
import { transformOutfitData } from '../../utils/outfitDataTransformer';

const OutfitDetailsScreen = ({ route, navigation }) => {
  // Extract the outfitId from navigation params - support both 'id' and 'outfitId' for compatibility
  const { outfitId, id } = route.params || {};
  const outfitIdentifier = outfitId || id;
  
  const [outfit, setOutfit] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isFavorite, setIsFavorite] = useState(false);
  const [showColorModal, setShowColorModal] = useState(false);
  const [showTrendsModal, setShowTrendsModal] = useState(false);
  const [showChatModal, setShowChatModal] = useState(false);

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
        
        // Transform the data to ensure consistent structure
        const transformedOutfit = transformOutfitData(outfitParam, { source: 'details' });
        console.log('Transformed outfit data:', transformedOutfit);
        
        setOutfit(transformedOutfit);
        setIsFavorite(transformedOutfit.is_favorite);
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
        
        // Transform the data to ensure consistent structure
        const transformedOutfit = transformOutfitData(outfitData, { source: 'details' });
        console.log('Transformed outfit data:', transformedOutfit);
        
        setOutfit(transformedOutfit);
        setIsFavorite(transformedOutfit.is_favorite);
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
        <AppHeader
          title="Outfit Details"
          onBackPress={() => navigation.goBack()}
        />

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
       <AppHeader
          title="Outfit Details"
          onBackPress={() => navigation.goBack()}
        />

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
     <AppHeader
       title="Outfit Details"
       onBackPress={() => navigation.goBack()}
     />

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
            
            <TouchableOpacity 
              style={styles.actionButton}
              onPress={() => setShowChatModal(true)}
            >
              <ChatIcon size={24} color={COLORS.white} />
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
              {/* <Text style={styles.sectionTitle}>Style Insights</Text> */}
              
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
                              {insightsData.fit?.overall_assessment
                              }
                            </Text>
                          </View>
                          
                          {/* Fit Details */}
                          {insightsData.fit && insightsData.fit.details && insightsData.fit.details.length > 0 && (
                            <View style={styles.fitDetailsContainer}>
                              <Text style={styles.insightLabel}>Fit Details</Text>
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
                    
                    {/* Quick Analysis Buttons */}
                    <View style={styles.quickAnalysisContainer}>
                      {/* Color Analysis Button */}
                      {insightsData.colors && (
                        <TouchableOpacity 
                          style={[styles.analysisButton, styles.colorAnalysisButton]}
                          onPress={() => setShowColorModal(true)}
                        >
                          <View style={styles.analysisButtonContent}>
                            <View style={styles.analysisIconContainer}>
                              <View style={styles.colorIconWrapper}>
                                <ColorLensIcon size={20} color={COLORS.white} />
                                <View style={styles.colorPreviewMini}>
                                  <View style={[styles.colorDotMini, { backgroundColor: insightsData.colors.primary || COLORS.primary }]} />
                                  {insightsData.colors.secondary?.[0] && (
                                    <View style={[styles.colorDotMini, { backgroundColor: insightsData.colors.secondary[0] }]} />
                                  )}
                                </View>
                              </View>
                            </View>
                            <View style={styles.analysisButtonText}>
                              <Text style={styles.analysisButtonTitle}>Color Analysis</Text>
                              <Text style={styles.analysisButtonSubtitle}>
                                {insightsData.colors.harmony_rating ? 
                                  `${Math.round(insightsData.colors.harmony_rating * 100)}% Harmony` : 
                                  'View Color Details'
                                }
                              </Text>
                            </View>
                            <View style={styles.analysisButtonIndicator}>
                              <Text style={styles.indicatorText}>→</Text>
                            </View>
                          </View>
                        </TouchableOpacity>
                      )}

                      {/* Trends Analysis Button */}
                      {insightsData.trends && insightsData.trends.length > 0 && (
                        <TouchableOpacity 
                          style={[styles.analysisButton, styles.trendAnalysisButton]}
                          onPress={() => setShowTrendsModal(true)}
                        >
                          <View style={styles.analysisButtonContent}>
                            <View style={styles.analysisIconContainer}>
                              <View style={styles.trendIconWrapper}>
                                <TrendingUpIcon size={20} color={COLORS.white} />
                                <View style={styles.trendBadge}>
                                  <Text style={styles.trendBadgeText}>{insightsData.trends.length}</Text>
                                </View>
                              </View>
                            </View>
                            <View style={styles.analysisButtonText}>
                              <Text style={styles.analysisButtonTitle}>Trend Analysis</Text>
                              <Text style={styles.analysisButtonSubtitle}>
                                {insightsData.trends.length} Trend{insightsData.trends.length !== 1 ? 's' : ''} Matched
                              </Text>
                            </View>
                            <View style={styles.analysisButtonIndicator}>
                              <Text style={styles.indicatorText}>→</Text>
                            </View>
                          </View>
                        </TouchableOpacity>
                      )}
                    </View>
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

          {/* Enhanced Insights - Overall Appeal & Confidence */}
          {outfit.insights && (() => {
            let insightsData = outfit.insights;
            if (typeof insightsData === 'string') {
              try {
                insightsData = JSON.parse(insightsData);
              } catch (e) {
                console.log('Error parsing insights JSON:', e);
                return null;
              }
            }

            return insightsData.overall_appeal ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Overall Appeal</Text>
                
                {/* Confidence Rating */}
                {insightsData.overall_appeal.confidence_rating && (
                  <View style={styles.ratingContainer}>
                    <Text style={styles.ratingLabel}>Confidence Rating</Text>
                    <View style={styles.ratingBarContainer}>
                      <View style={styles.ratingBar}>
                        <View 
                          style={[
                            styles.ratingFill,
                            { width: `${insightsData.overall_appeal.confidence_rating * 100}%` }
                          ]}
                        />
                      </View>
                      <Text style={styles.ratingText}>
                        {Math.round(insightsData.overall_appeal.confidence_rating * 100)}%
                      </Text>
                    </View>
                  </View>
                )}
                
                {/* Flattering Assessment */}
                {insightsData.overall_appeal.flattering_assessment && (
                  <View style={styles.assessmentCard}>
                    <Text style={styles.assessmentText}>
                      {insightsData.overall_appeal.flattering_assessment}
                    </Text>
                  </View>
                )}
                
                {/* Standout Positives */}
                {insightsData.overall_appeal.standout_positives && (
                  <View style={styles.positivesSection}>
                    <Text style={styles.positivesTitle}>✨ What Works Great:</Text>
                    {insightsData.overall_appeal.standout_positives.map((positive, index) => (
                      <View key={index} style={styles.positiveItem}>
                        <Text style={styles.positiveText}>✓ {positive}</Text>
                      </View>
                    ))}
                  </View>
                )}
                
                {/* First Impression */}
                {insightsData.overall_appeal.first_impression && (
                  <View style={styles.impressionCard}>
                    <Text style={styles.impressionLabel}>First Impression:</Text>
                    <Text style={styles.impressionText}>
                      "{insightsData.overall_appeal.first_impression}"
                    </Text>
                  </View>
                )}
              </View>
            ) : null;
          })()}

          {/* Body Flattering Analysis */}
          {outfit.insights && (() => {
            let insightsData = outfit.insights;
            if (typeof insightsData === 'string') {
              try {
                insightsData = JSON.parse(insightsData);
              } catch (e) {
                return null;
              }
            }

            return insightsData.body_flattering ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Body Flattering Analysis</Text>
                
                {/* Silhouette Rating */}
                {insightsData.body_flattering.silhouette_rating && (
                  <View style={styles.ratingContainer}>
                    <Text style={styles.ratingLabel}>Silhouette Score</Text>
                    <View style={styles.ratingBarContainer}>
                      <View style={styles.ratingBar}>
                        <View 
                          style={[
                            styles.ratingFill,
                            { width: `${insightsData.body_flattering.silhouette_rating * 100}%` }
                          ]}
                        />
                      </View>
                      <Text style={styles.ratingText}>
                        {Math.round(insightsData.body_flattering.silhouette_rating * 100)}%
                      </Text>
                    </View>
                  </View>
                )}
                
                {/* Proportions Assessment */}
                {insightsData.body_flattering.proportions_assessment && (
                  <View style={styles.assessmentCard}>
                    <Text style={styles.assessmentText}>
                      {insightsData.body_flattering.proportions_assessment}
                    </Text>
                  </View>
                )}
                
                {/* Features Enhanced */}
                {insightsData.body_flattering.enhances_features && (
                  <View style={styles.featuresSection}>
                    <Text style={styles.featuresTitle}>💫 Enhances Your:</Text>
                    {insightsData.body_flattering.enhances_features.map((feature, index) => (
                      <View key={index} style={styles.featureItem}>
                        <Text style={styles.featureText}>• {feature}</Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            ) : null;
          })()}

          {/* Occasion Appropriateness */}
          {outfit.insights && (() => {
            let insightsData = outfit.insights;
            if (typeof insightsData === 'string') {
              try {
                insightsData = JSON.parse(insightsData);
              } catch (e) {
                return null;
              }
            }

            return insightsData.occasion_appropriateness ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Occasion Suitability</Text>
                
                {/* Appropriateness Rating */}
                {insightsData.occasion_appropriateness.appropriateness_rating && (
                  <View style={styles.ratingContainer}>
                    <Text style={styles.ratingLabel}>Appropriateness Score</Text>
                    <View style={styles.ratingBarContainer}>
                      <View style={styles.ratingBar}>
                        <View 
                          style={[
                            styles.ratingFill,
                            { width: `${insightsData.occasion_appropriateness.appropriateness_rating * 100}%` }
                          ]}
                        />
                      </View>
                      <Text style={styles.ratingText}>
                        {Math.round(insightsData.occasion_appropriateness.appropriateness_rating * 100)}%
                      </Text>
                    </View>
                  </View>
                )}
                
                {/* Suitable Occasions */}
                {insightsData.occasion_appropriateness.suitable_occasions && (
                  <View style={styles.occasionsContainer}>
                    <Text style={styles.occasionsTitle}>🎯 Perfect For:</Text>
                    <View style={styles.occasionTagsContainer}>
                      {insightsData.occasion_appropriateness.suitable_occasions.map((occasion, index) => (
                        <View key={index} style={styles.occasionTag}>
                          <Text style={styles.occasionTagText}>{occasion}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                )}
                
                {/* Context Notes */}
                {insightsData.occasion_appropriateness.context_notes && (
                  <View style={styles.assessmentCard}>
                    <Text style={styles.assessmentText}>
                      {insightsData.occasion_appropriateness.context_notes}
                    </Text>
                  </View>
                )}
              </View>
            ) : null;
          })()}
          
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

      {/* Color Analysis Modal */}
      <Modal
        visible={showColorModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowColorModal(false)}
      >
        <SafeAreaView style={styles.modalContainer}>
          <View style={[styles.modalHeader, styles.colorModalHeader]}>
            <TouchableOpacity 
              style={styles.modalBackButton}
              onPress={() => setShowColorModal(false)}
            >
              <BackIcon size={24} color={COLORS.white} />
            </TouchableOpacity>
            
            <View style={styles.modalHeaderCenter}>
              <View style={styles.modalIconContainer}>
                <ColorLensIcon size={24} color={COLORS.white} />
              </View>
              <Text style={styles.modalTitle}>Color Analysis</Text>
            </View>
            
            <TouchableOpacity 
              style={styles.modalCloseButton}
              onPress={() => setShowColorModal(false)}
            >
              <Text style={styles.modalCloseText}>✕</Text>
            </TouchableOpacity>
          </View>
          
          <ScrollView contentContainerStyle={styles.modalContent}>
            {(() => {
              let insightsData = outfit.insights;
              if (typeof insightsData === 'string') {
                try {
                  insightsData = JSON.parse(insightsData);
                } catch (e) {
                  console.log('Error parsing insights JSON:', e);
                }
              }
              
              return insightsData.colors ? (
                <View style={styles.enhancedModalContent}>
                  {/* Color Harmony Section */}
                  {(insightsData.colors.harmony_rating || insightsData.colors.harmony) && (
                    <View style={styles.harmonySection}>
                      <View style={styles.harmonySectionHeader}>
                        <Text style={styles.harmonySectionTitle}>Color Harmony Score</Text>
                        <View style={styles.harmonyScoreContainer}>
                          <Text style={styles.harmonyScoreText}>
                            {Math.round((insightsData.colors.harmony_rating || insightsData.colors.harmony) * 100)}%
                          </Text>
                        </View>
                      </View>
                      <View style={styles.harmonyProgressContainer}>
                        <View style={styles.harmonyProgressTrack}>
                          <View 
                            style={[
                              styles.harmonyProgressBar, 
                              { width: `${(insightsData.colors.harmony_rating || insightsData.colors.harmony) * 100}%` }
                            ]} 
                          />
                        </View>
                      </View>
                      {insightsData.colors.harmony_assessment && (
                        <View style={styles.harmonyAssessmentCard}>
                          <Text style={styles.harmonyAssessmentTitle}>Assessment</Text>
                          <Text style={styles.harmonyAssessmentText}>
                            {insightsData.colors.harmony_assessment}
                          </Text>
                        </View>
                      )}
                    </View>
                  )}
                  
                  {/* Color Palette Section */}
                  <View style={styles.colorPaletteSection}>
                    <Text style={styles.sectionTitle}>Color Palette</Text>
                    
                    {/* Primary Color */}
                    {insightsData.colors.primary && (
                      <View style={styles.colorCard}>
                        <View style={styles.colorCardHeader}>
                          <Text style={styles.colorCardTitle}>Primary Color</Text>
                        </View>
                        <View style={styles.colorCardContent}>
                          <View 
                            style={[
                              styles.colorPreviewLarge, 
                              {backgroundColor: insightsData.colors.primary}
                            ]} 
                          />
                          <View style={styles.colorInfo}>
                            <Text style={styles.colorName}>{insightsData.colors.primary}</Text>
                            <Text style={styles.colorDescription}>Main color of the outfit</Text>
                          </View>
                        </View>
                      </View>
                    )}
                    
                    {/* Secondary Colors */}
                    {insightsData.colors.secondary && insightsData.colors.secondary.length > 0 && (
                      <View style={styles.colorCard}>
                        <View style={styles.colorCardHeader}>
                          <Text style={styles.colorCardTitle}>Secondary Colors</Text>
                          <Text style={styles.colorCount}>
                            {insightsData.colors.secondary.length} color{insightsData.colors.secondary.length !== 1 ? 's' : ''}
                          </Text>
                        </View>
                        <View style={styles.secondaryColorsGrid}>
                          {insightsData.colors.secondary.map((color, idx) => (
                            <View key={idx} style={styles.secondaryColorCard}>
                              <View 
                                style={[
                                  styles.colorPreviewMedium, 
                                  {backgroundColor: color}
                                ]} 
                              />
                              <Text style={styles.secondaryColorName}>{color}</Text>
                            </View>
                          ))}
                        </View>
                      </View>
                    )}
                    
                    {/* Color Palette Info */}
                    {insightsData.colors.palette && (
                      <View style={styles.paletteInfoCard}>
                        <Text style={styles.paletteInfoTitle}>Palette Type</Text>
                        <Text style={styles.paletteInfoText}>{insightsData.colors.palette}</Text>
                      </View>
                    )}
                  </View>
                </View>
              ) : (
                <View style={styles.noDataContainer}>
                  <ColorLensIcon size={48} color={COLORS.lightGray} />
                  <Text style={styles.noDataText}>No color analysis data available</Text>
                  <Text style={styles.noDataSubtext}>Color analysis will appear here once available</Text>
                </View>
              );
            })()}
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* Trends Analysis Modal */}
      <Modal
        visible={showTrendsModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowTrendsModal(false)}
      >
        <SafeAreaView style={styles.modalContainer}>
          <View style={[styles.modalHeader, styles.trendModalHeader]}>
            <TouchableOpacity 
              style={styles.modalBackButton}
              onPress={() => setShowTrendsModal(false)}
            >
              <BackIcon size={24} color={COLORS.white} />
            </TouchableOpacity>
            
            <View style={styles.modalHeaderCenter}>
              <View style={[styles.modalIconContainer, styles.trendModalIconContainer]}>
                <TrendingUpIcon size={24} color={COLORS.white} />
              </View>
              <Text style={styles.modalTitle}>Trend Analysis</Text>
            </View>
            
            <TouchableOpacity 
              style={styles.modalCloseButton}
              onPress={() => setShowTrendsModal(false)}
            >
              <Text style={styles.modalCloseText}>✕</Text>
            </TouchableOpacity>
          </View>
          
          <ScrollView contentContainerStyle={styles.modalContent}>
            {(() => {
              let insightsData = outfit.insights;
              if (typeof insightsData === 'string') {
                try {
                  insightsData = JSON.parse(insightsData);
                } catch (e) {
                  console.log('Error parsing insights JSON:', e);
                }
              }
              
              return insightsData.trends && insightsData.trends.length > 0 ? (
                <View style={styles.enhancedModalContent}>
                  {/* Trends Overview */}
                  <View style={styles.trendsOverview}>
                    <View style={styles.overviewCard}>
                      <Text style={styles.overviewNumber}>{insightsData.trends.length}</Text>
                      <Text style={styles.overviewLabel}>Trends Matched</Text>
                    </View>
                    <View style={styles.overviewCard}>
                      <Text style={styles.overviewNumber}>
                        {Math.round(insightsData.trends.reduce((acc, trend) => acc + (trend.match || 0), 0) / insightsData.trends.length * 100)}%
                      </Text>
                      <Text style={styles.overviewLabel}>Avg Match</Text>
                    </View>
                  </View>
                  
                  {/* Trends List */}
                  <View style={styles.trendsSection}>
                    <Text style={styles.sectionTitle}>Trending Matches</Text>
                    {insightsData.trends.map((trend, index) => (
                      <View key={index} style={styles.enhancedTrendCard}>
                        <View style={styles.trendCardHeader}>
                          <View style={styles.trendNameContainer}>
                            <Text style={styles.enhancedTrendName}>{trend.name}</Text>
                            {trend.seasonality && (
                              <View style={styles.seasonalityBadge}>
                                <Text style={styles.seasonalityText}>{trend.seasonality}</Text>
                              </View>
                            )}
                          </View>
                          {trend.match && (
                            <View style={styles.matchScoreContainer}>
                              <Text style={styles.matchScoreText}>
                                {Math.round(trend.match * 100)}%
                              </Text>
                              <View style={styles.matchProgressContainer}>
                                <View style={styles.matchProgressTrack}>
                                  <View 
                                    style={[
                                      styles.matchProgressBar, 
                                      { width: `${trend.match * 100}%` }
                                    ]} 
                                  />
                                </View>
                              </View>
                            </View>
                          )}
                        </View>
                        
                        {trend.description && (
                          <View style={styles.trendDescriptionContainer}>
                            <Text style={styles.trendDescription}>{trend.description}</Text>
                          </View>
                        )}
                        
                        <View style={styles.trendFooter}>
                          <View style={styles.trendTags}>
                            {trend.category && (
                              <View style={styles.trendTag}>
                                <Text style={styles.trendTagText}>{trend.category}</Text>
                              </View>
                            )}
                            {trend.year && (
                              <View style={styles.trendTag}>
                                <Text style={styles.trendTagText}>{trend.year}</Text>
                              </View>
                            )}
                          </View>
                        </View>
                      </View>
                    ))}
                  </View>
                </View>
              ) : (
                <View style={styles.noDataContainer}>
                  <TrendingUpIcon size={48} color={COLORS.lightGray} />
                  <Text style={styles.noDataText}>No trend analysis data available</Text>
                  <Text style={styles.noDataSubtext}>Trend analysis will appear here once available</Text>
                </View>
              );
            })()}
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* AI Chat Modal */}
      <AIChatModal
        visible={showChatModal}
        onClose={() => setShowChatModal(false)}
        outfitId={outfitIdentifier}
        outfitData={outfit}
      />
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
  
  // Quick Analysis Buttons
  quickAnalysisContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
    marginBottom: 8,
    gap: 12,
  },
  analysisButton: {
    flex: 1,
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.lightGray,
    shadowColor: COLORS.black,
    shadowOffset: {
      width: 0,
      height: 4,
    },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 4,
  },
  colorAnalysisButton: {
    borderColor: '#E8F5E8',
    backgroundColor: 'linear-gradient(135deg, #ffffff 0%, #f8fffe 100%)',
  },
  trendAnalysisButton: {
    borderColor: '#FFF4E6',
    backgroundColor: 'linear-gradient(135deg, #ffffff 0%, #fffef8 100%)',
  },
  analysisButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  analysisIconContainer: {
    marginRight: 12,
  },
  colorIconWrapper: {
    position: 'relative',
    backgroundColor: 'linear-gradient(135deg, #4CAF50 0%, #45a049 100%)',
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#4CAF50',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 3,
  },
  trendIconWrapper: {
    position: 'relative',
    backgroundColor: 'linear-gradient(135deg, #FF9800 0%, #f57c00 100%)',
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#FF9800',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 3,
  },
  colorPreviewMini: {
    position: 'absolute',
    bottom: -4,
    right: -4,
    flexDirection: 'row',
    backgroundColor: COLORS.white,
    borderRadius: 8,
    padding: 2,
  },
  colorDotMini: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginHorizontal: 1,
    borderWidth: 0.5,
    borderColor: COLORS.lightGray,
  },
  trendBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: COLORS.white,
    borderRadius: 10,
    width: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#FF9800',
  },
  trendBadgeText: {
    fontSize: 10,
    fontWeight: 'bold',
    color: '#FF9800',
  },
  analysisButtonText: {
    flex: 1,
  },
  analysisButtonTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.text.primary,
    marginBottom: 4,
  },
  analysisButtonSubtitle: {
    fontSize: 13,
    color: COLORS.text.secondary,
    lineHeight: 18,
  },
  analysisButtonIndicator: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: COLORS.primary + '20',
    justifyContent: 'center',
    alignItems: 'center',
  },
  indicatorText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: COLORS.primary,
  },
  
  // Enhanced Modal Styles
  modalContainer: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.lightGray + '40',
    backgroundColor: COLORS.white,
    minHeight: 80,
  },
  colorModalHeader: {
    backgroundColor: '#4CAF50',
  },
  trendModalHeader: {
    backgroundColor: '#FF9800',
  },
  modalBackButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  modalHeaderCenter: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modalIconContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  trendModalIconContainer: {
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: COLORS.white,
  },
  modalCloseButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 12,
  },
  modalCloseText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.white,
  },
  modalContent: {
    padding: 20,
    paddingBottom: 40,
  },
  enhancedModalContent: {
    gap: 24,
  },
  
  // Color Modal Specific Styles
  harmonySection: {
    backgroundColor: COLORS.white,
    borderRadius: 20,
    padding: 20,
    shadowColor: COLORS.black,
    shadowOffset: {
      width: 0,
      height: 4,
    },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
  },
  harmonySectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  harmonySectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.text.primary,
  },
  harmonyScoreContainer: {
    backgroundColor: '#4CAF50',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  harmonyScoreText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: COLORS.white,
  },
  harmonyProgressContainer: {
    marginBottom: 16,
  },
  harmonyProgressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.lightGray + '60',
    overflow: 'hidden',
  },
  harmonyProgressBar: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: 'linear-gradient(90deg, #4CAF50 0%, #8BC34A 100%)',
  },
  harmonyAssessmentCard: {
    backgroundColor: '#F8FFF8',
    borderRadius: 12,
    padding: 16,
    borderLeftWidth: 4,
    borderLeftColor: '#4CAF50',
  },
  harmonyAssessmentTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#4CAF50',
    marginBottom: 8,
  },
  harmonyAssessmentText: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.text.primary,
  },
  
  colorPaletteSection: {
    gap: 16,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.text.primary,
    marginBottom: 4,
  },
  colorCard: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 20,
    shadowColor: COLORS.black,
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  colorCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  colorCardTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.text.primary,
  },
  colorCount: {
    fontSize: 12,
    color: COLORS.text.secondary,
    backgroundColor: COLORS.lightGray + '60',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  colorCardContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  colorPreviewLarge: {
    width: 60,
    height: 60,
    borderRadius: 30,
    marginRight: 16,
    borderWidth: 3,
    borderColor: COLORS.white,
    shadowColor: COLORS.black,
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  colorInfo: {
    flex: 1,
  },
  colorName: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: 4,
  },
  colorDescription: {
    fontSize: 14,
    color: COLORS.text.secondary,
  },
  secondaryColorsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  secondaryColorCard: {
    alignItems: 'center',
    flex: 1,
    minWidth: '45%',
  },
  colorPreviewMedium: {
    width: 48,
    height: 48,
    borderRadius: 24,
    marginBottom: 8,
    borderWidth: 2,
    borderColor: COLORS.white,
    shadowColor: COLORS.black,
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 2,
  },
  secondaryColorName: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.text.primary,
    textAlign: 'center',
  },
  paletteInfoCard: {
    backgroundColor: '#F5F5F5',
    borderRadius: 12,
    padding: 16,
    borderLeftWidth: 4,
    borderLeftColor: COLORS.primary,
  },
  paletteInfoTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.primary,
    marginBottom: 4,
  },
  paletteInfoText: {
    fontSize: 14,
    color: COLORS.text.primary,
    textTransform: 'capitalize',
  },
  
  // Trends Modal Specific Styles
  trendsOverview: {
    flexDirection: 'row',
    gap: 12,
  },
  overviewCard: {
    flex: 1,
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    shadowColor: COLORS.black,
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  overviewNumber: {
    fontSize: 28,
    fontWeight: '800',
    color: '#FF9800',
    marginBottom: 4,
  },
  overviewLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.text.secondary,
    textAlign: 'center',
  },
  trendsSection: {
    gap: 16,
  },
  enhancedTrendCard: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 20,
    shadowColor: COLORS.black,
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
    borderLeftWidth: 4,
    borderLeftColor: '#FF9800',
  },
  trendCardHeader: {
    marginBottom: 12,
  },
  trendNameContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  enhancedTrendName: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.text.primary,
    flex: 1,
  },
  seasonalityBadge: {
    backgroundColor: '#FFF4E6',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#FFE0B2',
  },
  seasonalityText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FF9800',
    textTransform: 'capitalize',
  },
  matchScoreContainer: {
    alignItems: 'flex-end',
  },
  matchScoreText: {
    fontSize: 20,
    fontWeight: '800',
    color: '#4CAF50',
    marginBottom: 4,
  },
  matchProgressContainer: {
    width: 80,
  },
  matchProgressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.lightGray + '60',
    overflow: 'hidden',
  },
  matchProgressBar: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: 'linear-gradient(90deg, #4CAF50 0%, #8BC34A 100%)',
  },
  trendDescriptionContainer: {
    backgroundColor: '#F8F9FA',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
  },
  trendDescription: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.text.primary,
  },
  trendFooter: {
    marginTop: 8,
  },
  trendTags: {
    flexDirection: 'row',
    gap: 8,
  },
  trendTag: {
    backgroundColor: COLORS.lightGray + '40',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  trendTagText: {
    fontSize: 11,
    fontWeight: '500',
    color: COLORS.text.secondary,
  },
  
  // No Data State
  noDataContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    paddingHorizontal: 40,
  },
  noDataText: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.text.secondary,
    textAlign: 'center',
    marginTop: 16,
    marginBottom: 8,
  },
  noDataSubtext: {
    fontSize: 14,
    color: COLORS.text.secondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  
  // Enhanced Insights Styles
  ratingContainer: {
    marginBottom: 16,
  },
  ratingLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.text.secondary,
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  ratingBarContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  ratingBar: {
    flex: 1,
    height: 8,
    backgroundColor: COLORS.lightGray,
    borderRadius: 4,
    overflow: 'hidden',
  },
  ratingFill: {
    height: '100%',
    backgroundColor: COLORS.success,
    borderRadius: 4,
  },
  ratingText: {
    fontSize: 14,
    fontWeight: 'bold',
    color: COLORS.success,
    minWidth: 40,
  },
  assessmentCard: {
    backgroundColor: COLORS.backgroundSecondary,
    padding: 16,
    borderRadius: 12,
    marginBottom: 16,
    borderLeftWidth: 4,
    borderLeftColor: COLORS.primary,
  },
  assessmentText: {
    fontSize: 16,
    color: COLORS.text.primary,
    lineHeight: 24,
    fontStyle: 'italic',
  },
  positivesSection: {
    backgroundColor: COLORS.success + '15',
    padding: 16,
    borderRadius: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: COLORS.success + '30',
  },
  positivesTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: COLORS.success,
    marginBottom: 12,
  },
  positiveItem: {
    marginBottom: 6,
  },
  positiveText: {
    fontSize: 14,
    color: COLORS.success,
    lineHeight: 20,
  },
  impressionCard: {
    backgroundColor: COLORS.primary + '10',
    padding: 16,
    borderRadius: 12,
    marginBottom: 16,
    alignItems: 'center',
  },
  impressionLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  impressionText: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.primary,
    textAlign: 'center',
    fontStyle: 'italic',
  },
  featuresSection: {
    backgroundColor: COLORS.primary + '15',
    padding: 16,
    borderRadius: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: COLORS.primary + '30',
  },
  featuresTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: COLORS.primary,
    marginBottom: 12,
  },
  featureItem: {
    marginBottom: 6,
  },
  featureText: {
    fontSize: 14,
    color: COLORS.text.primary,
    lineHeight: 20,
  },
  occasionsContainer: {
    marginBottom: 16,
  },
  occasionsTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 12,
  },
  occasionTagsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  occasionTag: {
    backgroundColor: COLORS.backgroundSecondary,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.lightGray,
  },
  occasionTagText: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.text.primary,
  },
});

export default OutfitDetailsScreen;