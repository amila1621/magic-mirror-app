import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from 'react-native';
import { useAIAnalysis } from '../hooks/useAIAnalysis';
import { aiAnalysisCache } from '../utils/aiAnalysisCache';
import { COLORS } from '../constants/colors';
import { useTheme } from '../utils/ThemeContext';
import { Card, Button, Loading } from '../design-system';
import OptimizedImage from './OptimizedImage';

const AIAnalysisView = ({ imageUri, analysisType = 'outfit', onAnalysisComplete }) => {
  const { theme } = useTheme();
  const [showCacheInfo, setShowCacheInfo] = useState(false);
  const [cacheStats, setCacheStats] = useState(null);

  const {
    data,
    loading,
    error,
    fromCache,
    retry,
    refresh
  } = useAIAnalysis(imageUri, analysisType, {
    onSuccess: (result, cached) => {
      onAnalysisComplete?.(result, cached);
    },
    onError: (error) => {
      console.error('AI Analysis error:', error);
    }
  });

  useEffect(() => {
    if (showCacheInfo) {
      loadCacheStats();
    }
  }, [showCacheInfo]);

  const loadCacheStats = async () => {
    try {
      const stats = await aiAnalysisCache.getCacheStats();
      setCacheStats(stats);
    } catch (error) {
      console.error('Error loading cache stats:', error);
    }
  };

  const handleClearCache = async () => {
    Alert.alert(
      'Clear Cache',
      'Are you sure you want to clear all AI analysis cache? This will remove all cached results.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: async () => {
            try {
              await aiAnalysisCache.clearAllCache();
              Alert.alert('Success', 'AI analysis cache cleared successfully');
              loadCacheStats();
            } catch (error) {
              Alert.alert('Error', 'Failed to clear cache');
            }
          }
        }
      ]
    );
  };

  const renderAnalysisResult = () => {
    if (!data) return null;

    switch (analysisType) {
      case 'outfit':
        return renderOutfitAnalysis();
      case 'style':
        return renderStyleAnalysis();
      case 'color':
        return renderColorAnalysis();
      default:
        return renderGenericAnalysis();
    }
  };

  const renderOutfitAnalysis = () => {
    // Check if we have enhanced Python backend data
    const hasEnhanced = data.enhanced && Object.keys(data.enhanced).length > 0;
    const analysisData = hasEnhanced ? data.enhanced : data;
    
    return (
      <Card style={styles.analysisCard}>
        <Text style={styles.analysisTitle}>AI Fashion Analysis</Text>
        
        {/* Overall Scores from Python Backend */}
        {hasEnhanced && (
          <View style={styles.overallScoresContainer}>
            <View style={styles.scoreItem}>
              <Text style={styles.scoreValue}>{Math.round(analysisData.overallRating * 100)}%</Text>
              <Text style={styles.scoreLabel}>Overall Rating</Text>
            </View>
            <View style={styles.scoreItem}>
              <Text style={styles.scoreValue}>{Math.round(analysisData.confidenceScore * 100)}%</Text>
              <Text style={styles.scoreLabel}>AI Confidence</Text>
            </View>
          </View>
        )}
        
        {/* Enhanced Style Assessment */}
        {hasEnhanced && analysisData.styleAssessment && Object.keys(analysisData.styleAssessment).length > 0 && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Style Assessment</Text>
            
            {analysisData.styleAssessment.primary_style && (
              <Text style={[styles.primaryStyle, { color: theme.primary }]}>{analysisData.styleAssessment.primary_style}</Text>
            )}
            
            {analysisData.styleAssessment.style_confidence && (
              <View style={styles.ratingContainer}>
                <Text style={styles.ratingLabel}>Style Confidence</Text>
                <View style={styles.ratingBar}>
                  <View 
                    style={[
                      styles.ratingFill,
                      { width: `${analysisData.styleAssessment.style_confidence * 100}%`, backgroundColor: theme.primary }
                    ]}
                  />
                </View>
                <Text style={styles.ratingText}>
                  {Math.round(analysisData.styleAssessment.style_confidence * 100)}%
                </Text>
              </View>
            )}
            
            {analysisData.styleAssessment.style_notes && (
              <Text style={styles.sectionContent}>
                {analysisData.styleAssessment.style_notes}
              </Text>
            )}
          </View>
        )}
        
        {/* Enhanced Color Analysis */}
        {hasEnhanced && analysisData.colorAnalysis && Object.keys(analysisData.colorAnalysis).length > 0 && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Color Analysis</Text>
            
            <View style={styles.colorSection}>
              {analysisData.colorAnalysis.primary_color && (
                <View style={styles.primaryColorContainer}>
                  <Text style={styles.colorSectionTitle}>Primary Color</Text>
                  <View style={styles.colorItem}>
                    <View
                      style={[
                        styles.colorSwatch,
                        { backgroundColor: analysisData.colorAnalysis.primary_color.hex || analysisData.colorAnalysis.primary_color.name }
                      ]}
                    />
                    <Text style={styles.colorName}>
                      {analysisData.colorAnalysis.primary_color.name}
                    </Text>
                  </View>
                </View>
              )}
              
              {analysisData.colorAnalysis.accent_colors && analysisData.colorAnalysis.accent_colors.length > 0 && (
                <View style={styles.accentColorsContainer}>
                  <Text style={styles.colorSectionTitle}>Accent Colors</Text>
                  <View style={styles.colorContainer}>
                    {analysisData.colorAnalysis.accent_colors.map((color, index) => (
                      <View key={index} style={styles.colorItem}>
                        <View
                          style={[
                            styles.colorSwatch,
                            { backgroundColor: color.hex || color.name }
                          ]}
                        />
                        <Text style={styles.colorName}>{color.name}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}
            </View>
            
            {analysisData.colorAnalysis.color_harmony && (
              <View style={styles.ratingContainer}>
                <Text style={styles.ratingLabel}>Color Harmony</Text>
                <View style={styles.ratingBar}>
                  <View 
                    style={[
                      styles.ratingFill,
                      { width: `${analysisData.colorAnalysis.color_harmony * 100}%`, backgroundColor: '#FF5722' }
                    ]}
                  />
                </View>
                <Text style={styles.ratingText}>
                  {Math.round(analysisData.colorAnalysis.color_harmony * 100)}%
                </Text>
              </View>
            )}
            
            {analysisData.colorAnalysis.color_notes && (
              <Text style={styles.sectionContent}>
                {analysisData.colorAnalysis.color_notes}
              </Text>
            )}
          </View>
        )}
        
        {/* Enhanced Fit Analysis */}
        {hasEnhanced && analysisData.fitAnalysis && Object.keys(analysisData.fitAnalysis).length > 0 && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Fit & Silhouette</Text>
            
            {analysisData.fitAnalysis.silhouette && (
              <Text style={[styles.silhouette, { color: theme.text.secondary }]}>{analysisData.fitAnalysis.silhouette}</Text>
            )}
            
            {analysisData.fitAnalysis.fit_rating && (
              <View style={styles.ratingContainer}>
                <Text style={styles.ratingLabel}>Fit Quality</Text>
                <View style={styles.ratingBar}>
                  <View 
                    style={[
                      styles.ratingFill,
                      { width: `${analysisData.fitAnalysis.fit_rating * 100}%`, backgroundColor: '#00BCD4' }
                    ]}
                  />
                </View>
                <Text style={styles.ratingText}>
                  {Math.round(analysisData.fitAnalysis.fit_rating * 100)}%
                </Text>
              </View>
            )}
            
            {analysisData.fitAnalysis.fit_notes && (
              <Text style={styles.sectionContent}>
                {analysisData.fitAnalysis.fit_notes}
              </Text>
            )}
          </View>
        )}
        
        {/* Enhanced Occasion Analysis */}
        {hasEnhanced && analysisData.occasionAnalysis && Object.keys(analysisData.occasionAnalysis).length > 0 && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Occasion Suitability</Text>
            
            {analysisData.occasionAnalysis.formality_level && (
              <Text style={[styles.formalityLevel, { color: theme.text.secondary }]}>Formality: {analysisData.occasionAnalysis.formality_level}</Text>
            )}

            {analysisData.occasionAnalysis.season && (
              <Text style={[styles.season, { color: theme.text.secondary }]}>Season: {analysisData.occasionAnalysis.season}</Text>
            )}
            
            {analysisData.occasionAnalysis.suitable_occasions && (
              <View style={styles.occasionsContainer}>
                <Text style={styles.occasionsTitle}>Perfect For:</Text>
                <View style={styles.occasionTags}>
                  {analysisData.occasionAnalysis.suitable_occasions.map((occasion, index) => (
                    <View key={index} style={styles.occasionTag}>
                      <Text style={styles.occasionTagText}>{occasion}</Text>
                    </View>
                  ))}
                </View>
              </View>
            )}
            
            {analysisData.occasionAnalysis.appropriateness_rating && (
              <View style={styles.ratingContainer}>
                <Text style={styles.ratingLabel}>Appropriateness</Text>
                <View style={styles.ratingBar}>
                  <View 
                    style={[
                      styles.ratingFill,
                      { width: `${analysisData.occasionAnalysis.appropriateness_rating * 100}%`, backgroundColor: '#607D8B' }
                    ]}
                  />
                </View>
                <Text style={styles.ratingText}>
                  {Math.round(analysisData.occasionAnalysis.appropriateness_rating * 100)}%
                </Text>
              </View>
            )}
          </View>
        )}
        
        {/* Enhanced Wardrobe Insights */}
        {hasEnhanced && analysisData.wardrobeInsights && analysisData.wardrobeInsights.length > 0 && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Wardrobe Breakdown</Text>
            
            {analysisData.wardrobeInsights.map((item, index) => (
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
            ))}
          </View>
        )}
        
        {/* Enhanced Suggestions */}
        {hasEnhanced && analysisData.suggestions && analysisData.suggestions.length > 0 && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Style Suggestions</Text>
            
            {analysisData.suggestions.map((suggestion, index) => {
              const getPriorityColor = (priority) => {
                switch (priority?.toLowerCase()) {
                  case 'high': return '#F44336';
                  case 'medium': return '#FF9800';
                  case 'low': return '#4CAF50';
                  default: return '#2196F3';
                }
              };

              return (
                <View key={index} style={styles.enhancedSuggestionItem}>
                  <View style={[styles.priorityIndicator, { 
                    backgroundColor: getPriorityColor(suggestion.priority) 
                  }]} />
                  <View style={styles.suggestionContent}>
                    <Text style={styles.suggestionCategory}>{suggestion.category}</Text>
                    <Text style={styles.suggestionText}>{suggestion.suggestion}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        )}
        
        {/* Fallback to legacy data structure if enhanced data is not available */}
        {!hasEnhanced && (
          <>
        {/* Overall Appeal & Confidence */}
        {data.overall_appeal && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Overall Appeal</Text>
            
            {data.overall_appeal.confidence_rating && (
              <View style={styles.ratingContainer}>
                <Text style={styles.ratingLabel}>Confidence Rating</Text>
                <View style={styles.ratingBar}>
                  <View 
                    style={[
                      styles.ratingFill,
                      { width: `${data.overall_appeal.confidence_rating * 100}%` }
                    ]}
                  />
                </View>
                <Text style={styles.ratingText}>
                  {Math.round(data.overall_appeal.confidence_rating * 100)}%
                </Text>
              </View>
            )}
            
            {data.overall_appeal.flattering_assessment && (
              <Text style={styles.sectionContent}>
                {data.overall_appeal.flattering_assessment}
              </Text>
            )}
            
            {data.overall_appeal.standout_positives && (
              <View style={styles.positivesContainer}>
                <Text style={styles.positivesTitle}>What Works Great:</Text>
                {data.overall_appeal.standout_positives.map((positive, index) => (
                  <Text key={index} style={styles.positiveText}>
                    ✓ {positive}
                  </Text>
                ))}
              </View>
            )}
          </View>
        )}

        {/* Body Flattering Analysis */}
        {data.body_flattering && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Body Flattering</Text>
            
            {data.body_flattering.silhouette_rating && (
              <View style={styles.ratingContainer}>
                <Text style={styles.ratingLabel}>Silhouette Rating</Text>
                <View style={styles.ratingBar}>
                  <View 
                    style={[
                      styles.ratingFill,
                      { width: `${data.body_flattering.silhouette_rating * 100}%` }
                    ]}
                  />
                </View>
                <Text style={styles.ratingText}>
                  {Math.round(data.body_flattering.silhouette_rating * 100)}%
                </Text>
              </View>
            )}
            
            {data.body_flattering.proportions_assessment && (
              <Text style={styles.sectionContent}>
                {data.body_flattering.proportions_assessment}
              </Text>
            )}
            
            {data.body_flattering.enhances_features && (
              <View style={styles.featuresContainer}>
                <Text style={styles.featuresTitle}>Enhances:</Text>
                {data.body_flattering.enhances_features.map((feature, index) => (
                  <Text key={index} style={styles.featureText}>
                    • {feature}
                  </Text>
                ))}
              </View>
            )}
          </View>
        )}

        {/* Enhanced Colors */}
        {data.colors && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Colors</Text>
            
            <View style={styles.colorContainer}>
              {data.colors.primary && (
                <View style={styles.colorItem}>
                  <View
                    style={[
                      styles.colorSwatch,
                      { backgroundColor: data.colors.primary.hex || data.colors.primary.name || data.colors.primary }
                    ]}
                  />
                  <Text style={styles.colorName}>
                    {data.colors.primary.name || data.colors.primary}
                  </Text>
                  <Text style={styles.colorLabel}>Primary</Text>
                </View>
              )}
              
              {data.colors.secondary && data.colors.secondary.map((color, index) => (
                <View key={index} style={styles.colorItem}>
                  <View
                    style={[
                      styles.colorSwatch,
                      { backgroundColor: color.hex || color.name || color }
                    ]}
                  />
                  <Text style={styles.colorName}>
                    {color.name || color}
                  </Text>
                  <Text style={styles.colorLabel}>Secondary</Text>
                </View>
              ))}
            </View>
            
            {data.colors.harmony_rating && (
              <View style={styles.ratingContainer}>
                <Text style={styles.ratingLabel}>Color Harmony</Text>
                <View style={styles.ratingBar}>
                  <View 
                    style={[
                      styles.ratingFill,
                      { width: `${data.colors.harmony_rating * 100}%` }
                    ]}
                  />
                </View>
                <Text style={styles.ratingText}>
                  {Math.round(data.colors.harmony_rating * 100)}%
                </Text>
              </View>
            )}
            
            {data.colors.color_confidence && (
              <Text style={styles.sectionContent}>
                {data.colors.color_confidence}
              </Text>
            )}
          </View>
        )}

        {/* Style & Personality */}
        {(data.style || data.style_personality) && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Style</Text>
            
            {data.style_personality?.style_category && (
              <Text style={[styles.styleCategory, { color: theme.primary }]}>
                {data.style_personality.style_category}
              </Text>
            )}
            
            {data.style_personality?.personality_expression && (
              <Text style={styles.sectionContent}>
                {data.style_personality.personality_expression}
              </Text>
            )}
            
            {data.style && typeof data.style === 'string' && (
              <Text style={styles.sectionContent}>{data.style}</Text>
            )}
          </View>
        )}

        {/* Occasion Appropriateness */}
        {data.occasion_appropriateness && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Occasion Suitability</Text>
            
            {data.occasion_appropriateness.appropriateness_rating && (
              <View style={styles.ratingContainer}>
                <Text style={styles.ratingLabel}>Appropriateness</Text>
                <View style={styles.ratingBar}>
                  <View 
                    style={[
                      styles.ratingFill,
                      { width: `${data.occasion_appropriateness.appropriateness_rating * 100}%` }
                    ]}
                  />
                </View>
                <Text style={styles.ratingText}>
                  {Math.round(data.occasion_appropriateness.appropriateness_rating * 100)}%
                </Text>
              </View>
            )}
            
            {data.occasion_appropriateness.suitable_occasions && (
              <View style={styles.occasionsContainer}>
                <Text style={styles.occasionsTitle}>Perfect For:</Text>
                <View style={styles.occasionTags}>
                  {data.occasion_appropriateness.suitable_occasions.map((occasion, index) => (
                    <View key={index} style={styles.occasionTag}>
                      <Text style={styles.occasionTagText}>{occasion}</Text>
                    </View>
                  ))}
                </View>
              </View>
            )}
            
            {data.occasion_appropriateness.context_notes && (
              <Text style={styles.sectionContent}>
                {data.occasion_appropriateness.context_notes}
              </Text>
            )}
          </View>
        )}

        {/* Enhanced Suggestions */}
        {data.suggestions && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Suggestions</Text>
            
            {Array.isArray(data.suggestions) ? (
              <View>
                {/* High Priority Suggestions */}
                {data.suggestions.filter(s => s.priority === 'high').length > 0 && (
                  <View style={styles.suggestionGroup}>
                    <Text style={styles.suggestionGroupTitle}>🔥 High Priority</Text>
                    {data.suggestions
                      .filter(s => s.priority === 'high')
                      .map((suggestion, index) => (
                        <View key={index} style={styles.suggestionItem}>
                          <Text style={styles.suggestionCategory}>
                            {suggestion.category?.replace(/_/g, ' ').toUpperCase()}
                          </Text>
                          <Text style={styles.suggestionText}>
                            {suggestion.text || suggestion}
                          </Text>
                        </View>
                      ))}
                  </View>
                )}
                
                {/* Medium Priority Suggestions */}
                {data.suggestions.filter(s => s.priority === 'medium').length > 0 && (
                  <View style={styles.suggestionGroup}>
                    <Text style={styles.suggestionGroupTitle}>💡 Additional Ideas</Text>
                    {data.suggestions
                      .filter(s => s.priority === 'medium')
                      .map((suggestion, index) => (
                        <View key={index} style={styles.suggestionItem}>
                          <Text style={styles.suggestionCategory}>
                            {suggestion.category?.replace(/_/g, ' ').toUpperCase()}
                          </Text>
                          <Text style={styles.suggestionText}>
                            {suggestion.text || suggestion}
                          </Text>
                        </View>
                      ))}
                  </View>
                )}
                
                {/* Other Suggestions */}
                {data.suggestions.filter(s => !s.priority || (s.priority !== 'high' && s.priority !== 'medium')).map((suggestion, index) => (
                  <Text key={index} style={styles.suggestionText}>
                    • {suggestion.text || suggestion}
                  </Text>
                ))}
              </View>
            ) : (
              <Text style={styles.sectionContent}>{data.suggestions}</Text>
            )}
          </View>
        )}

        {/* Legacy fields for backward compatibility */}
        {data.occasion && !data.occasion_appropriateness && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Occasion</Text>
            <Text style={styles.sectionContent}>{data.occasion}</Text>
          </View>
        )}

        {data.matchScore && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Match Score</Text>
            <Text style={styles.scoreText}>{data.matchScore}%</Text>
          </View>
        )}
          </>
        )}
      </Card>
    );
  };

  const renderStyleAnalysis = () => {
    return (
      <Card style={styles.analysisCard}>
        <Text style={styles.analysisTitle}>Style Analysis</Text>
        
        {data.primaryStyle && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Primary Style</Text>
            <Text style={styles.sectionContent}>{data.primaryStyle}</Text>
          </View>
        )}

        {data.styleConfidence && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Confidence</Text>
            <Text style={styles.scoreText}>{data.styleConfidence}%</Text>
          </View>
        )}

        {data.styleElements && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Style Elements</Text>
            {data.styleElements.map((element, index) => (
              <Text key={index} style={styles.suggestionText}>
                • {element}
              </Text>
            ))}
          </View>
        )}
      </Card>
    );
  };

  const renderColorAnalysis = () => {
    return (
      <Card style={styles.analysisCard}>
        <Text style={styles.analysisTitle}>Color Analysis</Text>
        
        {data.dominantColors && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Dominant Colors</Text>
            <View style={styles.colorContainer}>
              {data.dominantColors.map((color, index) => (
                <View key={index} style={styles.colorItem}>
                  <View
                    style={[styles.colorSwatch, { backgroundColor: color.hex }]}
                  />
                  <Text style={styles.colorName}>{color.name}</Text>
                  <Text style={styles.colorPercentage}>{color.percentage}%</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {data.colorHarmony && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Color Harmony</Text>
            <Text style={styles.sectionContent}>{data.colorHarmony}</Text>
          </View>
        )}

        {data.seasonalPalette && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Seasonal Palette</Text>
            <Text style={styles.sectionContent}>{data.seasonalPalette}</Text>
          </View>
        )}
      </Card>
    );
  };

  const renderGenericAnalysis = () => {
    return (
      <Card style={styles.analysisCard}>
        <Text style={styles.analysisTitle}>Analysis Result</Text>
        <Text style={styles.sectionContent}>
          {JSON.stringify(data, null, 2)}
        </Text>
      </Card>
    );
  };

  const renderCacheInfo = () => {
    if (!showCacheInfo) return null;

    return (
      <Card style={styles.cacheInfoCard}>
        <Text style={styles.cacheInfoTitle}>Cache Information</Text>
        
        <View style={styles.cacheInfoRow}>
          <Text style={styles.cacheInfoLabel}>Source:</Text>
          <Text style={[
            styles.cacheInfoValue,
            { color: fromCache ? COLORS.success : COLORS.primary }
          ]}>
            {fromCache ? 'Cache' : 'API'}
          </Text>
        </View>

        {cacheStats && (
          <>
            <View style={styles.cacheInfoRow}>
              <Text style={styles.cacheInfoLabel}>Total Entries:</Text>
              <Text style={styles.cacheInfoValue}>{cacheStats.totalEntries}</Text>
            </View>
            
            <View style={styles.cacheInfoRow}>
              <Text style={styles.cacheInfoLabel}>Valid Entries:</Text>
              <Text style={styles.cacheInfoValue}>{cacheStats.validEntries}</Text>
            </View>
            
            <View style={styles.cacheInfoRow}>
              <Text style={styles.cacheInfoLabel}>Memory Entries:</Text>
              <Text style={styles.cacheInfoValue}>{cacheStats.memoryEntries}</Text>
            </View>
            
            <View style={styles.cacheInfoRow}>
              <Text style={styles.cacheInfoLabel}>Cache Size:</Text>
              <Text style={styles.cacheInfoValue}>
                {Math.round(cacheStats.totalSize / 1024)} KB
              </Text>
            </View>
          </>
        )}

        <Button
          title="Clear Cache"
          variant="destructive"
          size="sm"
          onPress={handleClearCache}
          style={styles.clearCacheButton}
        />
      </Card>
    );
  };

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <Loading
          size="large"
          text={`Analyzing ${analysisType}...`}
          style={styles.loadingContainer}
        />
      </View>
    );
  }

  if (error) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <Card style={styles.errorCard}>
          <Text style={[styles.errorTitle, { color: theme.error }]}>Analysis Failed</Text>
          <Text style={[styles.errorMessage, { color: theme.text.secondary }]}>{error}</Text>
          <Button
            title="Retry"
            onPress={retry}
            style={styles.retryButton}
          />
        </Card>
      </View>
    );
  }

  return (
    <ScrollView style={[styles.container, { backgroundColor: theme.background }]}>
      {imageUri && (
        <OptimizedImage
          source={{ uri: imageUri }}
          style={styles.imagePreview}
          resizeMode="cover"
        />
      )}

      {renderAnalysisResult()}

      <View style={styles.actionButtons}>
        <Button
          title="Refresh"
          variant="outline"
          onPress={refresh}
          style={styles.actionButton}
        />
        
        <Button
          title={showCacheInfo ? 'Hide Cache Info' : 'Show Cache Info'}
          variant="ghost"
          onPress={() => setShowCacheInfo(!showCacheInfo)}
          style={styles.actionButton}
        />
      </View>

      {renderCacheInfo()}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 16,
  },
  imagePreview: {
    width: '100%',
    height: 200,
    marginBottom: 16,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  analysisCard: {
    marginBottom: 16,
  },
  analysisTitle: {
    fontSize: 15,
    fontWeight: '200',
    letterSpacing: 1,
    color: COLORS.text.primary,
    marginBottom: 16,
  },
  analysisSection: {
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2,
    color: COLORS.text.secondary,
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  sectionContent: {
    fontSize: 16,
    color: COLORS.text.primary,
    lineHeight: 24,
  },
  // NOTE: styles using COLORS.* remain for light mode; dark mode is handled via inline overrides on key containers
  colorContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  colorItem: {
    alignItems: 'center',
    minWidth: 80,
  },
  colorSwatch: {
    width: 32,
    height: 32,
    marginBottom: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border?.primary || '#E0E0E0',
  },
  colorName: {
    fontSize: 12,
    color: COLORS.text.secondary,
    textAlign: 'center',
  },
  colorPercentage: {
    fontSize: 10,
    color: COLORS.text.tertiary,
    textAlign: 'center',
  },
  suggestionText: {
    fontSize: 14,
    color: COLORS.text.primary,
    marginBottom: 4,
    lineHeight: 20,
  },
  scoreText: {
    fontSize: 24,
    fontWeight: 'bold',
    color: COLORS.success,
  },
  errorCard: {
    alignItems: 'center',
    padding: 24,
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.error,
    marginBottom: 8,
  },
  errorMessage: {
    fontSize: 14,
    color: COLORS.text.secondary,
    textAlign: 'center',
    marginBottom: 16,
  },
  retryButton: {
    marginTop: 8,
  },
  actionButtons: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  actionButton: {
    flex: 1,
  },
  cacheInfoCard: {
    backgroundColor: COLORS.gray[50],
    marginBottom: 16,
  },
  cacheInfoTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 12,
  },
  cacheInfoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  cacheInfoLabel: {
    fontSize: 14,
    color: COLORS.text.secondary,
  },
  cacheInfoValue: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text.primary,
  },
  clearCacheButton: {
    marginTop: 12,
  },
  // Enhanced analysis styles
  ratingContainer: {
    marginBottom: 12,
  },
  ratingLabel: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2,
    color: COLORS.text.secondary,
    marginBottom: 4,
    textTransform: 'uppercase',
  },
  ratingBar: {
    height: 2,
    backgroundColor: COLORS.gray?.[200] || '#E0E0E0',
    overflow: 'hidden',
    marginBottom: 4,
  },
  ratingFill: {
    height: '100%',
    backgroundColor: COLORS.success,
  },
  ratingText: {
    fontSize: 14,
    fontWeight: 'bold',
    color: COLORS.success,
    textAlign: 'right',
  },
  positivesContainer: {
    marginTop: 8,
    padding: 12,
    backgroundColor: COLORS.success + '10',
    borderLeftWidth: 2,
    borderLeftColor: COLORS.success,
  },
  positivesTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.success,
    marginBottom: 6,
    textTransform: 'uppercase',
  },
  positiveText: {
    fontSize: 14,
    color: COLORS.success,
    marginBottom: 2,
    lineHeight: 20,
  },
  featuresContainer: {
    marginTop: 8,
    padding: 12,
    backgroundColor: COLORS.primary + '10',
  },
  featuresTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
    marginBottom: 6,
    textTransform: 'uppercase',
  },
  featureText: {
    fontSize: 14,
    color: COLORS.text.primary,
    marginBottom: 2,
    lineHeight: 20,
  },
  colorLabel: {
    fontSize: 10,
    color: COLORS.text.tertiary,
    textAlign: 'center',
    textTransform: 'uppercase',
    fontWeight: '600',
  },
  styleCategory: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 8,
    textAlign: 'center',
  },
  occasionsContainer: {
    marginTop: 8,
  },
  occasionsTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.text.secondary,
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  occasionTags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  occasionTag: {
    backgroundColor: COLORS.gray?.[100] || '#F5F5F5',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.gray?.[200] || '#E0E0E0',
  },
  occasionTagText: {
    fontSize: 12,
    color: COLORS.text.secondary,
    fontWeight: '500',
  },
  suggestionGroup: {
    marginBottom: 16,
  },
  suggestionGroupTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 8,
  },
  suggestionItem: {
    marginBottom: 12,
    padding: 12,
    backgroundColor: COLORS.gray?.[50] || '#FAFAFA',
    borderLeftWidth: 2,
    borderLeftColor: COLORS.primary,
  },
  suggestionCategory: {
    fontSize: 10,
    fontWeight: '600',
    color: COLORS.primary,
    marginBottom: 4,
    letterSpacing: 0.5,
  },
  // Enhanced Python backend styles
  overallScoresContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    backgroundColor: COLORS.primary + '10',
    padding: 16,
    marginBottom: 20,
  },
  scoreItem: {
    alignItems: 'center',
  },
  scoreValue: {
    fontSize: 28,
    fontWeight: 'bold',
    color: COLORS.primary,
  },
  scoreLabel: {
    fontSize: 12,
    color: COLORS.text.secondary,
    marginTop: 4,
    textAlign: 'center',
  },
  primaryStyle: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 12,
    textTransform: 'capitalize',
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
    color: COLORS.text.primary,
    marginBottom: 8,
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
  wardrobeItem: {
    backgroundColor: COLORS.gray?.[50] || '#FAFAFA',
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
    color: COLORS.text.primary,
    textTransform: 'capitalize',
  },
  confidenceBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  confidenceText: {
    color: 'white',
    fontSize: 12,
    fontWeight: 'bold',
  },
  itemDetails: {
    fontSize: 14,
    color: COLORS.text.secondary,
    marginBottom: 4,
    textTransform: 'capitalize',
  },
  enhancedSuggestionItem: {
    flexDirection: 'row',
    backgroundColor: COLORS.gray?.[50] || '#FAFAFA',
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
});

export default AIAnalysisView;