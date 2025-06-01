import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, Dimensions, Modal, Animated } from 'react-native';
import { COLORS } from '../../constants/colors';
import { SCREENS } from '../../constants/routes';
import { 
  BackIcon, 
  HeartIcon, 
  ShareIcon,
  StarIcon,
  CheckIcon,
  TrendingUpIcon,
  ColorLensIcon,
  StyleIcon,
  MoreIcon,
  ArrowRightIcon
} from '../../utils/MaterialIcons';
import outfitApi from '../../api/outfitApi';
import { AppHeader } from '../../components';
import { useAuthStore } from '../../store/zustand';
import { transformOutfitData } from '../../utils/outfitDataTransformer';

const { width: screenWidth } = Dimensions.get('window');

const InsightsScreen = ({ route, navigation }) => {
  // Get the analysis results from navigation params with proper error handling
  const { analysisResults } = route.params || {};
  console.log('Analysis Results:', analysisResults);
  
  // Handle missing or incomplete data
  if (!analysisResults) {
    // Navigate back if no analysis data is provided
    useEffect(() => {
      Alert.alert(
        'No Analysis Data',
        'No outfit analysis data was found. Please try analyzing an outfit first.',
        [{ text: 'OK', onPress: () => navigation.goBack() }]
      );
    }, [navigation]);
    
    return null; // or a loading screen
  }
  
  // Transform the analysis results to a consistent format
  const transformedData = transformOutfitData(analysisResults, { source: 'insights' });
  console.log('Transformed Analysis Results in InsightsScreen:', transformedData);
  
  if (!transformedData) {
    useEffect(() => {
      Alert.alert(
        'Invalid Data',
        'The outfit analysis data is invalid. Please try analyzing an outfit again.',
        [{ text: 'OK', onPress: () => navigation.goBack() }]
      );
    }, [navigation]);
    
    return null;
  }
  
  // Use the transformed data with safe fallbacks
  const safeAnalysisResults = transformedData;

  const [saving, setSaving] = useState(false);
  
  // State for expanded suggestion cards
  const [expandedCards, setExpandedCards] = useState(new Set());
  
  // Modal states for detailed views
  const [modals, setModals] = useState({
    colorDetails: false,
    styleDetails: false,
    suggestionsDetails: false,
    trendDetails: false,
  });
  
  // Selected data for modals
  const [selectedData, setSelectedData] = useState({
    color: null,
    style: null,
    suggestion: null,
    trend: null,
  });

  // Function to toggle expanded state of suggestion cards
  const toggleCardExpansion = (cardIndex) => {
    setExpandedCards(prev => {
      const newSet = new Set(prev);
      if (newSet.has(cardIndex)) {
        newSet.delete(cardIndex);
      } else {
        newSet.add(cardIndex);
      }
      return newSet;
    });
  };

  // Function to save outfit to lookbook
  const saveLookbook = async () => {
    setSaving(true);
    try {
      await outfitApi.saveToLookbook(safeAnalysisResults);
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

  // Function to navigate to outfit details screen
  const viewOutfitDetails = () => {
    if (safeAnalysisResults.id) {
      navigation.navigate(SCREENS.OUTFIT_DETAILS, {
        outfitId: safeAnalysisResults.id,
        outfit: safeAnalysisResults // Pass the full data
      });
    } else {
      Alert.alert('Notice', 'Outfit details are not available for this analysis.');
    }
  };

  // Modal control functions
  const openModal = (type, data = null) => {
    setSelectedData(prev => ({ ...prev, [type]: data }));
    setModals(prev => ({ ...prev, [`${type}Details`]: true }));
  };

  const closeModal = (type) => {
    setModals(prev => ({ ...prev, [`${type}Details`]: false }));
    setSelectedData(prev => ({ ...prev, [type]: null }));
  };

  // Enhanced SVG-like graphics components
  const renderProgressRing = (percentage, size = 80, strokeWidth = 8, color = COLORS.primary) => {
    const radius = (size - strokeWidth) / 2;
    const circumference = radius * 2 * Math.PI;
    const strokeDashoffset = circumference - (percentage / 100) * circumference;
    
    return (
      <View style={[styles.progressRing, { width: size, height: size }]}>
        <View style={[styles.progressRingBackground, { 
          width: size, 
          height: size, 
          borderRadius: size / 2,
          borderWidth: strokeWidth,
          borderColor: `${color}20`
        }]} />
        <View style={[styles.progressRingFill, { 
          width: size, 
          height: size, 
          borderRadius: size / 2,
          borderWidth: strokeWidth,
          borderColor: color,
          transform: [{ rotate: '-90deg' }]
        }]} />
        <View style={styles.progressRingCenter}>
          <Text style={[styles.progressRingText, { color }]}>{Math.round(percentage)}%</Text>
        </View>
      </View>
    );
  };

  const renderGraphicIcon = (type, color = COLORS.primary) => {
    const iconConfigs = {
      style: { icon: StyleIcon, background: `${color}15`, border: `${color}30` },
      color: { icon: ColorLensIcon, background: `${COLORS.mint}15`, border: `${COLORS.mint}30` },
      trend: { icon: TrendingUpIcon, background: `${COLORS.accent}15`, border: `${COLORS.accent}30` },
      suggestion: { icon: CheckIcon, background: `${COLORS.success}15`, border: `${COLORS.success}30` },
    };
    
    const config = iconConfigs[type] || iconConfigs.style;
    const IconComponent = config.icon;
    
    return (
      <View style={[styles.graphicIconContainer, { 
        backgroundColor: config.background,
        borderColor: config.border,
      }]}>
        <IconComponent size={28} color={color} />
        <View style={[styles.graphicIconGlow, { backgroundColor: `${color}10` }]} />
      </View>
    );
  };

  // Helper function to render harmony score with circular progress
  const renderHarmonyScore = (score) => {
    const percentage = score * 100;
    
    return (
      <TouchableOpacity 
        style={styles.circularScoreContainer}
        onPress={() => openModal('color', { score, percentage, description: 'Color harmony measures how well your outfit colors work together' })}
      >
        {renderProgressRing(percentage, 100, 10, COLORS.primary)}
        <Text style={styles.circularScoreLabel}>Tap for details</Text>
      </TouchableOpacity>
    );
  };

  // Enhanced harmony score rendering with better accuracy and design
  const renderEnhancedHarmonyScore = (score) => {
    const percentage = Math.round(score * 100);
    const size = 120;
    const strokeWidth = 12;
    const radius = (size - strokeWidth) / 2;
    const circumference = radius * 2 * Math.PI;
    const strokeDashoffset = circumference - (percentage / 100) * circumference;
    
    // Dynamic color based on score
    const getScoreColor = (score) => {
      if (score >= 0.8) return COLORS.success;
      if (score >= 0.6) return COLORS.mint;
      if (score >= 0.4) return COLORS.warning;
      return COLORS.error;
    };
    
    const scoreColor = getScoreColor(score);
    
    return (
      <View style={styles.enhancedProgressContainer}>
        <View style={[styles.enhancedProgressRing, { width: size, height: size }]}>
          {/* Background circle */}
          <View style={[styles.enhancedProgressBackground, { 
            width: size, 
            height: size, 
            borderRadius: size / 2,
            borderWidth: strokeWidth,
            borderColor: `${scoreColor}15`
          }]} />
          
          {/* Progress circle */}
          <View style={[styles.enhancedProgressFill, { 
            width: size, 
            height: size, 
            borderRadius: size / 2,
            borderWidth: strokeWidth,
            borderColor: scoreColor,
            borderTopColor: 'transparent',
            borderRightColor: percentage < 25 ? 'transparent' : scoreColor,
            borderBottomColor: percentage < 50 ? 'transparent' : scoreColor,
            borderLeftColor: percentage < 75 ? 'transparent' : scoreColor,
            transform: [{ rotate: `${(percentage / 100) * 360 - 90}deg` }]
          }]} />
          
          {/* Center content */}
          <View style={styles.enhancedProgressCenter}>
            <Text style={[styles.enhancedProgressPercentage, { color: scoreColor }]}>
              {percentage}%
            </Text>
            <Text style={styles.enhancedProgressLabel}>Harmony</Text>
          </View>
          
          {/* Glow effect */}
          <View style={[styles.progressGlow, { 
            backgroundColor: `${scoreColor}20`,
            width: size + 10,
            height: size + 10,
            borderRadius: (size + 10) / 2
          }]} />
        </View>
      </View>
    );
  };

  // Enhanced color chip rendering with better visual hierarchy
  const renderEnhancedColorChip = (color, index, isPrimary = false) => {
    return (
      <TouchableOpacity 
        key={index} 
        style={[styles.enhancedColorChip, isPrimary && styles.primaryEnhancedChip]}
        onPress={() => openModal('color', { 
          color, 
          isPrimary, 
          description: `${color} ${isPrimary ? 'dominates' : 'accents'} your outfit palette` 
        })}
      >
        <View style={styles.enhancedColorChipWrapper}>
          <View 
            style={[
              styles.enhancedColorChipCircle, 
              { backgroundColor: color.toLowerCase() },
              isPrimary && styles.primaryEnhancedSize
            ]} 
          />
          {isPrimary && (
            <View style={[styles.enhancedColorChipGlow, { 
              backgroundColor: `${color.toLowerCase()}30`
            }]} />
          )}
          <View style={styles.enhancedColorChipBorder} />
        </View>
        <Text style={[styles.enhancedColorChipLabel, isPrimary && styles.primaryEnhancedLabel]}>
          {color}
        </Text>
        {isPrimary && <Text style={styles.primaryEnhancedSubtext}>Dominant</Text>}
      </TouchableOpacity>
    );
  };

  // Enhanced suggestion card with improved UX design
  const renderEnhancedSuggestionCard = (suggestion, index) => {
    const suggestionText = typeof suggestion === 'object' ? suggestion.text || String(suggestion) : suggestion;
    const isExpanded = expandedCards.has(index);
    
    // Extract key action words for better categorization
    const getSuggestionCategory = (text) => {
      const lowerText = text.toLowerCase();
      if (lowerText.includes('color') || lowerText.includes('shade')) return { icon: '🎨', label: 'Color', color: COLORS.mint };
      if (lowerText.includes('fit') || lowerText.includes('size')) return { icon: '📏', label: 'Fit', color: COLORS.warning };
      if (lowerText.includes('accessory') || lowerText.includes('jewelry')) return { icon: '💎', label: 'Accessories', color: COLORS.accent };
      if (lowerText.includes('style') || lowerText.includes('look')) return { icon: '✨', label: 'Style', color: COLORS.primary };
      return { icon: '💡', label: 'General', color: COLORS.success };
    };

    // Split long text into digestible parts
    const getPreviewText = (text) => {
      const words = text.split(' ');
      if (words.length <= 12) return text;
      return words.slice(0, 12).join(' ') + '...';
    };

    const category = getSuggestionCategory(suggestionText);
    const previewText = getPreviewText(suggestionText);
    const hasMoreText = suggestionText.length > previewText.length;
    const displayText = isExpanded ? suggestionText : previewText;

    return (
      <TouchableOpacity 
        key={index} 
        style={styles.enhancedSuggestionCard}
        onPress={() => openModal('suggestion', { 
          suggestion: suggestionText,
          index: index + 1,
          category: category.label,
          description: 'Tap to see detailed explanation and styling tips'
        })}
      >
        {/* Priority Indicator */}
        <View style={[styles.suggestionPriorityIndicator, { backgroundColor: category.color }]}>
          <Text style={styles.suggestionPriorityText}>{index + 1}</Text>
        </View>
        
        {/* Card Content */}
        <View style={styles.enhancedSuggestionContent}>
          {/* Category Header */}
          <View style={styles.suggestionCategoryHeader}>
            <View style={[styles.suggestionCategoryIcon, { backgroundColor: `${category.color}15` }]}>
              <Text style={styles.suggestionCategoryEmoji}>{category.icon}</Text>
            </View>
            <Text style={[styles.suggestionCategoryLabel, { color: category.color }]}>
              {category.label}
            </Text>
            <View style={styles.suggestionDifficultyBadge}>
              <Text style={styles.suggestionDifficultyText}>Easy</Text>
            </View>
          </View>
          
          {/* Main Content */}
          <View style={styles.suggestionMainContent}>
            <Text style={styles.enhancedSuggestionText}>
              {displayText}
            </Text>
            
            {hasMoreText && (
              <TouchableOpacity 
                style={styles.readMoreButton}
                onPress={(e) => {
                  e.stopPropagation(); // Prevent triggering the card's onPress
                  toggleCardExpansion(index);
                }}
              >
                <Text style={styles.readMoreText}>
                  {isExpanded ? 'Read less' : 'Read more'}
                </Text>
                <ArrowRightIcon 
                  size={12} 
                  color={COLORS.primary} 
                  style={isExpanded ? { transform: [{ rotate: '90deg' }] } : {}}
                />
              </TouchableOpacity>
            )}
          </View>
          
          {/* Action Footer */}
          <View style={styles.suggestionActionFooter}>
            <View style={styles.suggestionImpactIndicator}>
              <View style={styles.impactDots}>
                <View style={[styles.impactDot, styles.impactDotActive]} />
                <View style={[styles.impactDot, styles.impactDotActive]} />
                <View style={[styles.impactDot, index < 2 ? styles.impactDotActive : styles.impactDotInactive]} />
              </View>
              <Text style={styles.impactLabel}>Impact</Text>
            </View>
            
            <TouchableOpacity style={styles.tryItButton}>
              <Text style={styles.tryItButtonText}>Try it</Text>
            </TouchableOpacity>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  // Helper function to render color chips with enhanced design
  const renderColorChip = (color, index, isPrimary = false) => {
    return (
      <TouchableOpacity 
        key={index} 
        style={[styles.enhancedColorChip, isPrimary && styles.primaryColorChip]}
        onPress={() => openModal('color', { color, isPrimary, description: `${color} adds ${isPrimary ? 'dominance' : 'accent'} to your outfit` })}
      >
        <View style={styles.colorChipWrapper}>
          <View 
            style={[
              styles.colorChipCircle, 
              { backgroundColor: color.toLowerCase() },
              isPrimary && styles.primaryColorSize
            ]} 
          />
          {isPrimary && <View style={styles.colorChipGlow} />}
        </View>
        <Text style={[styles.colorChipLabel, isPrimary && styles.primaryColorLabel]}>{color}</Text>
        {isPrimary && <Text style={styles.primaryColorSubtext}>Primary</Text>}
      </TouchableOpacity>
    );
  };

  // Helper function to render trend match with visual bar
  const renderTrendMatch = (trend, index) => {
    const matchPercentage = trend.match * 100;
    return (
      <TouchableOpacity 
        key={index} 
        style={styles.trendCard}
        onPress={() => openModal('trend', { 
          trend, 
          matchPercentage,
          description: `This trend matches ${Math.round(matchPercentage)}% with your current style`
        })}
      >
        <View style={styles.trendCardHeader}>
          <View style={styles.trendIconContainer}>
            <TrendingUpIcon size={20} color={COLORS.accent} />
          </View>
          <View style={styles.trendInfo}>
            <Text style={styles.trendTitle}>{trend.name.replace(/_/g, ' ')}</Text>
            {trend.seasonality && (
              <Text style={styles.trendSeason}>{trend.seasonality}</Text>
            )}
          </View>
          <View style={styles.trendScore}>
            <View style={styles.trendScoreCircle}>
              <Text style={styles.trendPercentage}>{Math.round(matchPercentage)}%</Text>
            </View>
          </View>
        </View>
        <View style={styles.trendProgressContainer}>
          <View style={styles.trendProgressBar}>
            <View 
              style={[
                styles.trendProgressFill, 
                { width: `${matchPercentage}%` }
              ]} 
            />
          </View>
        </View>
        <View style={styles.trendCardFooter}>
          <Text style={styles.trendCardHint}>Tap to explore</Text>
          <ArrowRightIcon size={16} color={COLORS.text.secondary} />
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
     <AppHeader
       title="Outfit Analysis"
       onBackPress={() => navigation.goBack()}
     />
  
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Header Statistics */}
          <View style={styles.statsContainer}>
            <TouchableOpacity 
              style={styles.statCard}
              onPress={() => openModal('style', { 
                category: safeAnalysisResults.style.category,
                description: 'Your outfit falls into this style category based on AI analysis'
              })}
            >
              {renderGraphicIcon('style', COLORS.primary)}
              <Text style={styles.statValue}>
                {safeAnalysisResults.style.category.replace(/_/g, ' ')
            .split(' ')
            .map(word => word.charAt(0).toUpperCase() + word.slice(1))
            .join(' ')}
              </Text>
              <Text style={styles.statLabel}>Style</Text>
              {/* <View style={styles.tapIndicator}>
                <Text style={styles.tapText}>Tap to learn more</Text>
              </View> */}
          </TouchableOpacity>
          
          <TouchableOpacity 
            style={styles.statCard}
            onPress={() => openModal('color', { 
              harmony: safeAnalysisResults.colors.harmony_rating,
              description: 'Color harmony indicates how well your colors complement each other'
            })}
          >
            {renderGraphicIcon('color', COLORS.mint)}
            <Text style={styles.statValue}>
              {Math.round(safeAnalysisResults.colors.harmony_rating * 100)}%
            </Text>
            <Text style={styles.statLabel}>Color Harmony</Text>
            {/* <View style={styles.tapIndicator}>
              <Text style={styles.tapText}>Tap for details</Text>
            </View> */}
          </TouchableOpacity>
          
          <TouchableOpacity 
            style={styles.statCard}
            onPress={() => openModal('trend', { 
              count: safeAnalysisResults.trends.length,
              description: 'Number of current fashion trends your outfit aligns with'
            })}
          >
            {renderGraphicIcon('trend', COLORS.accent)}
            <Text style={styles.statValue}>
              {safeAnalysisResults.trends.length}
            </Text>
            <Text style={styles.statLabel}>Trend Matches</Text>
            {/* <View style={styles.tapIndicator}>
              <Text style={styles.tapText}>Explore trends</Text>
            </View> */}
          </TouchableOpacity>
        </View>

        {/* Fit Assessment Section */}
        {safeAnalysisResults.fit && (
          <View style={styles.infographicSection}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionIconContainer}>
                <CheckIcon size={20} color={COLORS.white} />
              </View>
              <Text style={styles.sectionTitle}>Fit Assessment</Text>
              <TouchableOpacity 
                style={styles.sectionExpandButton}
                onPress={() => openModal('style', { 
                  fit: safeAnalysisResults.fit,
                  description: 'Detailed fit analysis and recommendations'
                })}
              >
                <MoreIcon size={20} color={COLORS.text.secondary} />
              </TouchableOpacity>
            </View>
            
            <TouchableOpacity 
              style={styles.fitAssessmentCard}
              onPress={() => openModal('style', { 
                assessment: safeAnalysisResults.fit.overall_assessment,
                description: 'Overall fit quality assessment based on AI analysis'
              })}
            >
              <View style={styles.fitScoreContainer}>
                
                <View style={styles.fitAssessmentContent}>
                  <Text style={styles.fitAssessmentText}>
                    {safeAnalysisResults.fit.overall_assessment}
                  </Text>
                  {/* <View style={styles.fitCardHint}>
                    <Text style={styles.tapText}>Tap for analysis</Text>
                    <ArrowRightIcon size={12} color={COLORS.success} />
                  </View> */}
                </View>
              </View>
            </TouchableOpacity>
            
            {safeAnalysisResults.fit.details && safeAnalysisResults.fit.details.length > 0 && (
              <View style={styles.fitDetailsGrid}>
                {safeAnalysisResults.fit.details.map((detail, idx) => (
                  <TouchableOpacity 
                    key={idx} 
                    style={styles.fitDetailCard}
                    onPress={() => openModal('style', { 
                      fitDetail: detail,
                      description: 'Specific fit observation and recommendation'
                    })}
                  >
                    <View style={styles.fitDetailIcon}>
                     
                    </View>
                    <Text style={styles.fitDetailText}>{detail}</Text>
                    {/* <ArrowRightIcon size={12} color={COLORS.text.secondary} /> */}
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>
        )}
        
        {/* Style Profile Section */}
        <View style={styles.infographicSection}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionIconContainer}>
              <StyleIcon size={20} color={COLORS.white} />
            </View>
            <Text style={styles.sectionTitle}>Style Profile</Text>
            <TouchableOpacity 
              style={styles.sectionExpandButton}
              onPress={() => openModal('style', { 
                full: true,
                style: safeAnalysisResults.style,
                description: 'Complete style profile and characteristics analysis'
              })}
            >
              <MoreIcon size={20} color={COLORS.text.secondary} />
            </TouchableOpacity>
          </View>
          
          {/* Primary Style Card */}
          <TouchableOpacity 
            style={styles.styleAssessmentCard}
            onPress={() => openModal('style', { 
              category: safeAnalysisResults.style.category,
              description: 'Your primary style category based on outfit analysis'
            })}
          >
            <View style={styles.styleScoreContainer}>
              <View style={styles.styleScoreBadge}>
                <StyleIcon size={16} color={COLORS.white} />
              </View>
              <View style={styles.styleAssessmentContent}>
                <Text style={styles.styleAssessmentText}>
                  {safeAnalysisResults.style.category.replace(/_/g, ' ')}
                </Text>
                <Text style={styles.styleAssessmentSubtext}>Primary Style</Text>
                <View style={styles.styleCardHint}>
                  <Text style={styles.tapText}>Tap to explore</Text>
                  <ArrowRightIcon size={12} color={COLORS.primary} />
                </View>
              </View>
            </View>
          </TouchableOpacity>

          {/* Individual Style Attribute Cards */}
          <View style={styles.styleDetailsGrid}>
            {/* Color Harmony Card */}
            <TouchableOpacity 
              style={styles.styleDetailCard}
              onPress={() => openModal('color', { 
                harmony: safeAnalysisResults.colors.harmony_rating,
                description: 'Color harmony indicates how well your colors complement each other'
              })}
            >
              <View style={styles.styleDetailIcon}>
                <ColorLensIcon size={16} color={COLORS.mint} />
              </View>
              <View style={styles.styleDetailContent}>
                <Text style={styles.styleDetailLabel}>Color Harmony</Text>
                <Text style={styles.styleDetailValue}>
                  {Math.round(safeAnalysisResults.colors.harmony_rating * 100)}%
                </Text>
              </View>
              <ArrowRightIcon size={12} color={COLORS.text.secondary} />
            </TouchableOpacity>

            {/* Occasion Card */}
            <TouchableOpacity 
              style={styles.styleDetailCard}
              onPress={() => openModal('style', { 
                attribute: 'Occasion',
                value: safeAnalysisResults.style.occasion || safeAnalysisResults.occasion || 'Casual',
                description: 'Best suited occasions for this style'
              })}
            >
              <View style={styles.styleDetailIcon}>
                <CheckIcon size={16} color={COLORS.warning} />
              </View>
              <View style={styles.styleDetailContent}>
                <Text style={styles.styleDetailLabel}>Occasion</Text>
                <Text style={styles.styleDetailValue}>
                  {safeAnalysisResults.style.occasion || safeAnalysisResults.occasion || 'Casual'}
                </Text>
              </View>
              <ArrowRightIcon size={12} color={COLORS.text.secondary} />
            </TouchableOpacity>

            {/* Formality Card */}
            <TouchableOpacity 
              style={styles.styleDetailCard}
              onPress={() => openModal('style', { 
                attribute: 'Formality',
                value: safeAnalysisResults.style.formality || 'Casual',
                description: 'Formality level of your outfit style'
              })}
            >
              <View style={styles.styleDetailIcon}>
                <TrendingUpIcon size={16} color={COLORS.accent} />
              </View>
              <View style={styles.styleDetailContent}>
                <Text style={styles.styleDetailLabel}>Formality</Text>
                <Text style={styles.styleDetailValue}>
                  {safeAnalysisResults.style.formality || 'Casual'}
                </Text>
              </View>
              <ArrowRightIcon size={12} color={COLORS.text.secondary} />
            </TouchableOpacity>
          </View>
          
          {/* Style Elements */}
          {safeAnalysisResults.style.elements && safeAnalysisResults.style.elements.length > 0 && (
            <View style={styles.elementsSection}>
              <Text style={styles.subsectionTitle}>Key Elements</Text>
              <View style={styles.elementsGrid}>
                {safeAnalysisResults.style.elements.map((element, idx) => (
                  <TouchableOpacity 
                    key={idx} 
                    style={styles.elementTag}
                    onPress={() => openModal('style', { 
                      element: element,
                      description: `This element contributes to your ${safeAnalysisResults.style.category} style`
                    })}
                  >
                    <Text style={styles.elementText}>
                      {element.replace(/_/g, ' ')}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}
        </View>
        
        {/* Color Analysis Section */}
        <View style={styles.infographicSection}>
          <View style={styles.sectionHeader}>
            <View style={[styles.sectionIconContainer, { backgroundColor: COLORS.mint }]}>
              <ColorLensIcon size={20} color={COLORS.white} />
            </View>
            <Text style={styles.sectionTitle}>Color Analysis</Text>
            <TouchableOpacity 
              style={styles.sectionExpandButton}
              onPress={() => openModal('color', { 
                full: true,
                colors: safeAnalysisResults.colors,
                description: 'Complete color analysis and harmony breakdown'
              })}
            >
              <MoreIcon size={20} color={COLORS.text.secondary} />
            </TouchableOpacity>
          </View>
          
          {/* Color Harmony Assessment */}
          {safeAnalysisResults.colors.harmony_assessment && (
            <TouchableOpacity 
              style={styles.harmonyHighlight}
              onPress={() => openModal('color', { 
                assessment: safeAnalysisResults.colors.harmony_assessment,
                description: 'AI assessment of your color choices'
              })}
            >
              <View style={styles.harmonyHighlightHeader}>
                <Text style={styles.harmonyHighlightText}>
                  {safeAnalysisResults.colors.harmony_assessment}
                </Text>
                <ArrowRightIcon size={16} color={COLORS.primary} />
              </View>
            </TouchableOpacity>
          )}
          
          {/* Enhanced Color Harmony Score - Full Width */}
          <View style={styles.enhancedHarmonyContainer}>
            <TouchableOpacity 
              style={styles.harmonyScoreCardEnhanced}
              onPress={() => openModal('color', { 
                harmony: safeAnalysisResults.colors.harmony_rating,
                assessment: safeAnalysisResults.colors.harmony_assessment,
                description: 'Color harmony measures how well your outfit colors work together'
              })}
            >
              <View style={styles.harmonyScoreContent}>
                <View style={styles.harmonyScoreLeft}>
                  {renderEnhancedHarmonyScore(safeAnalysisResults.colors.harmony_rating)}
                </View>
                <View style={styles.harmonyScoreRight}>
                  <Text style={styles.harmonyScoreTitle}>Color Harmony</Text>
                  <Text style={styles.harmonyScoreDescription}>
                    {safeAnalysisResults.colors.harmony_rating >= 0.8 ? 'Excellent color coordination' :
                     safeAnalysisResults.colors.harmony_rating >= 0.6 ? 'Good color balance' :
                     safeAnalysisResults.colors.harmony_rating >= 0.4 ? 'Moderate harmony' :
                     'Room for improvement'}
                  </Text>
                  <View style={styles.harmonyTapHint}>
                    <Text style={styles.tapText}>Tap for detailed analysis</Text>
                    <ArrowRightIcon size={12} color={COLORS.mint} />
                  </View>
                </View>
              </View>
            </TouchableOpacity>
          </View>
          
          {/* Color Palette - Separate Row */}
          <View style={styles.colorPaletteSection}>
            <TouchableOpacity 
              style={styles.paletteHeaderEnhanced}
              onPress={() => openModal('color', { 
                palette: safeAnalysisResults.colors.palette,
                colors: safeAnalysisResults.colors,
                description: 'Your outfit color palette analysis and color psychology'
              })}
            >
              <View style={styles.paletteHeaderContent}>
                <View style={styles.paletteHeaderLeft}>
                  <Text style={styles.paletteTitle}>Color Palette</Text>
                  {safeAnalysisResults.colors.palette && (
                    <Text style={styles.paletteSubtitle}>{safeAnalysisResults.colors.palette}</Text>
                  )}
                </View>
                <ArrowRightIcon size={16} color={COLORS.text.secondary} />
              </View>
            </TouchableOpacity>
            
            <View style={styles.enhancedColorSwatchContainer}>
              {/* Primary Color - Prominent Display */}
              <View style={styles.primaryColorSection}>
                <Text style={styles.colorSectionLabel}>Primary</Text>
                <View style={styles.primaryColorDisplay}>
                  {renderEnhancedColorChip(safeAnalysisResults.colors.primary, 0, true)}
                </View>
              </View>
              
              {/* Secondary Colors - Grid Layout */}
              {safeAnalysisResults.colors.secondary && safeAnalysisResults.colors.secondary.length > 0 && (
                <View style={styles.secondaryColorSection}>
                  <Text style={styles.colorSectionLabel}>Secondary Colors</Text>
                  <View style={styles.secondaryColorsEnhancedGrid}>
                    {safeAnalysisResults.colors.secondary.slice(0, 4).map((color, index) => 
                      renderEnhancedColorChip(color, index, false)
                    )}
                  </View>
                </View>
              )}
            </View>
          </View>
        </View>
        
        {/* Trend Match Section */}
        {safeAnalysisResults.trends && safeAnalysisResults.trends.length > 0 && (
          <View style={styles.infographicSection}>
            <View style={styles.sectionHeader}>
              <View style={[styles.sectionIconContainer, { backgroundColor: COLORS.accent }]}>
                <TrendingUpIcon size={20} color={COLORS.white} />
              </View>
              <Text style={styles.sectionTitle}>Trend Matches</Text>
            </View>
            
            <View style={styles.trendsContainer}>
              {safeAnalysisResults.trends.map((trend, idx) => renderTrendMatch(trend, idx))}
            </View>
          </View>
        )}
        
        {/* Enhanced Suggestions Section */}
        <View style={styles.infographicSection}>
          <View style={styles.sectionHeader}>
            <View style={[styles.sectionIconContainer, { backgroundColor: COLORS.success }]}>
              <CheckIcon size={20} color={COLORS.white} />
            </View>
            <Text style={styles.sectionTitle}>Style Suggestions</Text>
            <TouchableOpacity 
              style={styles.sectionExpandButton}
              onPress={() => openModal('suggestion', { 
                all: safeAnalysisResults.suggestions,
                description: 'Detailed styling recommendations based on your outfit analysis'
              })}
            >
              <MoreIcon size={20} color={COLORS.text.secondary} />
            </TouchableOpacity>
          </View>
          
          {/* Quick Tips Banner */}
          <View style={styles.quickTipsBanner}>
            <View style={styles.quickTipsIcon}>
              <Text style={styles.quickTipsEmoji}>💡</Text>
            </View>
            <View style={styles.quickTipsContent}>
              <Text style={styles.quickTipsTitle}>Quick Style Tips</Text>
              <Text style={styles.quickTipsSubtitle}>
                {safeAnalysisResults.suggestions?.length || 0} personalized recommendations
              </Text>
            </View>
            <View style={styles.quickTipsBadge}>
              <Text style={styles.quickTipsBadgeText}>AI</Text>
            </View>
          </View>
          
          {/* Enhanced Suggestions Grid */}
          <View style={styles.enhancedSuggestionsContainer}>
            {safeAnalysisResults.suggestions && safeAnalysisResults.suggestions.slice(0, 3).map((suggestion, index) => 
              renderEnhancedSuggestionCard(suggestion, index)
            )}
            
            {/* See All Suggestions Card */}
            {safeAnalysisResults.suggestions && safeAnalysisResults.suggestions.length > 3 && (
              <TouchableOpacity 
                style={styles.seeAllSuggestionsCard}
                onPress={() => openModal('suggestion', { 
                  all: safeAnalysisResults.suggestions,
                  description: 'View all styling suggestions with detailed explanations'
                })}
              >
                <View style={styles.seeAllSuggestionsContent}>
                  <View style={styles.seeAllSuggestionsLeft}>
                    <Text style={styles.seeAllSuggestionsTitle}>
                      View All Suggestions
                    </Text>
                    <Text style={styles.seeAllSuggestionsSubtitle}>
                      +{safeAnalysisResults.suggestions.length - 3} more personalized tips
                    </Text>
                  </View>
                  <View style={styles.seeAllSuggestionsRight}>
                    <View style={styles.seeAllSuggestionsIconContainer}>
                      <ArrowRightIcon size={18} color={COLORS.primary} />
                    </View>
                  </View>
                </View>
              </TouchableOpacity>
            )}
          </View>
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
          
          <TouchableOpacity 
            style={styles.detailsButton}
            onPress={viewOutfitDetails}
          >
            <MoreIcon size={18} color={COLORS.primary} style={styles.actionButtonIcon} />
            <Text style={styles.detailsButtonText}>View Full Details</Text>
          </TouchableOpacity>
          
          <TouchableOpacity style={styles.shareButton}>
            <ShareIcon size={18} color={COLORS.text.primary} style={styles.actionButtonIcon} />
            <Text style={styles.shareButtonText}>Share Results</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Modal Components for Detailed Views */}
      
      {/* Color Details Modal */}
      <Modal
        visible={modals.colorDetails}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => closeModal('color')}
      >
        <View style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <TouchableOpacity 
              style={styles.modalCloseButton}
              onPress={() => closeModal('color')}
            >
              <Text style={styles.modalCloseText}>Done</Text>
            </TouchableOpacity>
            <Text style={styles.modalTitle}>Color Analysis</Text>
            <View style={styles.modalHeaderSpacer} />
          </View>
          
          <ScrollView style={styles.modalContent}>
            {selectedData.color && (
              <View style={styles.modalDetailSection}>
                {/* Individual Color Display */}
                {selectedData.color.color && (
                  <View style={styles.modalColorDisplay}>
                    <View style={[styles.modalColorCircle, { backgroundColor: selectedData.color.color?.toLowerCase() }]} />
                    <Text style={styles.modalColorName}>{selectedData.color.color}</Text>
                    <Text style={styles.modalColorDescription}>{selectedData.color.description}</Text>
                  </View>
                )}
                
                {/* Complete Palette Display */}
                {selectedData.color.palette && (
                  <View style={styles.modalPaletteSection}>
                    <Text style={styles.modalSectionTitle}>Complete Color Palette</Text>
                    <View style={styles.modalPaletteDisplay}>
                      <Text style={styles.modalPaletteType}>{selectedData.color.palette}</Text>
                      <View style={styles.modalPaletteGrid}>
                        <View style={styles.modalPrimaryColorSection}>
                          <Text style={styles.modalPaletteLabel}>Primary</Text>
                          <View style={[styles.modalPaletteColor, { backgroundColor: safeAnalysisResults.colors.primary.toLowerCase() }]} />
                          <Text style={styles.modalPaletteColorName}>{safeAnalysisResults.colors.primary}</Text>
                        </View>
                        {safeAnalysisResults.colors.secondary && safeAnalysisResults.colors.secondary.length > 0 && (
                          <View style={styles.modalSecondaryColorsSection}>
                            <Text style={styles.modalPaletteLabel}>Secondary Colors</Text>
                            <View style={styles.modalSecondaryGrid}>
                              {safeAnalysisResults.colors.secondary.slice(0, 4).map((color, index) => (
                                <View key={index} style={styles.modalSecondaryColorItem}>
                                  <View style={[styles.modalSecondaryColor, { backgroundColor: color.toLowerCase() }]} />
                                  <Text style={styles.modalSecondaryColorName}>{color}</Text>
                                </View>
                              ))}
                            </View>
                          </View>
                        )}
                      </View>
                    </View>
                  </View>
                )}
                
                {/* Color Analysis Cards */}
                {/* <View style={styles.modalInfoCards}>
                  <View style={styles.modalInfoCard}>
                    <Text style={styles.modalInfoLabel}>Color Psychology</Text>
                    <Text style={styles.modalInfoText}>
                      {safeAnalysisResults.colors.primary === 'Navy Blue' ? 'Navy blue conveys trust, stability, and professionalism. Its a powerful color that suggests reliability and competence.' :
                       safeAnalysisResults.colors.primary === 'White' ? 'White represents purity, cleanliness, and simplicity. It creates a fresh, crisp appearance and pairs well with any color.' :
                       safeAnalysisResults.colors.primary === 'Black' ? 'Black symbolizes sophistication, elegance, and power. Its a versatile color that creates a timeless, chic appearance.' :
                       safeAnalysisResults.colors.primary === 'Gray' || safeAnalysisResults.colors.primary === 'Grey' ? 'Gray represents balance, neutrality, and practicality. Its a sophisticated choice that works well as a base color.' :
                       'This color adds personality and visual interest to your outfit while maintaining balance in your overall look.'}
                    </Text>
                  </View>
                  
                  <View style={styles.modalInfoCard}>
                    <Text style={styles.modalInfoLabel}>Styling Recommendations</Text>
                    <Text style={styles.modalInfoText}>
                      {selectedData.color.isPrimary ? 
                        `As your dominant color, ${safeAnalysisResults.colors.primary} should be the foundation of your outfit. Pair it with neutral or complementary accent colors to create depth and visual interest.` :
                        'This accent color works perfectly to add contrast and visual appeal. Use it strategically in accessories or smaller garment pieces to avoid overwhelming your primary color.'}
                    </Text>
                  </View>
                  
                  {safeAnalysisResults.colors.harmony_assessment && (
                    <View style={styles.modalInfoCard}>
                      <Text style={styles.modalInfoLabel}>AI Color Assessment</Text>
                      <Text style={styles.modalInfoText}>
                        {safeAnalysisResults.colors.harmony_assessment}
                      </Text>
                    </View>
                  )}
                  
                  <View style={styles.modalInfoCard}>
                    <Text style={styles.modalInfoLabel}>Seasonal Considerations</Text>
                    <Text style={styles.modalInfoText}>
                      {safeAnalysisResults.colors.primary === 'Navy Blue' ? 'Navy blue is a year-round color that works especially well in fall and winter, but can be styled for spring and summer with lighter accessories.' :
                       safeAnalysisResults.colors.primary === 'White' ? 'White is perfect for spring and summer, creating a fresh, cool appearance. In fall and winter, pair with warmer textures and layers.' :
                       'This color palette works well across seasons when paired with appropriate textures and layering pieces.'}
                    </Text>
                  </View>
                </View> */}
              </View>
            )}
            
            {/* Color Harmony Analysis */}
            {(selectedData.color?.harmony !== undefined || selectedData.color?.percentage) && (
              <View style={styles.modalDetailSection}>
                <Text style={styles.modalSectionTitle}>Color Harmony Analysis</Text>
                <View style={styles.modalHarmonyDisplay}>
                  {renderProgressRing(selectedData.color.percentage || (safeAnalysisResults.colors.harmony_rating * 100), 120, 12)}
                  <View style={styles.modalHarmonyInfo}>
                    <Text style={styles.modalHarmonyText}>
                      Your color choices have {(selectedData.color.percentage || (safeAnalysisResults.colors.harmony_rating * 100)) > 80 ? 'excellent' : 
                                                (selectedData.color.percentage || (safeAnalysisResults.colors.harmony_rating * 100)) > 60 ? 'good' : 'moderate'} harmony
                    </Text>
                    <Text style={styles.modalHarmonyDescription}>
                      {selectedData.color.description || safeAnalysisResults.colors.harmony_assessment || 'Colors work well together to create a cohesive and visually appealing outfit.'}
                    </Text>
                  </View>
                </View>
                
                {/* Harmony Improvement Tips */}
                {/* <View style={styles.modalHarmonyTips}>
                  <Text style={styles.modalInfoLabel}>Improvement Tips</Text>
                  <View style={styles.modalTipsList}>
                    <Text style={styles.modalTipItem}>
                      • Try adding a complementary accent color through accessories
                    </Text>
                    <Text style={styles.modalTipItem}>
                      • Consider varying the saturation levels for more visual depth
                    </Text>
                    <Text style={styles.modalTipItem}>
                      • Use the 60-30-10 rule: 60% dominant, 30% secondary, 10% accent
                    </Text>
                  </View>
                </View> */}
              </View>
            )}
          </ScrollView>
        </View>
      </Modal>

      {/* Style Details Modal */}
      <Modal
        visible={modals.styleDetails}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => closeModal('style')}
      >
        <View style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <TouchableOpacity 
              style={styles.modalCloseButton}
              onPress={() => closeModal('style')}
            >
              <Text style={styles.modalCloseText}>Done</Text>
            </TouchableOpacity>
            <Text style={styles.modalTitle}>Style Analysis</Text>
            <View style={styles.modalHeaderSpacer} />
          </View>
          
          <ScrollView style={styles.modalContent}>
            {selectedData.style && (
              <View style={styles.modalDetailSection}>
                {/* Style Category Display */}
                {selectedData.style.category && (
                  <View style={styles.modalStyleDisplay}>
                    <View style={styles.modalStyleIcon}>
                      <StyleIcon size={48} color={COLORS.primary} />
                    </View>
                    <Text style={styles.modalStyleName}>
                      {selectedData.style.category.replace(/_/g, ' ')}
                    </Text>
                    <Text style={styles.modalStyleDescription}>
                      {selectedData.style.description || 'Your primary style category based on outfit analysis'}
                    </Text>
                  </View>
                )}

                {/* Fit Assessment Section */}
                {selectedData.style.fit && (
                  <View style={styles.modalFitSection}>
                    <View style={styles.modalFitHeader}>
                      <View style={styles.modalFitIcon}>
                        <CheckIcon size={24} color={COLORS.white} />
                      </View>
                      <Text style={styles.modalFitTitle}>Fit Assessment</Text>
                    </View>
                    
                    {safeAnalysisResults.fit?.assessment && (
                      <Text style={styles.modalFitAssessment}>
                        {safeAnalysisResults.fit.assessment}
                      </Text>
                    )}
                    
                    {safeAnalysisResults.fit?.details && safeAnalysisResults.fit.details.length > 0 && (
                      <View style={styles.modalFitDetailsList}>
                        <Text style={styles.modalInfoLabel}>Fit Details</Text>
                        {safeAnalysisResults.fit.details.map((detail, index) => (
                          <View key={index} style={styles.modalFitDetailItem}>
                            <View style={styles.modalFitDetailDot} />
                            <Text style={styles.modalFitDetailText}>{detail}</Text>
                          </View>
                        ))}
                      </View>
                    )}
                  </View>
                )}

                {/* Style Characteristics */}
                <View style={styles.modalInfoCards}>
                  <View style={styles.modalInfoCard}>
                    <Text style={styles.modalInfoLabel}>Style Characteristics</Text>
                    <Text style={styles.modalInfoText}>
                      {safeAnalysisResults.style.category === 'Business_Casual' || safeAnalysisResults.style.category === 'Business Casual' ? 
                        'This professional style balances formality with comfort, featuring structured pieces that maintain a polished appearance while allowing for flexibility in daily activities.' :
                        safeAnalysisResults.style.category === 'Casual' ?
                        'A relaxed and comfortable style that emphasizes ease of movement and practical functionality while maintaining a put-together appearance.' :
                        safeAnalysisResults.style.category === 'Smart_Casual' || safeAnalysisResults.style.category === 'Smart Casual' ?
                        'This versatile style combines casual comfort with refined elements, perfect for situations that require a polished yet approachable look.' :
                        'Your style combines various elements to create a unique aesthetic that reflects your personal preferences and lifestyle needs.'}
                    </Text>
                  </View>
                  
                  {/* Style Elements */}
                  {safeAnalysisResults.style.elements && safeAnalysisResults.style.elements.length > 0 && (
                    <View style={styles.modalInfoCard}>
                      <Text style={styles.modalInfoLabel}>Key Style Elements</Text>
                      <View style={styles.modalStyleElementsGrid}>
                        {safeAnalysisResults.style.elements.map((element, index) => (
                          <View key={index} style={styles.modalStyleElementBadge}>
                            <Text style={styles.modalStyleElementText}>
                              {element.replace(/_/g, ' ')}
                            </Text>
                          </View>
                        ))}
                      </View>
                    </View>
                  )}

                  {/* Occasion and Formality */}
                  <View style={styles.modalInfoCard}>
                    <Text style={styles.modalInfoLabel}>Best Occasions</Text>
                    <Text style={styles.modalInfoText}>
                      {(safeAnalysisResults.style.occasion || safeAnalysisResults.occasion) && 
                        `Perfect for ${(safeAnalysisResults.style.occasion || safeAnalysisResults.occasion).replace(/_/g, ' ')} occasions. `}
                      {safeAnalysisResults.style.formality && 
                        `Formality level: ${safeAnalysisResults.style.formality}.`}
                      {(!safeAnalysisResults.style.occasion && !safeAnalysisResults.occasion) &&
                        'Versatile style suitable for various occasions and settings.'}
                    </Text>
                  </View>

                  {/* Style Recommendations */}
                  <View style={styles.modalInfoCard}>
                    <Text style={styles.modalInfoLabel}>Style Enhancement Tips</Text>
                    <Text style={styles.modalInfoText}>
                      {safeAnalysisResults.style.category === 'Business_Casual' || safeAnalysisResults.style.category === 'Business Casual' ?
                        'To enhance this style, focus on quality fabrics, proper fit, and subtle accessories. Consider adding a blazer or structured jacket for more formal occasions.' :
                        'Experiment with layering, textures, and accessories to add visual interest while maintaining the overall aesthetic. Focus on pieces that can be mixed and matched for versatility.'}
                    </Text>
                  </View>
                </View>
              </View>
            )}
          </ScrollView>
        </View>
      </Modal>

      {/* Enhanced Suggestions Details Modal */}
      <Modal
        visible={modals.suggestionsDetails}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => closeModal('suggestion')}
      >
        <View style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <TouchableOpacity 
              style={styles.modalCloseButton}
              onPress={() => closeModal('suggestion')}
            >
              <Text style={styles.modalCloseText}>Done</Text>
            </TouchableOpacity>
            <Text style={styles.modalTitle}>
              {selectedData.suggestion?.category ? `${selectedData.suggestion.category} Tips` : 'Style Suggestions'}
            </Text>
            <View style={styles.modalHeaderSpacer} />
          </View>
          
          <ScrollView style={styles.modalContent}>
            {selectedData.suggestion?.all ? (
              <View style={styles.modalDetailSection}>
                {/* Overview Card */}
                <View style={styles.modalSuggestionsOverview}>
                  <View style={styles.modalOverviewIcon}>
                    <Text style={styles.modalOverviewEmoji}>🎯</Text>
                  </View>
                  <View style={styles.modalOverviewContent}>
                    <Text style={styles.modalOverviewTitle}>
                      {selectedData.suggestion.all.length} Personalized Recommendations
                    </Text>
                    <Text style={styles.modalOverviewSubtitle}>
                      AI-powered styling tips based on your outfit analysis
                    </Text>
                  </View>
                </View>
                
                {/* Categorized Suggestions */}
                <Text style={styles.modalSectionTitle}>All Recommendations</Text>
                {selectedData.suggestion.all.map((suggestion, index) => {
                  const suggestionText = typeof suggestion === 'object' ? suggestion.text || String(suggestion) : suggestion;
                  const getSuggestionCategory = (text) => {
                    const lowerText = text.toLowerCase();
                    if (lowerText.includes('color') || lowerText.includes('shade')) return { icon: '🎨', label: 'Color', color: COLORS.mint };
                    if (lowerText.includes('fit') || lowerText.includes('size')) return { icon: '📏', label: 'Fit', color: COLORS.warning };
                    if (lowerText.includes('accessory') || lowerText.includes('jewelry')) return { icon: '💎', label: 'Accessories', color: COLORS.accent };
                    if (lowerText.includes('style') || lowerText.includes('look')) return { icon: '✨', label: 'Style', color: COLORS.primary };
                    return { icon: '💡', label: 'General', color: COLORS.success };
                  };
                  const category = getSuggestionCategory(suggestionText);
                  
                  return (
                    <View key={index} style={styles.modalEnhancedSuggestionCard}>
                      <View style={styles.modalSuggestionHeader}>
                        <View style={styles.modalSuggestionNumber}>
                          <Text style={styles.modalSuggestionNumberText}>{index + 1}</Text>
                        </View>
                        <View style={[styles.modalSuggestionCategoryBadge, { backgroundColor: `${category.color}15` }]}>
                          <Text style={styles.modalSuggestionCategoryEmoji}>{category.icon}</Text>
                          <Text style={[styles.modalSuggestionCategoryText, { color: category.color }]}>
                            {category.label}
                          </Text>
                        </View>
                      </View>
                      <View style={styles.modalSuggestionContentEnhanced}>
                        <Text style={styles.modalSuggestionText}>{suggestionText}</Text>
                        <View style={styles.modalSuggestionActions}>
                          <View style={styles.modalDifficultyIndicator}>
                            <Text style={styles.modalDifficultyLabel}>Difficulty:</Text>
                            <Text style={styles.modalDifficultyValue}>Easy</Text>
                          </View>
                          <View style={styles.modalImpactIndicator}>
                            <Text style={styles.modalImpactLabel}>Impact:</Text>
                            <View style={styles.modalImpactStars}>
                              {[1, 2, 3].map((star) => (
                                <Text key={star} style={[
                                  styles.modalImpactStar,
                                  { color: index < 2 ? COLORS.warning : COLORS.text.secondary }
                                ]}>★</Text>
                              ))}
                            </View>
                          </View>
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>
            ) : selectedData.suggestion?.suggestion && (
              <View style={styles.modalDetailSection}>
                {/* Single Suggestion Detail */}
                <View style={styles.modalSingleSuggestionHeader}>
                  <View style={styles.modalSingleSuggestionBadge}>
                    <Text style={styles.modalSingleSuggestionNumber}>#{selectedData.suggestion.index}</Text>
                  </View>
                  {selectedData.suggestion.category && (
                    <View style={styles.modalSingleSuggestionCategory}>
                      <Text style={styles.modalSingleSuggestionCategoryText}>
                        {selectedData.suggestion.category} Tip
                      </Text>
                    </View>
                  )}
                </View>
                
                <View style={styles.modalSuggestionDetail}>
                  <Text style={styles.modalSuggestionDetailText}>{selectedData.suggestion.suggestion}</Text>
                  <Text style={styles.modalSuggestionDetailDescription}>{selectedData.suggestion.description}</Text>
                  
                  <View style={styles.modalSuggestionTips}>
                    <Text style={styles.modalInfoLabel}>How to Apply</Text>
                    <Text style={styles.modalInfoText}>
                      {selectedData.suggestion.suggestion.includes('accessory') ? 
                        'Consider adding a statement piece like a watch, necklace, or scarf to create visual interest and elevate your overall look.' :
                        selectedData.suggestion.suggestion.includes('color') ?
                        'Experiment with complementary colors or different shades to enhance your outfit\'s visual appeal and create better harmony.' :
                        'Try implementing this suggestion gradually and observe how it changes your overall appearance and confidence.'}
                    </Text>
                  </View>
                  
                  {/* Action Steps */}
                  <View style={styles.modalActionSteps}>
                    <Text style={styles.modalInfoLabel}>Action Steps</Text>
                    <View style={styles.modalStepsList}>
                      <View style={styles.modalStep}>
                        <View style={styles.modalStepNumber}>
                          <Text style={styles.modalStepNumberText}>1</Text>
                        </View>
                        <Text style={styles.modalStepText}>
                          Identify the specific area mentioned in the suggestion
                        </Text>
                      </View>
                      <View style={styles.modalStep}>
                        <View style={styles.modalStepNumber}>
                          <Text style={styles.modalStepNumberText}>2</Text>
                        </View>
                        <Text style={styles.modalStepText}>
                          Make the adjustment gradually and observe the effect
                        </Text>
                      </View>
                      <View style={styles.modalStep}>
                        <View style={styles.modalStepNumber}>
                          <Text style={styles.modalStepNumberText}>3</Text>
                        </View>
                        <Text style={styles.modalStepText}>
                          Take a photo to compare before and after results
                        </Text>
                      </View>
                    </View>
                  </View>
                </View>
              </View>
            )}
          </ScrollView>
        </View>
      </Modal>

      {/* Trends Details Modal */}
      <Modal
        visible={modals.trendDetails}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => closeModal('trend')}
      >
        <View style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <TouchableOpacity 
              style={styles.modalCloseButton}
              onPress={() => closeModal('trend')}
            >
              <Text style={styles.modalCloseText}>Done</Text>
            </TouchableOpacity>
            <Text style={styles.modalTitle}>Trend Analysis</Text>
            <View style={styles.modalHeaderSpacer} />
          </View>
          
          <ScrollView style={styles.modalContent}>
            {selectedData.trend?.trend ? (
              <View style={styles.modalDetailSection}>
                <View style={styles.modalTrendDisplay}>
                  <View style={styles.modalTrendIcon}>
                    <TrendingUpIcon size={48} color={COLORS.accent} />
                  </View>
                  <Text style={styles.modalTrendName}>{selectedData.trend.trend.name.replace(/_/g, ' ')}</Text>
                  <Text style={styles.modalTrendMatch}>{selectedData.trend.matchPercentage}% Match</Text>
                  <Text style={styles.modalTrendDescription}>{selectedData.trend.description}</Text>
                </View>
                
                <View style={styles.modalInfoCards}>
                  <View style={styles.modalInfoCard}>
                    <Text style={styles.modalInfoLabel}>Trend Details</Text>
                    <Text style={styles.modalInfoText}>
                      This trend is currently popular and aligns well with your personal style preferences.
                      {selectedData.trend.trend.seasonality && ` Best suited for ${selectedData.trend.trend.seasonality}.`}
                    </Text>
                  </View>
                  
                  <View style={styles.modalInfoCard}>
                    <Text style={styles.modalInfoLabel}>How to Enhance</Text>
                    <Text style={styles.modalInfoText}>
                      To better align with this trend, consider adding key pieces or adjusting proportions 
                      that emphasize the trend's core elements.
                    </Text>
                  </View>
                </View>
              </View>
            ) : selectedData.trend?.count !== undefined && (
              <View style={styles.modalDetailSection}>
                <Text style={styles.modalSectionTitle}>Trend Overview</Text>
                <View style={styles.modalTrendOverview}>
                  <Text style={styles.modalTrendCount}>
                    {selectedData.trend.count} Trend{selectedData.trend.count !== 1 ? 's' : ''} Matched
                  </Text>
                  <Text style={styles.modalTrendOverviewText}>{selectedData.trend.description}</Text>
                </View>
              </View>
            )}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  
  // Header Statistics Cards
  statsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 24,
    paddingHorizontal: 4,
  },
  statCard: {
    flex: 1,
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
    marginHorizontal: 4,
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
  },
  statIconContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  statValue: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 4,
    textAlign: 'center',
  },
  statLabel: {
    fontSize: 12,
    color: COLORS.text.secondary,
    textAlign: 'center',
  },
  
  // Infographic Sections
  infographicSection: {
    backgroundColor: COLORS.white,
    borderRadius: 20,
    padding: 20,
    marginBottom: 20,
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
  },
  sectionIconContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: COLORS.text.primary,
  },
  subsectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: 12,
  },
  
  // Fit Assessment Styles
  fitAssessmentCard: {
    backgroundColor: 'rgba(67, 160, 71, 0.08)',
    borderRadius: 16,
    padding: 20,
    borderLeftWidth: 0,
    borderLeftColor: COLORS.success,
    marginBottom: 16,
  },
  fitScoreContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  fitScoreBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.success,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  fitScoreText: {
    fontSize: 20,
    color: COLORS.white,
    fontWeight: 'bold',
  },
  fitAssessmentText: {
    flex: 1,
    fontSize: 16,
    color: COLORS.text.primary,
    lineHeight: 24,
  },
  fitDetailsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  fitDetailCard: {
    width: '98%',
    backgroundColor: 'rgba(255, 131, 112, 0.05)',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
  },
  fitDetailIcon: {
    marginRight: 12,
  },
  fitDetailDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.primary,
  },
  fitDetailText: {
    flex: 1,
    fontSize: 14,
    color: COLORS.text.primary,
    lineHeight: 20,
  },
  
  // Style Profile Styles
  styleProfileGrid: {
    marginBottom: 16,
  },
  styleMainCard: {
    backgroundColor: 'linear-gradient(135deg, #FF8370 0%, #FF6B9D 100%)',
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    alignItems: 'center',
  },
  styleMainTitle: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.8)',
    marginBottom: 8,
  },
  styleMainValue: {
    fontSize: 22,
    fontWeight: 'bold',
    color: COLORS.white,
    textAlign: 'center',
  },
  styleAttributesContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  styleAttributeCard: {
    flex: 1,
    backgroundColor: 'rgba(255, 131, 112, 0.08)',
    borderRadius: 12,
    padding: 16,
    marginHorizontal: 4,
    alignItems: 'center',
  },
  attributeLabel: {
    fontSize: 12,
    color: COLORS.text.secondary,
    marginBottom: 8,
  },
  attributeValue: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.text.primary,
    textAlign: 'center',
  },

  // New Style Assessment Card (similar to fit assessment)
  styleAssessmentCard: {
    backgroundColor: 'rgba(255, 131, 112, 0.08)',
    borderRadius: 16,
    padding: 20,
    borderLeftWidth: 4,
    borderLeftColor: COLORS.primary,
    marginBottom: 16,
  },
  styleScoreContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  styleScoreBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  styleAssessmentContent: {
    flex: 1,
  },
  styleAssessmentText: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.text.primary,
    lineHeight: 24,
  },
  styleAssessmentSubtext: {
    fontSize: 14,
    color: COLORS.text.secondary,
    marginTop: 4,
  },

  // Style Details Grid (individual cards)
  styleDetailsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  styleDetailCard: {
    width: '48%',
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 2,
  },
  styleDetailIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(33, 150, 243, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  styleDetailContent: {
    flex: 1,
  },
  styleDetailLabel: {
    fontSize: 12,
    color: COLORS.text.secondary,
    marginBottom: 4,
  },
  styleDetailValue: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text.primary,
  },
  elementsSection: {
    marginTop: 16,
  },
  elementsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  elementTag: {
    backgroundColor: 'rgba(255, 131, 112, 0.12)',
    borderRadius: 20,
    paddingVertical: 8,
    paddingHorizontal: 16,
    marginRight: 8,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 131, 112, 0.3)',
  },
  elementText: {
    fontSize: 14,
    color: COLORS.primary,
    fontWeight: '500',
  },
  
  // Color Analysis Styles
  harmonyHighlight: {
    backgroundColor: 'rgba(33, 150, 243, 0.08)',
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
    borderLeftWidth: 4,
    borderLeftColor: COLORS.primary,
  },
  harmonyHighlightText: {
    fontSize: 16,
    color: COLORS.text.primary,
    lineHeight: 24,
    fontStyle: 'italic',
  },
  colorAnalysisGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  
  // Enhanced Harmony Score Styles
  enhancedHarmonyContainer: {
    marginBottom: 20,
  },
  harmonyScoreCardEnhanced: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 20,
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 4,
  },
  harmonyScoreContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  harmonyScoreLeft: {
    marginRight: 20,
  },
  harmonyScoreRight: {
    flex: 1,
  },
  harmonyScoreTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.text.primary,
    marginBottom: 6,
  },
  harmonyScoreDescription: {
    fontSize: 14,
    color: COLORS.text.secondary,
    lineHeight: 20,
    marginBottom: 12,
  },
  harmonyTapHint: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  
  // Enhanced Progress Ring Styles
  enhancedProgressContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  enhancedProgressRing: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  enhancedProgressBackground: {
    position: 'absolute',
  },
  enhancedProgressFill: {
    position: 'absolute',
  },
  enhancedProgressCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  enhancedProgressPercentage: {
    fontSize: 24,
    fontWeight: '800',
    marginBottom: 2,
  },
  enhancedProgressLabel: {
    fontSize: 11,
    color: COLORS.text.secondary,
    fontWeight: '500',
  },
  progressGlow: {
    position: 'absolute',
    zIndex: -1,
  },
  
  // Enhanced Color Palette Styles
  colorPaletteSection: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 20,
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 2,
  },
  paletteHeaderEnhanced: {
    marginBottom: 20,
  },
  paletteHeaderContent: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  paletteHeaderLeft: {
    flex: 1,
  },
  enhancedColorSwatchContainer: {
    gap: 20,
  },
  primaryColorSection: {
    alignItems: 'center',
    paddingBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0, 0, 0, 0.05)',
  },
  colorSectionLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.text.secondary,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 12,
  },
  primaryColorDisplay: {
    alignItems: 'center',
  },
  secondaryColorSection: {
    alignItems: 'center',
  },
  secondaryColorsEnhancedGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 12,
  },
  
  // Enhanced Color Chip Styles
  enhancedColorChip: {
    alignItems: 'center',
    padding: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.02)',
    minWidth: 70,
  },
  primaryEnhancedChip: {
    backgroundColor: 'rgba(33, 150, 243, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(33, 150, 243, 0.1)',
    padding: 12,
    minWidth: 90,
  },
  enhancedColorChipWrapper: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  enhancedColorChipCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: COLORS.white,
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  primaryEnhancedSize: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 3,
  },
  enhancedColorChipGlow: {
    position: 'absolute',
    width: 70,
    height: 70,
    borderRadius: 35,
    zIndex: -1,
  },
  enhancedColorChipBorder: {
    position: 'absolute',
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.1)',
  },
  enhancedColorChipLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.text.primary,
    textAlign: 'center',
  },
  primaryEnhancedLabel: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 2,
  },
  primaryEnhancedSubtext: {
    fontSize: 10,
    color: COLORS.text.secondary,
    fontWeight: '500',
  },
  
  // Enhanced Suggestions Styles
  quickTipsBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(67, 160, 71, 0.08)',
    borderRadius: 16,
    padding: 16,
    marginBottom: 20,
    borderLeftWidth: 4,
    borderLeftColor: COLORS.success,
  },
  quickTipsIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(67, 160, 71, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  quickTipsEmoji: {
    fontSize: 24,
  },
  quickTipsContent: {
    flex: 1,
  },
  quickTipsTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.text.primary,
    marginBottom: 4,
  },
  quickTipsSubtitle: {
    fontSize: 14,
    color: COLORS.text.secondary,
    lineHeight: 18,
  },
  quickTipsBadge: {
    backgroundColor: COLORS.success,
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  quickTipsBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.white,
    letterSpacing: 0.5,
  },
  
  // Enhanced Suggestions Container
  enhancedSuggestionsContainer: {
    gap: 16,
  },
  
  // Enhanced Suggestion Card
  enhancedSuggestionCard: {
    backgroundColor: COLORS.white,
    borderRadius: 20,
    padding: 0,
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 8,
    overflow: 'hidden',
    position: 'relative',
  },
  suggestionPriorityIndicator: {
    position: 'absolute',
    top: 16,
    right: 16,
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 2,
  },
  suggestionPriorityText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.white,
  },
  
  // Enhanced Suggestion Content
  enhancedSuggestionContent: {
    padding: 20,
  },
  suggestionCategoryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  suggestionCategoryIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  suggestionCategoryEmoji: {
    fontSize: 18,
  },
  suggestionCategoryLabel: {
    fontSize: 14,
    fontWeight: '700',
    flex: 1,
    letterSpacing: 0.5,
  },
  suggestionDifficultyBadge: {
    backgroundColor: 'rgba(67, 160, 71, 0.1)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: 'rgba(67, 160, 71, 0.2)',
  },
  suggestionDifficultyText: {
    fontSize: 10,
    fontWeight: '600',
    color: COLORS.success,
  },
  
  // Main Content
  suggestionMainContent: {
    marginBottom: 16,
  },
  enhancedSuggestionText: {
    fontSize: 15,
    fontWeight: '500',
    color: COLORS.text.primary,
    lineHeight: 22,
    marginBottom: 12,
  },
  readMoreButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
  },
  readMoreText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.primary,
    marginRight: 4,
  },
  
  // Action Footer
  suggestionActionFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0, 0, 0, 0.06)',
  },
  suggestionImpactIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  impactDots: {
    flexDirection: 'row',
    marginRight: 8,
    gap: 4,
  },
  impactDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  impactDotActive: {
    backgroundColor: COLORS.success,
  },
  impactDotInactive: {
    backgroundColor: 'rgba(67, 160, 71, 0.2)',
  },
  impactLabel: {
    fontSize: 12,
    color: COLORS.text.secondary,
    fontWeight: '500',
  },
  tryItButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  tryItButtonText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.white,
    letterSpacing: 0.5,
  },
  
  // See All Suggestions Card
  seeAllSuggestionsCard: {
    backgroundColor: 'rgba(33, 150, 243, 0.05)',
    borderRadius: 16,
    padding: 20,
    borderWidth: 2,
    borderColor: 'rgba(33, 150, 243, 0.1)',
    borderStyle: 'dashed',
  },
  seeAllSuggestionsContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  seeAllSuggestionsLeft: {
    flex: 1,
  },
  seeAllSuggestionsTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.primary,
    marginBottom: 4,
  },
  seeAllSuggestionsSubtitle: {
    fontSize: 14,
    color: COLORS.text.secondary,
    lineHeight: 18,
  },
  seeAllSuggestionsRight: {
    marginLeft: 16,
  },
  seeAllSuggestionsIconContainer: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(33, 150, 243, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  
  // Legacy styles maintained for compatibility
  suggestionsGrid: {
    gap: 16,
  },
  suggestionCard: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'flex-start',
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 2,
    marginBottom: 12,
  },
  
  // Legacy styles maintained for compatibility
  harmonyScoreCard: {
    width: '30%',
    alignItems: 'center',
  },
  circularScoreContainer: {
    alignItems: 'center',
  },
  circularProgress: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: 'rgba(33, 150, 243, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  circularProgressInner: {
    alignItems: 'center',
  },
  circularScoreText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.primary,
  },
  circularScoreLabel: {
    fontSize: 10,
    color: COLORS.text.secondary,
  },
  progressBar: {
    height: 6,
    backgroundColor: COLORS.primary,
    borderRadius: 3,
    alignSelf: 'stretch',
  },
  colorPaletteCard: {
    width: '65%',
  },
  paletteHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  paletteTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: 4,
  },
  paletteSubtitle: {
    fontSize: 14,
    color: COLORS.text.secondary,
    marginBottom: 16,
  },
  colorSwatchContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  primaryColorSwatch: {
    alignItems: 'center',
    flex: 1,
  },
  primaryColorCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    marginBottom: 8,
    borderWidth: 3,
    borderColor: COLORS.white,
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 4,
  },
  primaryColorLabel: {
    fontSize: 12,
    color: COLORS.text.secondary,
    marginBottom: 4,
  },
  primaryColorName: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text.primary,
  },
  secondaryColorsGrid: {
    flex: 1,
    marginLeft: 16,
  },
  secondaryColorsTitle: {
    fontSize: 12,
    color: COLORS.text.secondary,
    marginBottom: 12,
  },
  secondaryColorsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  enhancedColorChip: {
    alignItems: 'center',
    marginRight: 12,
    marginBottom: 8,
  },
  colorChipCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    marginBottom: 6,
    borderWidth: 2,
    borderColor: COLORS.white,
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
    elevation: 3,
  },
  colorChipLabel: {
    fontSize: 11,
    color: COLORS.text.secondary,
    textAlign: 'center',
  },
  
  // Trends Styles
  trendsContainer: {
    gap: 12,
  },
  trendCard: {
    backgroundColor: 'rgba(196, 75, 140, 0.05)',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(196, 75, 140, 0.1)',
  },
  trendCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  trendIconContainer: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(196, 75, 140, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  trendInfo: {
    flex: 1,
  },
  trendTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.text.primary,
    textTransform: 'capitalize',
  },
  trendSeason: {
    fontSize: 12,
    color: COLORS.text.secondary,
    marginTop: 2,
  },
  trendScore: {
    alignItems: 'center',
  },
  trendPercentage: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.accent,
  },
  trendProgressContainer: {
    marginTop: 8,
  },
  trendProgressBar: {
    height: 8,
    backgroundColor: 'rgba(196, 75, 140, 0.1)',
    borderRadius: 4,
    overflow: 'hidden',
  },
  trendProgressFill: {
    height: '100%',
    backgroundColor: COLORS.accent,
    borderRadius: 4,
  },
  
  // Suggestions Styles
  suggestionsGrid: {
    gap: 12,
  },
  suggestionCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: 'rgba(67, 160, 71, 0.05)',
    borderRadius: 12,
    padding: 16,
    borderLeftWidth: 3,
    borderLeftColor: COLORS.success,
  },
  suggestionIconContainer: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(67, 160, 71, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
    marginTop: 2,
  },
  suggestionCardText: {
    flex: 1,
    fontSize: 15,
    color: COLORS.text.primary,
    lineHeight: 22,
  },
  
  // Action Buttons
  actionButtons: {
    flexDirection: 'row',
    marginBottom: 24,
    paddingHorizontal: 4,
  },
  saveButton: {
    flex: 1,
    backgroundColor: COLORS.primary,
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: 'center',
    marginRight: 8,
    flexDirection: 'row',
    justifyContent: 'center',
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  detailsButton: {
    flex: 1,
    backgroundColor: COLORS.white,
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: 'center',
    marginHorizontal: 4,
    flexDirection: 'row',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: COLORS.primary,
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  actionButtonIcon: {
    marginRight: 8,
  },
  saveButtonText: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: 'bold',
  },
  detailsButtonText: {
    color: COLORS.primary,
    fontSize: 16,
    fontWeight: 'bold',
  },
  shareButton: {
    flex: 1,
    backgroundColor: COLORS.white,
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: 'center',
    marginLeft: 8,
    borderWidth: 2,
    borderColor: COLORS.lightGray,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  shareButtonText: {
    color: COLORS.text.primary,
    fontSize: 16,
    fontWeight: '600',
  },

  // Enhanced Interactive Elements
  tapIndicator: {
    marginTop: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: 'rgba(33, 150, 243, 0.1)',
    borderRadius: 12,
  },
  tapText: {
    fontSize: 10,
    color: COLORS.primary,
    fontWeight: '500',
    textAlign: 'center',
  },
  sectionExpandButton: {
    marginLeft: 'auto',
    padding: 8,
    borderRadius: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.05)',
  },
  harmonyHighlightHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  paletteHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  
  // Enhanced Color Chip Styles
  colorChipWrapper: {
    position: 'relative',
    alignItems: 'center',
  },
  primaryColorChip: {
    transform: [{ scale: 1.1 }],
  },
  primaryColorSize: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  colorChipGlow: {
    position: 'absolute',
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: 'rgba(33, 150, 243, 0.15)',
    top: -9,
    left: -9,
    zIndex: -1,
  },
  primaryColorLabel: {
    fontWeight: '600',
    color: COLORS.text.primary,
  },
  primaryColorSubtext: {
    fontSize: 10,
    color: COLORS.primary,
    fontWeight: '500',
    marginTop: 2,
  },
  
  // Enhanced Progress Ring Styles
  progressRing: {
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  progressRingBackground: {
    position: 'absolute',
  },
  progressRingFill: {
    position: 'absolute',
  },
  progressRingCenter: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  progressRingText: {
    fontSize: 16,
    fontWeight: 'bold',
  },
  
  // Enhanced Graphic Icon Styles
  graphicIconContainer: {
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    position: 'relative',
    marginBottom: 12,
  },
  graphicIconGlow: {
    position: 'absolute',
    width: 70,
    height: 70,
    borderRadius: 35,
    top: -7,
    left: -7,
    zIndex: -1,
  },
  
  // Enhanced Trend Styles
  trendScoreCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(196, 75, 140, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: COLORS.accent,
  },
  trendCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  trendCardHint: {
    fontSize: 12,
    color: COLORS.text.secondary,
    fontStyle: 'italic',
  },
  
  // Enhanced Suggestion Styles
  suggestionContent: {
    flex: 1,
  },
  suggestionFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  suggestionHint: {
    fontSize: 11,
    color: COLORS.text.secondary,
    fontStyle: 'italic',
  },
  viewMoreCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(33, 150, 243, 0.08)',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(33, 150, 243, 0.2)',
    borderStyle: 'dashed',
  },
  viewMoreText: {
    fontSize: 14,
    color: COLORS.primary,
    fontWeight: '600',
  },

  // Modal Styles
  modalContainer: {
    flex: 1,
    backgroundColor: COLORS.white,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.lightGray,
    backgroundColor: COLORS.white,
  },
  modalCloseButton: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    backgroundColor: COLORS.primary,
    borderRadius: 20,
  },
  modalCloseText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '600',
  },
  modalTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    textAlign: 'center',
  },
  modalHeaderSpacer: {
    width: 80,
  },
  modalContent: {
    flex: 1,
    padding: 20,
  },
  modalDetailSection: {
    marginBottom: 24,
  },
  modalSectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 16,
  },
  
  // Modal Color Display
  modalColorDisplay: {
    alignItems: 'center',
    marginBottom: 24,
  },
  modalColorCircle: {
    width: 100,
    height: 100,
    borderRadius: 50,
    marginBottom: 16,
    borderWidth: 4,
    borderColor: COLORS.white,
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 6,
  },
  modalColorName: {
    fontSize: 24,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 8,
  },
  modalColorDescription: {
    fontSize: 16,
    color: COLORS.text.secondary,
    textAlign: 'center',
    lineHeight: 24,
  },
  
  // Modal Style Display
  modalStyleDisplay: {
    alignItems: 'center',
    marginBottom: 24,
  },
  modalStyleIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: 'rgba(33, 150, 243, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalStyleName: {
    fontSize: 24,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 8,
    textTransform: 'capitalize',
  },
  modalStyleDescription: {
    fontSize: 16,
    color: COLORS.text.secondary,
    textAlign: 'center',
    lineHeight: 24,
  },
  
  // Modal Trend Display
  modalTrendDisplay: {
    alignItems: 'center',
    marginBottom: 24,
  },
  modalTrendIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: 'rgba(196, 75, 140, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTrendName: {
    fontSize: 24,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 8,
    textTransform: 'capitalize',
  },
  modalTrendMatch: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.accent,
    marginBottom: 8,
  },
  modalTrendDescription: {
    fontSize: 16,
    color: COLORS.text.secondary,
    textAlign: 'center',
    lineHeight: 24,
  },
  modalTrendOverview: {
    backgroundColor: 'rgba(196, 75, 140, 0.05)',
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
  },
  modalTrendCount: {
    fontSize: 22,
    fontWeight: 'bold',
    color: COLORS.accent,
    marginBottom: 8,
  },
  modalTrendOverviewText: {
    fontSize: 16,
    color: COLORS.text.secondary,
    textAlign: 'center',
    lineHeight: 24,
  },
  
  // Modal Harmony Display
  modalHarmonyDisplay: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(33, 150, 243, 0.05)',
    borderRadius: 16,
    padding: 20,
  },
  modalHarmonyInfo: {
    flex: 1,
    marginLeft: 20,
  },
  modalHarmonyText: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: 8,
  },
  modalHarmonyDescription: {
    fontSize: 14,
    color: COLORS.text.secondary,
    lineHeight: 20,
  },
  
  // Modal Info Cards
  modalInfoCards: {
    gap: 16,
  },
  modalInfoCard: {
    backgroundColor: 'rgba(0, 0, 0, 0.02)',
    borderRadius: 12,
    padding: 16,
    borderLeftWidth: 3,
    borderLeftColor: COLORS.primary,
  },
  modalInfoLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: 8,
  },
  modalInfoText: {
    fontSize: 15,
    color: COLORS.text.secondary,
    lineHeight: 22,
  },
  
  // Modal Suggestion Cards
  modalSuggestionCard: {
    flexDirection: 'row',
    backgroundColor: 'rgba(67, 160, 71, 0.05)',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderLeftWidth: 3,
    borderLeftColor: COLORS.success,
  },
  modalSuggestionNumber: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.success,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  modalSuggestionNumberText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: 'bold',
  },
  modalSuggestionContent: {
    flex: 1,
  },
  modalSuggestionText: {
    fontSize: 15,
    color: COLORS.text.primary,
    lineHeight: 22,
  },
  modalSuggestionDetail: {
    backgroundColor: 'rgba(67, 160, 71, 0.05)',
    borderRadius: 16,
    padding: 20,
  },
  modalSuggestionDetailText: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: 12,
    lineHeight: 26,
  },
  modalSuggestionDetailDescription: {
    fontSize: 15,
    color: COLORS.text.secondary,
    marginBottom: 20,
    lineHeight: 22,
  },
  modalSuggestionTips: {
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(67, 160, 71, 0.2)',
  },
  
  // Enhanced Modal Suggestion Cards
  modalEnhancedSuggestionCard: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.06)',
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  modalSuggestionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalSuggestionCategoryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    marginLeft: 12,
  },
  modalSuggestionCategoryEmoji: {
    fontSize: 14,
    marginRight: 6,
  },
  modalSuggestionCategoryText: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  modalSuggestionContentEnhanced: {
    flex: 1,
  },
  modalSuggestionActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0, 0, 0, 0.05)',
  },
  modalDifficultyIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modalDifficultyLabel: {
    fontSize: 12,
    color: COLORS.text.secondary,
    marginRight: 6,
  },
  modalDifficultyValue: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.success,
  },
  modalImpactIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modalImpactLabel: {
    fontSize: 12,
    color: COLORS.text.secondary,
    marginRight: 6,
  },
  modalImpactStars: {
    flexDirection: 'row',
  },
  modalImpactStar: {
    fontSize: 14,
    marginRight: 2,
  },
  
  // Single Suggestion Modal Styles
  modalSingleSuggestionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 24,
  },
  modalSingleSuggestionBadge: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginRight: 12,
  },
  modalSingleSuggestionNumber: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.white,
  },
  modalSingleSuggestionCategory: {
    backgroundColor: 'rgba(33, 150, 243, 0.1)',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  modalSingleSuggestionCategoryText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
  },
  
  // Action Steps Styles
  modalActionSteps: {
    backgroundColor: 'rgba(67, 160, 71, 0.05)',
    borderRadius: 12,
    padding: 16,
    marginTop: 20,
  },
  modalStepsList: {
    marginTop: 12,
  },
  modalStep: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  modalStepNumber: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: COLORS.success,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
    marginTop: 2,
  },
  modalStepNumberText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.white,
  },
  modalStepText: {
    fontSize: 14,
    color: COLORS.text.primary,
    flex: 1,
    lineHeight: 20,
  },
  
  // Additional Modal Styles for Enhanced Modals
  modalPaletteSection: {
    marginBottom: 24,
  },
  modalPaletteDisplay: {
    backgroundColor: 'rgba(0, 0, 0, 0.02)',
    borderRadius: 16,
    padding: 20,
  },
  modalPaletteType: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.text.primary,
    textAlign: 'center',
    marginBottom: 20,
    textTransform: 'capitalize',
  },
  modalPaletteGrid: {
    gap: 20,
  },
  modalPrimaryColorSection: {
    alignItems: 'center',
    paddingBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0, 0, 0, 0.1)',
  },
  modalPaletteLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text.secondary,
    marginBottom: 12,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  modalPaletteColor: {
    width: 80,
    height: 80,
    borderRadius: 40,
    marginBottom: 12,
    borderWidth: 4,
    borderColor: COLORS.white,
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 6,
  },
  modalPaletteColorName: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.text.primary,
    textTransform: 'capitalize',
  },
  modalSecondaryColorsSection: {
    alignItems: 'center',
  },
  modalSecondaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 16,
  },
  modalSecondaryColorItem: {
    alignItems: 'center',
    width: 70,
  },
  modalSecondaryColor: {
    width: 50,
    height: 50,
    borderRadius: 25,
    marginBottom: 8,
    borderWidth: 3,
    borderColor: COLORS.white,
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  modalSecondaryColorName: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.text.primary,
    textAlign: 'center',
    textTransform: 'capitalize',
  },
  modalHarmonyTips: {
    backgroundColor: 'rgba(33, 150, 243, 0.05)',
    borderRadius: 12,
    padding: 16,
    marginTop: 20,
    borderLeftWidth: 3,
    borderLeftColor: COLORS.primary,
  },
  modalTipsList: {
    marginTop: 12,
  },
  modalTipItem: {
    fontSize: 14,
    color: COLORS.text.primary,
    lineHeight: 22,
    marginBottom: 8,
  },
  modalOverviewIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(67, 160, 71, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  modalOverviewEmoji: {
    fontSize: 24,
  },
  modalOverviewContent: {
    flex: 1,
  },
  modalOverviewTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.text.primary,
    marginBottom: 4,
  },
  modalOverviewSubtitle: {
    fontSize: 14,
    color: COLORS.text.secondary,
    lineHeight: 20,
  },
  modalSuggestionsOverview: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(67, 160, 71, 0.05)',
    borderRadius: 16,
    padding: 20,
    marginBottom: 24,
  },
  modalFitSection: {
    backgroundColor: 'rgba(67, 160, 71, 0.05)',
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
  },
  modalFitHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalFitIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.success,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  modalFitTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.text.primary,
  },
  modalFitAssessment: {
    fontSize: 16,
    color: COLORS.text.primary,
    lineHeight: 24,
    marginBottom: 16,
  },
  modalFitDetailsList: {
    gap: 12,
  },
  modalFitDetailItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 16,
  },
  modalFitDetailDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.success,
    marginTop: 8,
    marginRight: 12,
  },
  modalFitDetailText: {
    fontSize: 14,
    color: COLORS.text.primary,
    lineHeight: 20,
    flex: 1,
  },
});

export default InsightsScreen;