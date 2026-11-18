import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Dimensions,
  Modal,
  Animated,
  Image,
} from "react-native";
import { COLORS } from "../../constants/colors";
import { SCREENS } from "../../constants/routes";
import { useTheme } from "../../utils/ThemeContext";
import { makeEditorialStyles } from "../../design-system/editorial";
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
  ArrowRightIcon,
  ChatIcon,
  SparkleIcon,
  FullBodyIcon,
  TargetIcon,
  CalendarIcon,
} from "../../utils/MaterialIcons";
import outfitApi from "../../api/outfitApi";
import { withRateLimit } from "../../utils/rateLimiter";
import { AppHeader } from "../../components";
import { useAuthStore } from "../../store/zustand";
import { transformOutfitData } from "../../utils/outfitDataTransformer";
import {
  ColorDetailsModal,
  StyleDetailsModal,
  SuggestionsDetailsModal,
  TrendsDetailsModal,
} from "../../components/modals";
import { AIChatModal } from "../../components/chat";
import ErrorBoundary from "../../components/ErrorBoundary";
import ShareableScoreCard from '../../components/analysis/ShareableScoreCard';
// import WardrobeSuggestions from "../../components/wardrobe/WardrobeSuggestions"; // disabled — wardrobe feature paused

// Content sanitization helper
const sanitizeText = (text) => {
  if (!text || typeof text !== 'string') return '';
  
  // Basic HTML entity encoding to prevent XSS
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
    .replace(/\//g, '&#x2F;')
    .trim();
};

// Safe array access helper
const safeArrayAccess = (arr, index, defaultValue = '') => {
  if (!Array.isArray(arr) || index < 0 || index >= arr.length) {
    return defaultValue;
  }
  return arr[index];
};

const { width: screenWidth } = Dimensions.get("window");

const InsightsScreen = ({ route, navigation }) => {
  const { theme, isDarkMode } = useTheme();
  const E = makeEditorialStyles(theme, isDarkMode);
  // Input validation helper - made more lenient to allow various data structures
  const validateAnalysisResults = (data) => {
    if (!data || typeof data !== 'object') return false;
    
    // Basic structure check - at least one of the main data types should exist
    const hasValidStructure = 
      (data.style && typeof data.style === 'object') ||
      (data.colors && typeof data.colors === 'object') ||
      (data.insights && typeof data.insights === 'object') ||
      (data.suggestions && Array.isArray(data.suggestions));
    
    return hasValidStructure;
  };

  // State must be defined at component top level (Rules of Hooks)
  const [saving, setSaving] = useState(false);
  const [expandedCards, setExpandedCards] = useState(new Set());
  
  // Modal states for detailed views
  const [modals, setModals] = useState({
    colorDetails: false,
    styleDetails: false,
    suggestionsDetails: false,
    trendDetails: false,
    chatModal: false,
  });

  // Selected data for modals
  const [selectedData, setSelectedData] = useState({
    color: null,
    style: null,
    suggestion: null,
    trend: null,
  });

  // State for card scroll indicator
  const [currentCardIndex, setCurrentCardIndex] = useState(0);

  const [scoreContext, setScoreContext] = useState(null);
  const [showShareCard, setShowShareCard] = useState(false);

  // Get the analysis results from navigation params with proper error handling
  const { analysisResults } = route.params || {};

  // Debug logging in development only
  if (__DEV__) {
    console.log('InsightsScreen - analysisResults:', analysisResults);
    if (analysisResults) {
      console.log('InsightsScreen - validation result:', validateAnalysisResults(analysisResults));
      if (!validateAnalysisResults(analysisResults)) {
        console.log('InsightsScreen - style exists:', !!analysisResults.style);
        console.log('InsightsScreen - colors exists:', !!analysisResults.colors);
        if (analysisResults.style) {
          console.log('InsightsScreen - style.category:', analysisResults.style.category);
        }
        if (analysisResults.colors) {
          console.log('InsightsScreen - colors.harmony_rating:', analysisResults.colors.harmony_rating, typeof analysisResults.colors.harmony_rating);
          console.log('InsightsScreen - colors.primary:', analysisResults.colors.primary);
        }
      }
    }
  }

  // Handle missing data with useEffect hook
  useEffect(() => {
    if (!analysisResults || !validateAnalysisResults(analysisResults)) {
      Alert.alert(
        "Invalid Data",
        "The outfit analysis data is invalid or corrupted. Please try analyzing an outfit again.",
        [{ text: "OK", onPress: () => navigation.goBack() }]
      );
    }
  }, [analysisResults, navigation]);

  // Transform the analysis results to a consistent format
  const transformedData = analysisResults ? transformOutfitData(analysisResults, {
    source: "insights",
  }) : null;

  // Debug logging for transformation in development only
  if (__DEV__) {
    console.log('InsightsScreen - transformedData:', transformedData);
  }

  // Handle transformation failure with useEffect hook
  useEffect(() => {
    if (analysisResults && validateAnalysisResults(analysisResults) && !transformedData) {
      Alert.alert(
        "Invalid Data",
        "The outfit analysis data could not be processed. Please try analyzing an outfit again.",
        [{ text: "OK", onPress: () => navigation.goBack() }]
      );
    }
  }, [analysisResults, transformedData, navigation]);

  useEffect(() => {
    const outfitId = analysisResults?.outfit_id || analysisResults?.id;
    if (outfitId) {
      outfitApi.getScoreContext(outfitId)
        .then(res => setScoreContext(res.data))
        .catch(() => {});
    }
  }, [analysisResults?.id]);

  // Early return after all hooks have been called
  if (!analysisResults || !validateAnalysisResults(analysisResults) || !transformedData) {
    return null;
  }

  // Use the transformed data with safe fallbacks
  const safeAnalysisResults = transformedData || {};
  const score = safeAnalysisResults?.overall_score
    || safeAnalysisResults?.insights?.overall_appeal?.score
    || 0;

  // Function to toggle expanded state of suggestion cards
  const toggleCardExpansion = (cardIndex) => {
    setExpandedCards((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(cardIndex)) {
        newSet.delete(cardIndex);
      } else {
        newSet.add(cardIndex);
      }
      return newSet;
    });
  };

  // Rate-limited save function
  const rateLimitedSaveToLookbook = withRateLimit(
    outfitApi.saveToLookbook,
    {
      maxRequests: 5, // 5 saves per minute
      windowMs: 60000,
      keyGenerator: () => 'saveToLookbook',
      onRateLimited: (timeUntilReset) => {
        Alert.alert(
          "Too Many Requests", 
          `Please wait ${Math.ceil(timeUntilReset / 1000)} seconds before saving again.`
        );
      }
    }
  );

  // Function to save outfit to lookbook
  const saveLookbook = async () => {
    setSaving(true);
    try {
      await rateLimitedSaveToLookbook(safeAnalysisResults);
      Alert.alert("Success", "Outfit saved to lookbook!", [
        {
          text: "View Lookbook",
          onPress: () => navigation.navigate(SCREENS.LOOKBOOK),
        },
        { text: "OK", style: "cancel" },
      ]);
    } catch (error) {
      // Log error securely without exposing sensitive data
      if (__DEV__) {
        console.error(error);
      }
      // Show appropriate error message
      const errorMessage = error.message.includes('Rate limit exceeded') 
        ? error.message 
        : "Failed to save outfit. Please try again.";
      
      if (!error.message.includes('Rate limit exceeded')) {
        Alert.alert("Error", errorMessage);
      }
    } finally {
      setSaving(false);
    }
  };

  // Function to navigate to outfit details screen
  const viewOutfitDetails = () => {
    const outfitId = safeAnalysisResults?.outfit_id || safeAnalysisResults?.id;
    if (outfitId) {
      navigation.navigate(SCREENS.OUTFIT_DETAILS, {
        outfitId: outfitId,
        outfit: safeAnalysisResults, // Pass the full data
      });
    } else {
      Alert.alert(
        "Notice",
        "Outfit details are not available for this analysis."
      );
    }
  };

  // Modal control functions
  const openModal = (type, data = null) => {
    setSelectedData((prev) => ({ ...prev, [type]: data }));
    setModals((prev) => ({ ...prev, [`${type}Details`]: true }));
  };

  const closeModal = (type) => {
    setModals((prev) => ({ ...prev, [`${type}Details`]: false }));
    setSelectedData((prev) => ({ ...prev, [type]: null }));
  };

  // Enhanced SVG-like graphics components
  const renderProgressRing = (
    percentage,
    size = 80,
    strokeWidth = 8,
    color = COLORS.primary
  ) => {
    const radius = (size - strokeWidth) / 2;
    const circumference = radius * 2 * Math.PI;
    const strokeDashoffset = circumference - (percentage / 100) * circumference;

    return (
      <View style={[styles.progressRing, { width: size, height: size }]}>
        <View
          style={[
            styles.progressRingBackground,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              borderWidth: strokeWidth,
              borderColor: `${color}20`,
            },
          ]}
        />
        <View
          style={[
            styles.progressRingFill,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              borderWidth: strokeWidth,
              borderColor: color,
              transform: [{ rotate: "-90deg" }],
            },
          ]}
        />
        <View style={styles.progressRingCenter}>
          <Text style={[styles.progressRingText, { color }]}>
            {Math.round(percentage)}%
          </Text>
        </View>
      </View>
    );
  };

  const renderGraphicIcon = (type, color = COLORS.primary) => {
    const iconConfigs = {
      style: {
        icon: StyleIcon,
        background: `${color}15`,
        border: `${color}30`,
      },
      color: {
        icon: ColorLensIcon,
        background: `${color}15`,
        border: `${color}30`,
      },
      trend: {
        icon: TrendingUpIcon,
        background: `${COLORS.accent}15`,
        border: `${COLORS.accent}30`,
      },
      suggestion: {
        icon: CheckIcon,
        background: `${COLORS.success}15`,
        border: `${COLORS.success}30`,
      },
    };

    const config = iconConfigs[type] || iconConfigs.style;
    const IconComponent = config.icon;

    return (
      <View
        style={[
          styles.graphicIconContainer,
          {
            backgroundColor: config.background,
            borderColor: config.border,
          },
        ]}
      >
        <IconComponent size={28} color={color} />
        <View
          style={[styles.graphicIconGlow, { backgroundColor: `${color}10` }]}
        />
      </View>
    );
  };

  // Helper function to render harmony score with circular progress
  const renderHarmonyScore = (score) => {
    const percentage = score * 100;

    return (
      <TouchableOpacity
        style={styles.circularScoreContainer}
        onPress={() =>
          openModal("color", {
            score,
            percentage,
            description:
              "Color harmony measures how well your outfit colors work together",
          })
        }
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

    // Use primary color for consistency
    const scoreColor = COLORS.primary;

    return (
      <View style={styles.enhancedProgressContainer}>
        <View
          style={[styles.enhancedProgressRing, { width: size, height: size }]}
        >
          {/* Background circle */}
          <View
            style={[
              styles.enhancedProgressBackground,
              {
                width: size,
                height: size,
                borderRadius: size / 2,
                borderWidth: strokeWidth,
                borderColor: `${scoreColor}15`,
              },
            ]}
          />

          {/* Progress circle */}
          <View
            style={[
              styles.enhancedProgressFill,
              {
                width: size,
                height: size,
                borderRadius: size / 2,
                borderWidth: strokeWidth,
                borderColor: scoreColor,
                borderTopColor: "transparent",
                borderRightColor: percentage < 25 ? "transparent" : scoreColor,
                borderBottomColor: percentage < 50 ? "transparent" : scoreColor,
                borderLeftColor: percentage < 75 ? "transparent" : scoreColor,
                transform: [{ rotate: `${(percentage / 100) * 360 - 90}deg` }],
              },
            ]}
          />

          {/* Center content */}
          <View style={styles.enhancedProgressCenter}>
            <Text
              style={[styles.enhancedProgressPercentage, { color: scoreColor }]}
            >
              {percentage}%
            </Text>
            <Text style={styles.enhancedProgressLabel}>Harmony</Text>
          </View>

          {/* Glow effect */}
          <View
            style={[
              styles.progressGlow,
              {
                backgroundColor: `${scoreColor}20`,
                width: size + 10,
                height: size + 10,
                borderRadius: (size + 10) / 2,
              },
            ]}
          />
        </View>
      </View>
    );
  };

  // Enhanced color chip rendering with better visual hierarchy
  const renderEnhancedColorChip = (color, index, isPrimary = false) => {
    return (
      <TouchableOpacity
        key={index}
        style={[
          styles.enhancedColorChip,
          isPrimary && styles.primaryEnhancedChip,
        ]}
        onPress={() =>
          openModal("color", {
            color,
            isPrimary,
            description: `${color} ${
              isPrimary ? "dominates" : "accents"
            } your outfit palette`,
          })
        }
      >
        <View style={styles.enhancedColorChipWrapper}>
          <View
            style={[
              styles.enhancedColorChipCircle,
              { backgroundColor: getValidColor(color) },
              isPrimary && styles.primaryEnhancedSize,
            ]}
          />
          {isPrimary && (
            <View
              style={[
                styles.enhancedColorChipGlow,
                {
                  backgroundColor: `${getValidColor(color)}30`,
                },
              ]}
            />
          )}
          <View style={styles.enhancedColorChipBorder} />
        </View>
        <Text
          style={[
            styles.enhancedColorChipLabel,
            isPrimary && styles.primaryEnhancedLabel,
          ]}
        >
          {color}
        </Text>
        {isPrimary && (
          <Text style={styles.primaryEnhancedSubtext}>Dominant</Text>
        )}
      </TouchableOpacity>
    );
  };

  // Helper function to get color from hex or convert color names to valid CSS colors
  const getValidColor = (colorName, hexCode = null) => {
    // Sanitize inputs
    const sanitizedColorName = sanitizeText(colorName);
    const sanitizedHexCode = hexCode ? sanitizeText(hexCode) : null;
    
    // If we have a hex code, validate and use it directly
    if (sanitizedHexCode && /^#[0-9A-Fa-f]{6}$/.test(sanitizedHexCode)) {
      return sanitizedHexCode;
    }
    
    // Otherwise convert color name to hex
    return convertColorNameToHex(sanitizedColorName);
  };

  // Helper function to convert color names to valid CSS colors
  const convertColorNameToHex = (colorName) => {
    if (!colorName) return COLORS.gray;
    
    // Sanitize the color name
    const sanitizedColorName = sanitizeText(colorName);
    
    // If it's already a valid hex color, return it
    if (/^#[0-9A-Fa-f]{6}$/.test(sanitizedColorName)) return sanitizedColorName;
    
    // Convert common color names to hex values
    const colorMap = {
      'black': '#000000',
      'white': '#FFFFFF',
      'red': '#FF0000',
      'green': '#008000',
      'blue': '#0000FF',
      'yellow': '#FFFF00',
      'orange': '#FFA500',
      'purple': '#800080',
      'pink': '#FFC0CB',
      'brown': '#A52A2A',
      'gray': '#808080',
      'grey': '#808080',
      'navy': '#000080',
      'lime': '#00FF00',
      'cyan': '#00FFFF',
      'magenta': '#FF00FF',
      'silver': '#C0C0C0',
      'gold': '#FFD700',
      'beige': '#F5F5DC',
      'ivory': '#FFFFF0',
      'khaki': '#F0E68C',
      'lavender': '#E6E6FA',
      'maroon': '#800000',
      'olive': '#808000',
      'salmon': '#FA8072',
      'tan': '#D2B48C',
      'teal': '#008080',
      'turquoise': '#40E0D0',
      'violet': '#EE82EE',
      'coral': '#FF7F50',
      'crimson': '#DC143C',
      'indigo': '#4B0082',
      'mint': '#98FB98',
      'peach': '#FFCBA4',
      'plum': '#DDA0DD',
      'rose': '#FF007F',
      'sky': '#87CEEB',
      'forest': '#228B22',
      'cream': '#FFFDD0',
      'chocolate': '#D2691E'
    };
    
    // Try to find the color in our map (case insensitive)
    const lowerColorName = sanitizedColorName.toLowerCase().trim();
    
    // Check for exact matches first
    if (colorMap[lowerColorName]) {
      return colorMap[lowerColorName];
    }
    
    // Check for partial matches (e.g., "dark blue" -> "blue")
    for (const [key, value] of Object.entries(colorMap)) {
      if (lowerColorName.includes(key)) {
        return value;
      }
    }
    
    // If no match found, return a default color
    return COLORS.gray;
  };


  // Helper function to render color chips with enhanced design
  const renderColorChip = (color, index, isPrimary = false) => {
    return (
      <TouchableOpacity
        key={index}
        style={[styles.enhancedColorChip, isPrimary && styles.primaryColorChip]}
        onPress={() =>
          openModal("color", {
            color,
            isPrimary,
            description: `${color} adds ${
              isPrimary ? "dominance" : "accent"
            } to your outfit`,
          })
        }
      >
        <View style={styles.colorChipWrapper}>
          <View
            style={[
              styles.colorChipCircle,
              { backgroundColor: getValidColor(color) },
              isPrimary && styles.primaryColorSize,
            ]}
          />
          {isPrimary && <View style={styles.colorChipGlow} />}
        </View>
        <Text
          style={[styles.colorChipLabel, isPrimary && styles.primaryColorLabel]}
        >
          {color}
        </Text>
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
        style={[styles.trendCard, { backgroundColor: theme.primaryPale }]}
        onPress={() =>
          openModal("trend", {
            trend,
            matchPercentage,
            description: `This trend matches ${Math.round(
              matchPercentage
            )}% with your current style`,
          })
        }
      >
        <View style={styles.trendCardHeader}>
          <View style={[styles.trendIconContainer, { backgroundColor: theme.accentPale }]}>
            <TrendingUpIcon size={20} color={theme.accent} />
          </View>
          <View style={styles.trendInfo}>
            <Text style={[styles.trendTitle, { color: theme.text.primary }]}>
              {(trend.name || 'Unknown').replace(/_/g, " ")}
            </Text>
            {trend.seasonality && (
              <Text style={[styles.trendSeason, { color: theme.text.secondary }]}>{trend.seasonality}</Text>
            )}
          </View>
          <View style={styles.trendScore}>
            <View style={[styles.trendScoreCircle, { backgroundColor: theme.accentPale, borderColor: theme.accent }]}>
              <Text style={[styles.trendPercentage, { color: theme.accent }]}>
                {Math.round(matchPercentage)}%
              </Text>
            </View>
          </View>
        </View>
        <View style={styles.trendProgressContainer}>
          <View style={styles.trendProgressBar}>
            <View
              style={[
                styles.trendProgressFill,
                { width: `${matchPercentage}%` },
              ]}
            />
          </View>
        </View>
        <View style={styles.trendCardFooter}>
          <Text style={[styles.trendCardHint, { color: theme.text.secondary }]}>Tap to explore</Text>
          <ArrowRightIcon size={16} color={theme.text.secondary} />
        </View>
      </TouchableOpacity>
    );
  };


  const hairlineColor = isDarkMode ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.10)';

  return (
    <ErrorBoundary
      name="InsightsScreen"
      showBackButton={true}
      onGoBack={() => navigation.goBack()}
    >
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <AppHeader
          title="Outfit Analysis"
          onBackPress={() => navigation.goBack()}
          rightComponent={
            <TouchableOpacity
              style={styles.headerSaveButton}
              onPress={saveLookbook}
              disabled={saving}
            >
              <HeartIcon
                size={24}
                color={saving ? theme.text.secondary : theme.text.primary}
              />
            </TouchableOpacity>
          }
        />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Header Statistics */}
        <View style={styles.statsContainer}>
          <TouchableOpacity
            style={[styles.statCard, styles.imageCard]}
          >
            <Image
              source={{ uri: safeAnalysisResults.image_url }}
              style={styles.fullCardImage}
              resizeMode="cover"
            />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.statCard, {
              backgroundColor: theme.surface,
              borderWidth: 1,
              borderColor: hairlineColor,
            }]}
            onPress={() =>
              openModal("color", {
                full: true,
                colors: safeAnalysisResults.colors,
                description: "Complete color analysis and harmony breakdown",
              })
            }
          >
            {renderGraphicIcon("color", theme.primary)}
            <Text style={[styles.statLabel, { color: theme.text.secondary }]}>COLOR</Text>
            <Text style={[styles.statValue, { color: theme.text.primary }]}>
              {Math.round(safeAnalysisResults.colors.harmony_rating * 100)}%
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.statCard, {
              backgroundColor: theme.surface,
              borderWidth: 1,
              borderColor: hairlineColor,
            }]}
          >
            {renderGraphicIcon("style", theme.primary)}
            <Text style={[styles.statLabel, { color: theme.text.secondary }]}>FORMALITY</Text>
            <Text style={[styles.statValue, { color: theme.text.primary }]}>
              {(safeAnalysisResults.occasion_appropriateness?.formality_level ||
                safeAnalysisResults.style?.formality || "Casual")
                .charAt(0)
                .toUpperCase() +
                (safeAnalysisResults.occasion_appropriateness?.formality_level ||
                 safeAnalysisResults.style?.formality || "Casual").slice(1)}
            </Text>
          </TouchableOpacity>
        </View>

        {scoreContext?.explanation && (
          <View style={[styles.scoreContextCard, {
            backgroundColor: isDarkMode ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)',
            borderWidth: 1,
            borderColor: theme.primary,
          }]}>
            <Text style={[styles.scoreContextText, { color: theme.text.primary }]}>
              {scoreContext.explanation}
            </Text>
          </View>
        )}

        <TouchableOpacity
          style={[styles.shareScoreButton, {
            borderWidth: 1,
            borderColor: theme.primary,
            backgroundColor: 'transparent',
          }]}
          onPress={() => setShowShareCard(true)}
        >
          <Text style={[styles.shareScoreButtonText, { color: theme.primary }]}>SHARE SCORE</Text>
        </TouchableOpacity>

        {/* Ask the Mirror — contextual by score */}
        <View style={styles.askMirrorSection}>
          <TouchableOpacity
            style={[styles.askMirrorButton, { backgroundColor: theme.primary }]}
            onPress={() => setModals(prev => ({ ...prev, chatModal: true }))}
          >
            <Text style={[styles.askMirrorButtonText, { color: theme.white }]}>
              {score < 7 ? "NOT HAPPY WITH YOUR SCORE? ASK THE MIRROR WHY" : "ASK THE MIRROR FOR MORE TIPS"}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Visual Progress Bars Section */}
        <View style={[styles.progressBarsContainer, {
          backgroundColor: theme.surface,
          borderWidth: 1,
          borderColor: hairlineColor,
        }]}>
          <Text style={[styles.progressBarsTitle, { color: theme.text.secondary }]}>QUICK INSIGHTS</Text>
          
          {/* Check if we have any quick insights data */}
          {(() => {
            const hasOverallAppeal = safeAnalysisResults.overall_appeal?.confidence_rating;
            const hasBodyFlattering = safeAnalysisResults.body_flattering?.silhouette_rating;
            const hasOccasionData = safeAnalysisResults.occasion_appropriateness?.appropriateness_rating;
            const hasQuickInsights = hasOverallAppeal || hasBodyFlattering || hasOccasionData;
            
            // Fallback to backend insights if structured data not available
            const styleNotes = safeAnalysisResults.insights?.style_assessment?.style_notes;
            const fitNotes = safeAnalysisResults.insights?.fit_analysis?.fit_notes;
            const occasionRating = safeAnalysisResults.insights?.occasion_analysis?.appropriateness_rating;

            if (!hasQuickInsights && !styleNotes && !fitNotes) {
              return (
                <View style={styles.noDataContainer}>
                  <SparkleIcon size={48} color={theme.muted} />
                  <Text style={[styles.noDataText, { color: theme.text.primary }]}>
                    Quick insights will appear here once detailed analysis is complete
                  </Text>
                  <Text style={[styles.noDataSubtext, { color: theme.text.secondary }]}>
                    Check back for appeal ratings, body flattering analysis, and occasion suitability
                  </Text>
                </View>
              );
            }
            
            // Show backend insights if available
            if (!hasQuickInsights && (styleNotes || fitNotes || occasionRating)) {
              return (
                <View style={styles.backendInsightsContainer}>
                  {styleNotes && (
                    <View style={[styles.insightItem, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.03)' }]}>
                      <View style={styles.insightHeader}>
                        <View style={[styles.insightIconContainer, { backgroundColor: theme.surface }]}>
                          <SparkleIcon size={18} color={theme.primary} />
                        </View>
                        <Text style={[styles.insightLabel, { color: theme.text.primary }]}>Style Assessment</Text>
                      </View>
                      <Text style={[styles.insightText, { color: theme.text.secondary }]}>{styleNotes}</Text>
                    </View>
                  )}

                  {fitNotes && (
                    <View style={[styles.insightItem, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.03)' }]}>
                      <View style={styles.insightHeader}>
                        <View style={[styles.insightIconContainer, { backgroundColor: theme.surface }]}>
                          <FullBodyIcon size={18} color={theme.accent} />
                        </View>
                        <Text style={[styles.insightLabel, { color: theme.text.primary }]}>Fit Analysis</Text>
                      </View>
                      <Text style={[styles.insightText, { color: theme.text.secondary }]}>{fitNotes}</Text>
                    </View>
                  )}
                  
                  {occasionRating !== undefined && (
                    <View style={[styles.progressBarItem, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.03)' }]}>
                      <View style={styles.progressBarHeader}>
                        <View style={[styles.progressBarIconContainer, { backgroundColor: theme.surface }]}>
                          <CalendarIcon size={20} color={theme.success} />
                        </View>
                        <View style={styles.progressBarLabelContainer}>
                          <Text style={[styles.progressBarLabel, { color: theme.text.primary }]}>Occasion Appropriateness</Text>
                          <Text style={[styles.progressBarValue, { color: theme.primary }]}>
                            {Math.round(occasionRating * 100)}%
                          </Text>
                        </View>
                      </View>
                      <View style={[styles.progressBarTrack, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)' }]}>
                        <View
                          style={[
                            styles.progressBarFill,
                            styles.progressBarFillOccasion,
                            { width: `${occasionRating * 100}%` }
                          ]}
                        />
                      </View>
                    </View>
                  )}
                </View>
              );
            }

            return (
              <>
                {/* Overall Appeal Bar */}
                {hasOverallAppeal && (
                  <View style={[styles.progressBarItem, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.03)' }]}>
                    <View style={styles.progressBarHeader}>
                      <View style={[styles.progressBarIconContainer, { backgroundColor: theme.surface }]}>
                        <SparkleIcon size={20} color={theme.success} />
                      </View>
                      <View style={styles.progressBarLabelContainer}>
                        <Text style={[styles.progressBarLabel, { color: theme.text.primary }]}>Overall Appeal</Text>
                        <Text style={[styles.progressBarValue, { color: theme.primary }]}>
                          {Math.round(safeAnalysisResults.overall_appeal.confidence_rating * 100)}%
                        </Text>
                      </View>
                    </View>
                    <View style={[styles.progressBarTrack, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)' }]}>
                      <View
                        style={[
                          styles.progressBarFill,
                          styles.progressBarFillAppeal,
                          { width: `${safeAnalysisResults.overall_appeal.confidence_rating * 100}%` }
                        ]}
                      />
                    </View>
                    {safeAnalysisResults.overall_appeal.flattering_assessment && (
                      <Text style={[styles.progressBarDescription, { color: theme.text.secondary }]}>
                        {safeAnalysisResults.overall_appeal.flattering_assessment}
                      </Text>
                    )}
                  </View>
                )}

                {/* Body Flattering Bar */}
                {hasBodyFlattering && (
                  <View style={[styles.progressBarItem, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.03)' }]}>
                    <View style={styles.progressBarHeader}>
                      <View style={[styles.progressBarIconContainer, { backgroundColor: theme.surface }]}>
                        <FullBodyIcon size={20} color={theme.primary} />
                      </View>
                      <View style={styles.progressBarLabelContainer}>
                        <Text style={[styles.progressBarLabel, { color: theme.text.primary }]}>Body Flattering</Text>
                        <Text style={[styles.progressBarValue, { color: theme.primary }]}>
                          {Math.round(safeAnalysisResults.body_flattering.silhouette_rating * 100)}%
                        </Text>
                      </View>
                    </View>
                    <View style={[styles.progressBarTrack, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)' }]}>
                      <View
                        style={[
                          styles.progressBarFill,
                          styles.progressBarFillBody,
                          { width: `${safeAnalysisResults.body_flattering.silhouette_rating * 100}%` }
                        ]}
                      />
                    </View>
                    {safeAnalysisResults.body_flattering.proportions_assessment && (
                      <Text style={[styles.progressBarDescription, { color: theme.text.secondary }]}>
                        {safeAnalysisResults.body_flattering.proportions_assessment}
                      </Text>
                    )}
                  </View>
                )}

                {/* Occasion Suitability Bar */}
                {hasOccasionData && (
                  <View style={[styles.progressBarItem, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.03)' }]}>
                    <View style={styles.progressBarHeader}>
                      <View style={[styles.progressBarIconContainer, { backgroundColor: theme.surface }]}>
                        <TargetIcon size={20} color={theme.accent} />
                      </View>
                      <View style={styles.progressBarLabelContainer}>
                        <Text style={[styles.progressBarLabel, { color: theme.text.primary }]}>Occasion Suitability</Text>
                        <Text style={[styles.progressBarValue, { color: theme.primary }]}>
                          {Math.round(safeAnalysisResults.occasion_appropriateness.appropriateness_rating * 100)}%
                        </Text>
                      </View>
                    </View>
                    <View style={[styles.progressBarTrack, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)' }]}>
                      <View
                        style={[
                          styles.progressBarFill,
                          styles.progressBarFillOccasion,
                          { width: `${safeAnalysisResults.occasion_appropriateness.appropriateness_rating * 100}%` }
                        ]}
                      />
                    </View>
                    {safeAnalysisResults.occasion_appropriateness.context_notes && (
                      <Text style={[styles.progressBarDescription, { color: theme.text.secondary }]}>
                        {safeAnalysisResults.occasion_appropriateness.context_notes}
                      </Text>
                    )}
                  </View>
                )}
              </>
            );
          })()}
        </View>

        {/* Enhanced Quick Summary */}
        <View style={[styles.quickSummaryContainer, {
          backgroundColor: theme.surface,
          borderWidth: 1,
          borderColor: hairlineColor,
        }]}>
          <Text style={[styles.quickSummaryTitle, { color: theme.text.secondary }]}>QUICK OVERVIEW</Text>
          
        

          {/* Quick Highlights */}
          <View style={styles.quickHighlights}>
            {/* First Impression */}
            {safeAnalysisResults.overall_appeal?.first_impression && (
              <View style={[styles.highlightCard, {
                backgroundColor: isDarkMode ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)',
                borderWidth: 1,
                borderColor: hairlineColor,
              }]}>
                <Text style={[styles.highlightLabel, { color: theme.primary }]}>FIRST IMPRESSION</Text>
                <Text style={[styles.highlightText, { color: theme.text.primary }]}>
                  "{safeAnalysisResults.overall_appeal.first_impression}"
                </Text>
              </View>
            )}

            {/* Top Suggestion */}
            {Array.isArray(safeAnalysisResults.suggestions) &&
             safeAnalysisResults.suggestions.length > 0 && (
              <View style={[styles.highlightCard, {
                backgroundColor: isDarkMode ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)',
                borderWidth: 1,
                borderColor: hairlineColor,
              }]}>
                <Text style={[styles.highlightLabel, { color: theme.primary }]}>QUICK WIN</Text>
                <Text style={[styles.highlightText, { color: theme.text.primary }]}>
                  {(() => {
                    const highPriority = safeAnalysisResults.suggestions.find(s => s.priority === 'high');
                    const firstSugg = safeAnalysisResults.suggestions[0];

                    if (highPriority) {
                      return highPriority.text || highPriority.suggestion || String(highPriority);
                    }
                    if (firstSugg) {
                      return typeof firstSugg === 'string' ? firstSugg : (firstSugg.text || firstSugg.suggestion || String(firstSugg));
                    }
                    return '';
                  })()}
                </Text>
              </View>
            )}
          </View>

        </View>

        {/* Wardrobe Suggestions — disabled until wardrobe feature is ready */}

        {/* View Complete Analysis Button */}
        <TouchableOpacity
          style={[styles.viewMoreButton, { backgroundColor: theme.primary }]}
          onPress={() => navigation.navigate(SCREENS.OUTFIT_DETAILS, {
            outfitId: safeAnalysisResults?.outfit_id || safeAnalysisResults?.id,
            outfit: safeAnalysisResults
          })}
        >
          <Text style={[styles.viewMoreText, { color: theme.white }]}>VIEW COMPLETE ANALYSIS</Text>
          <ArrowRightIcon size={16} color={theme.white} />
        </TouchableOpacity>

        {/* Action Buttons */}
        <View style={styles.actionButtons}>
          {/* <TouchableOpacity
            style={styles.chatButton}
            onPress={() => setModals(prev => ({ ...prev, chatModal: true }))}
          >
            <ChatIcon
              size={18}
              color={COLORS.white}
              style={styles.actionButtonIcon}
            />
            <Text style={styles.chatButtonText}>Discuss with AI</Text>
          </TouchableOpacity> */}

         

          {/* <TouchableOpacity style={styles.shareButton}>
            <ShareIcon
              size={18}
              color={COLORS.text.primary}
              style={styles.actionButtonIcon}
            />
            <Text style={styles.shareButtonText}>Share Results</Text>
          </TouchableOpacity> */}
        </View>
      </ScrollView>

      {/* Modal Components for Detailed Views */}

      {/* Color Details Modal */}
      <Modal
        visible={modals.colorDetails}
        animationType="slide"
        presentationStyle="formSheet"
        onRequestClose={() => closeModal("color")}
      >
        <View style={[styles.modalContainer, { backgroundColor: theme.background }]}>
          <View style={[styles.modalDragIndicator, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.20)' : 'rgba(0,0,0,0.15)' }]} />
          <AppHeader
            title="Color Analysis"
            onBackPress={() => closeModal("color")}
            backgroundColor={theme.surface}
            titleColor={theme.text.primary}
            backButtonColor={theme.primary}
            style={styles.modalAppHeader}
            showBackButton={false}
            rightComponent={
              <TouchableOpacity
                style={[styles.modalCloseButton, {
                  borderWidth: 1,
                  borderColor: isDarkMode ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.10)',
                  backgroundColor: theme.surface,
                }]}
                onPress={() => closeModal("color")}
              >
                <Text style={[styles.modalCloseButtonText, { color: theme.text.secondary }]}>✕</Text>
              </TouchableOpacity>
            }
          />

          <ScrollView style={styles.modalContent}>
            {selectedData.color?.full ? (
              <View style={styles.modalDetailSection}>
               

                {/* Color Harmony Score */}
                <View style={styles.modalColorHarmonySection}>
                  <Text style={[styles.modalSectionTitle, { color: theme.text.primary }]}>Color Harmony</Text>
                  <View style={styles.modalHarmonyDisplay}>
                    {renderProgressRing(
                      safeAnalysisResults.colors.harmony_rating * 100,
                      120,
                      12,
                      theme.primary
                    )}
                    <View style={styles.modalHarmonyInfo}>
                      <Text style={[styles.modalHarmonyDescription, { color: theme.text.secondary }]}>
                        {safeAnalysisResults.colors.harmony_assessment ||
                          "Colors work well together to create a cohesive and visually appealing outfit."}
                      </Text>
                    </View>
                  </View>
                </View>

                {/* Complete Palette Display */}
                <View style={styles.modalPaletteSection}>
                  <Text style={[styles.modalSectionTitle, { color: theme.text.primary }]}>
                    Complete Color Palette
                  </Text>
                  <View style={styles.modalPaletteDisplay}>
                    {safeAnalysisResults.colors.palette && (
                      <Text style={[styles.modalPaletteType, { color: theme.text.primary }]}>
                        {safeAnalysisResults.colors.palette}
                      </Text>
                    )}
                    <View style={styles.modalPaletteGrid}>
                      <View style={styles.modalPrimaryColorSection}>
                        <Text style={[styles.modalPaletteLabel, { color: theme.text.secondary }]}>Primary</Text>
                        <View
                          style={[
                            styles.modalPaletteColor,
                            {
                              backgroundColor: getValidColor(
                                safeAnalysisResults.colors.primary,
                                safeAnalysisResults.colors.primaryHex
                              ),
                            },
                          ]}
                        />
                        <Text style={[styles.modalPaletteColorName, { color: theme.text.primary }]}>
                          {safeAnalysisResults.colors.primary}
                        </Text>
                      </View>
                      {safeAnalysisResults.colors.secondary &&
                        safeAnalysisResults.colors.secondary.length > 0 && (
                          <View style={styles.modalSecondaryColorsSection}>
                            <Text style={[styles.modalPaletteLabel, { color: theme.text.secondary }]}>
                              Secondary Colors
                            </Text>
                            <View style={styles.modalSecondaryGrid}>
                              {safeAnalysisResults.colors.secondary
                                .slice(0, 4)
                                .map((color, index) => (
                                  <View
                                    key={index}
                                    style={styles.modalSecondaryColorItem}
                                  >
                                    <View
                                      style={[
                                        styles.modalSecondaryColor,
                                        {
                                          backgroundColor: getValidColor(
                                            color,
                                            safeAnalysisResults.colors.secondaryHex?.[index]
                                          ),
                                        },
                                      ]}
                                    />
                                    <Text
                                      style={[styles.modalSecondaryColorName, { color: theme.text.secondary }]}
                                    >
                                      {color}
                                    </Text>
                                  </View>
                                ))}
                            </View>
                          </View>
                        )}
                    </View>
                  </View>
                </View>

                {/* Color Harmony Improvement Tips */}
                {(safeAnalysisResults.suggestions && safeAnalysisResults.suggestions.length > 0) ? (
                  <View style={styles.modalHarmonyTips}>
                    <Text style={[styles.modalInfoLabel, { color: theme.text.primary }]}>Style Recommendations</Text>
                    <View style={styles.modalTipsList}>
                      {safeAnalysisResults.suggestions.slice(0, 3).map((suggestion, index) => {
                        const suggestionText = typeof suggestion === 'object' ? suggestion.text || String(suggestion) : suggestion;
                        return (
                          <Text key={index} style={[styles.modalTipItem, { color: theme.text.primary }]}>
                            • {suggestionText}
                          </Text>
                        );
                      })}
                    </View>
                  </View>
                ) : (
                  <View style={styles.modalHarmonyTips}>
                    <Text style={[styles.modalInfoLabel, { color: theme.text.primary }]}>General Color Tips</Text>
                    <View style={styles.modalTipsList}>
                      <Text style={[styles.modalTipItem, { color: theme.text.primary }]}>
                        • Try adding a complementary accent color through accessories
                      </Text>
                      <Text style={[styles.modalTipItem, { color: theme.text.primary }]}>
                        • Consider varying the saturation levels for more visual depth
                      </Text>
                      <Text style={[styles.modalTipItem, { color: theme.text.primary }]}>
                        • Use the 60-30-10 rule: 60% dominant, 30% secondary, 10% accent
                      </Text>
                    </View>
                  </View>
                )}
              </View>
            ) : selectedData.color && (
              <View style={styles.modalDetailSection}>
                {/* Individual Color Display */}
                {selectedData.color.color && (
                  <View style={styles.modalColorDisplay}>
                    <View
                      style={[
                        styles.modalColorCircle,
                        {
                          backgroundColor:
                            selectedData.color.color?.toLowerCase(),
                        },
                      ]}
                    />
                    <Text style={[styles.modalColorName, { color: theme.text.primary }]}>
                      {selectedData.color.color}
                    </Text>
                    <Text style={[styles.modalColorDescription, { color: theme.text.secondary }]}>
                      {selectedData.color.description}
                    </Text>
                  </View>
                )}

                {/* Complete Palette Display */}
                {selectedData.color.palette && (
                  <View style={styles.modalPaletteSection}>
                    <Text style={[styles.modalSectionTitle, { color: theme.text.primary }]}>
                      Complete Color Palette
                    </Text>
                    <View style={styles.modalPaletteDisplay}>
                      <Text style={[styles.modalPaletteType, { color: theme.text.primary }]}>
                        {selectedData.color.palette}
                      </Text>
                      <View style={styles.modalPaletteGrid}>
                        <View style={styles.modalPrimaryColorSection}>
                          <Text style={[styles.modalPaletteLabel, { color: theme.text.secondary }]}>Primary</Text>
                          <View
                            style={[
                              styles.modalPaletteColor,
                              {
                                backgroundColor: getValidColor(
                                  safeAnalysisResults.colors.primary, 
                                  safeAnalysisResults.colors.primaryHex
                                ),
                              },
                            ]}
                          />
                          <Text style={[styles.modalPaletteColorName, { color: theme.text.primary }]}>
                            {safeAnalysisResults.colors.primary}
                          </Text>
                        </View>
                        {safeAnalysisResults.colors.secondary &&
                          safeAnalysisResults.colors.secondary.length > 0 && (
                            <View style={styles.modalSecondaryColorsSection}>
                              <Text style={[styles.modalPaletteLabel, { color: theme.text.secondary }]}>
                                Secondary Colors
                              </Text>
                              <View style={styles.modalSecondaryGrid}>
                                {safeAnalysisResults.colors.secondary
                                  .slice(0, 4)
                                  .map((color, index) => (
                                    <View
                                      key={index}
                                      style={styles.modalSecondaryColorItem}
                                    >
                                      <View
                                        style={[
                                          styles.modalSecondaryColor,
                                          {
                                            backgroundColor: getValidColor(
                                              color,
                                              safeAnalysisResults.colors.secondaryHex?.[index]
                                            ),
                                          },
                                        ]}
                                      />
                                      <Text
                                        style={[styles.modalSecondaryColorName, { color: theme.text.secondary }]}
                                      >
                                        {color}
                                      </Text>
                                    </View>
                                  ))}
                              </View>
                            </View>
                          )}
                      </View>
                    </View>
                  </View>
                )}
              </View>
            )}

            {/* Color Harmony Analysis */}
            {(selectedData.color?.harmony !== undefined ||
              selectedData.color?.percentage) && (
              <View style={styles.modalDetailSection}>
                <Text style={[styles.modalSectionTitle, { color: theme.text.primary }]}>
                  Color Harmony Analysis
                </Text>
                <View style={styles.modalHarmonyDisplay}>
                  {renderProgressRing(
                    selectedData.color.percentage ||
                      safeAnalysisResults.colors.harmony_rating * 100,
                    120,
                    12,
                    theme.primary
                  )}
                  <View style={styles.modalHarmonyInfo}>
                    <Text style={[styles.modalHarmonyText, { color: theme.text.primary }]}>
                      {safeAnalysisResults.colors.harmony_assessment ||
                        `Your color choices have ${(selectedData.color.percentage ||
                          safeAnalysisResults.colors.harmony_rating * 100) > 80
                          ? "excellent"
                          : (selectedData.color.percentage ||
                              safeAnalysisResults.colors.harmony_rating * 100) >
                            60
                          ? "good"
                          : "moderate"} harmony`}
                    </Text>
                    <Text style={[styles.modalHarmonyDescription, { color: theme.text.secondary }]}>
                      {selectedData.color.description ||
                        safeAnalysisResults.colors.harmony_assessment ||
                        "Colors work well together to create a cohesive and visually appealing outfit."}
                    </Text>
                  </View>
                </View>

                {/* Harmony Improvement Tips */}
                <View style={styles.modalHarmonyTips}>
                  <Text style={[styles.modalInfoLabel, { color: theme.text.primary }]}>Improvement Tips</Text>
                  <View style={styles.modalTipsList}>
                    <Text style={[styles.modalTipItem, { color: theme.text.primary }]}>
                      • Try adding a complementary accent color through
                      accessories
                    </Text>
                    <Text style={[styles.modalTipItem, { color: theme.text.primary }]}>
                      • Consider varying the saturation levels for more visual
                      depth
                    </Text>
                    <Text style={[styles.modalTipItem, { color: theme.text.primary }]}>
                      • Use the 60-30-10 rule: 60% dominant, 30% secondary, 10%
                      accent
                    </Text>
                  </View>
                </View>
              </View>
            )}
          </ScrollView>
        </View>
      </Modal>

      {/* Style Details Modal */}
      <Modal
        visible={modals.styleDetails}
        animationType="slide"
        presentationStyle="formSheet"
        onRequestClose={() => closeModal("style")}
      >
        <View style={[styles.modalContainer, { backgroundColor: theme.background }]}>
          <View style={[styles.modalDragIndicator, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.20)' : 'rgba(0,0,0,0.15)' }]} />
          <AppHeader
            title="Style Analysis"
            onBackPress={() => closeModal("style")}
            backgroundColor={theme.surface}
            titleColor={theme.text.primary}
            backButtonColor={theme.primary}
            style={styles.modalAppHeader}
            showBackButton={false}
            rightComponent={
              <TouchableOpacity
                style={[styles.modalCloseButton, {
                  borderWidth: 1,
                  borderColor: isDarkMode ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.10)',
                  backgroundColor: theme.surface,
                }]}
                onPress={() => closeModal("style")}
              >
                <Text style={[styles.modalCloseButtonText, { color: theme.text.secondary }]}>✕</Text>
              </TouchableOpacity>
            }
          />

          <ScrollView style={styles.modalContent}>
            {selectedData.style && (
              <View style={styles.modalDetailSection}>
                {/* Style Category Display */}
                {selectedData.style.category && (
                  <View style={styles.modalStyleDisplay}>
                    <View style={[styles.modalStyleIcon, { backgroundColor: `${theme.primary}15` }]}>
                      <StyleIcon size={48} color={theme.primary} />
                    </View>
                    <Text style={[styles.modalStyleName, { color: theme.text.primary }]}>
                      {(selectedData.style.category || 'Unknown').replace(/_/g, " ")}
                    </Text>
                    <Text style={[styles.modalStyleDescription, { color: theme.text.secondary }]}>
                      {selectedData.style.description ||
                        "Your primary style category based on outfit analysis"}
                    </Text>
                  </View>
                )}

                {/* Fit Assessment Section */}
                {selectedData.style.fit && (
                  <View style={styles.modalFitSection}>
                    <View style={styles.modalFitHeader}>
                      <View style={[styles.modalFitIcon, { backgroundColor: theme.success }]}>
                        <CheckIcon size={24} color={theme.white} />
                      </View>
                      <Text style={[styles.modalFitTitle, { color: theme.text.primary }]}>Fit Assessment</Text>
                    </View>

                    {safeAnalysisResults.fit?.assessment && (
                      <Text style={[styles.modalFitAssessment, { color: theme.text.primary }]}>
                        {safeAnalysisResults.fit.assessment}
                      </Text>
                    )}

                    {safeAnalysisResults.fit?.details &&
                      safeAnalysisResults.fit.details.length > 0 && (
                        <View style={styles.modalFitDetailsList}>
                          <Text style={[styles.modalInfoLabel, { color: theme.text.primary }]}>Fit Details</Text>
                          {safeAnalysisResults.fit.details.map(
                            (detail, index) => (
                              <View
                                key={index}
                                style={styles.modalFitDetailItem}
                              >
                                <View style={[styles.modalFitDetailDot, { backgroundColor: theme.success }]} />
                                <Text style={[styles.modalFitDetailText, { color: theme.text.primary }]}>
                                  {detail}
                                </Text>
                              </View>
                            )
                          )}
                        </View>
                      )}
                  </View>
                )}

                {/* Style Characteristics */}
                <View style={styles.modalInfoCards}>
                  <View style={[styles.modalInfoCard, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.8)', borderLeftColor: theme.primary }]}>
                    <Text style={[styles.modalInfoLabel, { color: theme.text.primary }]}>
                      Style Characteristics
                    </Text>
                    <Text style={[styles.modalInfoText, { color: theme.text.secondary }]}>
                      {safeAnalysisResults.style.category ===
                        "Business_Casual" ||
                      safeAnalysisResults.style.category === "Business Casual"
                        ? "This professional style balances formality with comfort, featuring structured pieces that maintain a polished appearance while allowing for flexibility in daily activities."
                        : safeAnalysisResults.style.category === "Casual"
                        ? "A relaxed and comfortable style that emphasizes ease of movement and practical functionality while maintaining a put-together appearance."
                        : safeAnalysisResults.style.category ===
                            "Smart_Casual" ||
                          safeAnalysisResults.style.category === "Smart Casual"
                        ? "This versatile style combines casual comfort with refined elements, perfect for situations that require a polished yet approachable look."
                        : "Your style combines various elements to create a unique aesthetic that reflects your personal preferences and lifestyle needs."}
                    </Text>
                  </View>

                  {/* Style Elements */}
                  {safeAnalysisResults.style.elements &&
                    safeAnalysisResults.style.elements.length > 0 && (
                      <View style={[styles.modalInfoCard, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.8)', borderLeftColor: theme.primary }]}>
                        <Text style={[styles.modalInfoLabel, { color: theme.text.primary }]}>
                          Key Style Elements
                        </Text>
                        <View style={styles.modalStyleElementsGrid}>
                          {safeAnalysisResults.style.elements.map(
                            (element, index) => (
                              <View
                                key={index}
                                style={[styles.modalStyleElementBadge, { backgroundColor: `${theme.primary}15` }]}
                              >
                                <Text style={[styles.modalStyleElementText, { color: theme.primary }]}>
                                  {(element || 'Unknown').replace(/_/g, " ")}
                                </Text>
                              </View>
                            )
                          )}
                        </View>
                      </View>
                    )}

                  {/* Occasion and Formality */}
                  <View style={[styles.modalInfoCard, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.8)', borderLeftColor: theme.primary }]}>
                    <Text style={[styles.modalInfoLabel, { color: theme.text.primary }]}>Best Occasions</Text>
                    <Text style={[styles.modalInfoText, { color: theme.text.secondary }]}>
                      {(safeAnalysisResults.style.occasion ||
                        safeAnalysisResults.occasion) &&
                        `Perfect for ${(
                          safeAnalysisResults.style.occasion ||
                          safeAnalysisResults.occasion ||
                          'casual'
                        ).replace(/_/g, " ")} occasions. `}
                      {safeAnalysisResults.style.formality &&
                        `Formality level: ${safeAnalysisResults.style.formality}.`}
                      {!safeAnalysisResults.style.occasion &&
                        !safeAnalysisResults.occasion &&
                        "Versatile style suitable for various occasions and settings."}
                    </Text>
                  </View>

                  {/* Style Recommendations */}
                  <View style={[styles.modalInfoCard, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.8)', borderLeftColor: theme.primary }]}>
                    <Text style={[styles.modalInfoLabel, { color: theme.text.primary }]}>
                      Style Enhancement Tips
                    </Text>
                    <Text style={[styles.modalInfoText, { color: theme.text.secondary }]}>
                      {safeAnalysisResults.style.category ===
                        "Business_Casual" ||
                      safeAnalysisResults.style.category === "Business Casual"
                        ? "To enhance this style, focus on quality fabrics, proper fit, and subtle accessories. Consider adding a blazer or structured jacket for more formal occasions."
                        : "Experiment with layering, textures, and accessories to add visual interest while maintaining the overall aesthetic. Focus on pieces that can be mixed and matched for versatility."}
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
        presentationStyle="formSheet"
        onRequestClose={() => closeModal("suggestion")}
      >
        <View style={[styles.modalContainer, { backgroundColor: theme.background }]}>
          <View style={[styles.modalDragIndicator, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.20)' : 'rgba(0,0,0,0.15)' }]} />
          <AppHeader
            title={selectedData.suggestion?.category ? `${selectedData.suggestion.category} Tips` : "Style Suggestions"}
            onBackPress={() => closeModal("suggestion")}
            backgroundColor={theme.surface}
            titleColor={theme.text.primary}
            backButtonColor={theme.primary}
            style={styles.modalAppHeader}
            showBackButton={false}
            rightComponent={
              <TouchableOpacity
                style={[styles.modalCloseButton, {
                  borderWidth: 1,
                  borderColor: isDarkMode ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.10)',
                  backgroundColor: theme.surface,
                }]}
                onPress={() => closeModal("suggestion")}
              >
                <Text style={[styles.modalCloseButtonText, { color: theme.text.secondary }]}>✕</Text>
              </TouchableOpacity>
            }
          />

          <ScrollView style={styles.modalContent}>
            {selectedData.suggestion?.all ? (
              <View style={styles.modalDetailSection}>
                {/* Overview Card */}
                <View style={styles.modalSuggestionsOverview}>
                  <View style={styles.modalOverviewIcon}>
                    <Text style={styles.modalOverviewEmoji}>🎯</Text>
                  </View>
                  <View style={styles.modalOverviewContent}>
                    <Text style={[styles.modalOverviewTitle, { color: theme.text.primary }]}>
                      {selectedData.suggestion.all.length} Personalized
                      Recommendations
                    </Text>
                    <Text style={[styles.modalOverviewSubtitle, { color: theme.text.secondary }]}>
                      AI-powered styling tips based on your outfit analysis
                    </Text>
                  </View>
                </View>

                {/* Categorized Suggestions */}
                <Text style={styles.modalSectionTitle}>
                  All Recommendations
                </Text>
                {selectedData.suggestion.all.map((suggestion, index) => {
                  const suggestionText =
                    typeof suggestion === "object"
                      ? suggestion.text || String(suggestion)
                      : suggestion;
                  const getSuggestionCategory = (text) => {
                    const lowerText = text.toLowerCase();
                    if (
                      lowerText.includes("color") ||
                      lowerText.includes("shade")
                    )
                      return { icon: "🎨", label: "Color", color: COLORS.mint };
                    if (lowerText.includes("fit") || lowerText.includes("size"))
                      return {
                        icon: "📏",
                        label: "Fit",
                        color: COLORS.warning,
                      };
                    if (
                      lowerText.includes("accessory") ||
                      lowerText.includes("jewelry")
                    )
                      return {
                        icon: "💎",
                        label: "Accessories",
                        color: COLORS.accent,
                      };
                    if (
                      lowerText.includes("style") ||
                      lowerText.includes("look")
                    )
                      return {
                        icon: "✨",
                        label: "Style",
                        color: COLORS.primary,
                      };
                    return {
                      icon: "💡",
                      label: "General",
                      color: COLORS.success,
                    };
                  };
                  const category = getSuggestionCategory(suggestionText);

                  return (
                    <View
                      key={index}
                      style={styles.modalEnhancedSuggestionCard}
                    >
                      <View style={styles.modalSuggestionHeader}>
                        <View style={styles.modalSuggestionNumber}>
                          <Text style={styles.modalSuggestionNumberText}>
                            {index + 1}
                          </Text>
                        </View>
                        <View
                          style={[
                            styles.modalSuggestionCategoryBadge,
                            { backgroundColor: `${category.color}15` },
                          ]}
                        >
                          <Text style={styles.modalSuggestionCategoryEmoji}>
                            {category.icon}
                          </Text>
                          <Text
                            style={[
                              styles.modalSuggestionCategoryText,
                              { color: category.color },
                            ]}
                          >
                            {category.label}
                          </Text>
                        </View>
                      </View>
                      <View style={styles.modalSuggestionContentEnhanced}>
                        <Text style={styles.modalSuggestionText}>
                          {suggestionText}
                        </Text>
                        <View style={styles.modalSuggestionActions}>
                          <View style={styles.modalDifficultyIndicator}>
                            <Text style={styles.modalDifficultyLabel}>
                              Difficulty:
                            </Text>
                            <Text style={styles.modalDifficultyValue}>
                              Easy
                            </Text>
                          </View>
                          <View style={styles.modalImpactIndicator}>
                            <Text style={styles.modalImpactLabel}>Impact:</Text>
                            <View style={styles.modalImpactStars}>
                              {[1, 2, 3].map((star) => (
                                <Text
                                  key={star}
                                  style={[
                                    styles.modalImpactStar,
                                    {
                                      color:
                                        index < 2
                                          ? COLORS.warning
                                          : COLORS.text.secondary,
                                    },
                                  ]}
                                >
                                  ★
                                </Text>
                              ))}
                            </View>
                          </View>
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>
            ) : (
              selectedData.suggestion?.suggestion && (
                <View style={styles.modalDetailSection}>
                  {/* Single Suggestion Detail */}
                  <View style={styles.modalSingleSuggestionHeader}>
                    <View style={styles.modalSingleSuggestionBadge}>
                      <Text style={styles.modalSingleSuggestionNumber}>
                        #{selectedData.suggestion.index}
                      </Text>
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
                    <Text style={styles.modalSuggestionDetailText}>
                      {selectedData.suggestion.suggestion}
                    </Text>
                    <Text style={styles.modalSuggestionDetailDescription}>
                      {selectedData.suggestion.description}
                    </Text>

                    <View style={styles.modalSuggestionTips}>
                      <Text style={styles.modalInfoLabel}>How to Apply</Text>
                      <Text style={styles.modalInfoText}>
                        {selectedData.suggestion.suggestion.includes(
                          "accessory"
                        )
                          ? "Consider adding a statement piece like a watch, necklace, or scarf to create visual interest and elevate your overall look."
                          : selectedData.suggestion.suggestion.includes("color")
                          ? "Experiment with complementary colors or different shades to enhance your outfit's visual appeal and create better harmony."
                          : "Try implementing this suggestion gradually and observe how it changes your overall appearance and confidence."}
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
                            Identify the specific area mentioned in the
                            suggestion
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
              )
            )}
          </ScrollView>
        </View>
      </Modal>

      {/* Trends Details Modal */}
      <Modal
        visible={modals.trendDetails}
        animationType="slide"
        presentationStyle="formSheet"
        onRequestClose={() => closeModal("trend")}
      >
        <View style={[styles.modalContainer, { backgroundColor: theme.background }]}>
          <View style={[styles.modalDragIndicator, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.20)' : 'rgba(0,0,0,0.15)' }]} />
          <AppHeader
            title="Trend Analysis"
            onBackPress={() => closeModal("trend")}
            backgroundColor={theme.surface}
            titleColor={theme.text.primary}
            backButtonColor={theme.primary}
            style={styles.modalAppHeader}
            showBackButton={false}
            rightComponent={
              <TouchableOpacity
                style={[styles.modalCloseButton, {
                  borderWidth: 1,
                  borderColor: isDarkMode ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.10)',
                  backgroundColor: theme.surface,
                }]}
                onPress={() => closeModal("trend")}
              >
                <Text style={[styles.modalCloseButtonText, { color: theme.text.secondary }]}>✕</Text>
              </TouchableOpacity>
            }
          />

          <ScrollView style={styles.modalContent}>
            {selectedData.trend?.all ? (
              <View style={styles.modalDetailSection}>
              

                {/* Individual Trend Cards */}
                <Text style={styles.modalSectionTitle}>
                  All Trend Matches
                </Text>
                {selectedData.trend.trends.map((trend, index) => {
                  const matchPercentage = Math.round(trend.match * 100);
                  return (
                    <View
                      key={index}
                      style={styles.modalTrendCard}
                    >
                      <View style={styles.modalTrendCardHeader}>
                        <View style={styles.modalTrendNumber}>
                          <Text style={styles.modalTrendNumberText}>
                            {index + 1}
                          </Text>
                        </View>
                        <View style={styles.modalTrendCardContent}>
                          <Text style={styles.modalTrendCardTitle}>
                            {(trend.name || 'Unknown').replace(/_/g, " ")}
                          </Text>
                          {trend.seasonality && (
                            <Text style={styles.modalTrendCardSeason}>
                              {trend.seasonality}
                            </Text>
                          )}
                        </View>
                        <View style={styles.modalTrendCardMatch}>
                          <Text style={styles.modalTrendCardMatchText}>
                            {matchPercentage}%
                          </Text>
                        </View>
                      </View>
                      <View style={styles.modalTrendProgressContainer}>
                        <View style={styles.modalTrendProgressBar}>
                          <View
                            style={[
                              styles.modalTrendProgressFill,
                              { width: `${matchPercentage}%` },
                            ]}
                          />
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>
            ) : selectedData.trend?.trend ? (
              <View style={styles.modalDetailSection}>
                <View style={styles.modalTrendDisplay}>
                  <View style={styles.modalTrendIcon}>
                    <TrendingUpIcon size={48} color={COLORS.accent} />
                  </View>
                  <Text style={styles.modalTrendName}>
                    {(selectedData.trend.trend.name || 'Unknown').replace(/_/g, " ")}
                  </Text>
                  <Text style={styles.modalTrendMatch}>
                    {selectedData.trend.matchPercentage}% Match
                  </Text>
                  <Text style={styles.modalTrendDescription}>
                    {selectedData.trend.description}
                  </Text>
                </View>

                <View style={styles.modalInfoCards}>
                  <View style={styles.modalInfoCard}>
                    <Text style={styles.modalInfoLabel}>Trend Details</Text>
                    <Text style={styles.modalInfoText}>
                      This trend is currently popular and aligns well with your
                      personal style preferences.
                      {selectedData.trend.trend.seasonality &&
                        ` Best suited for ${selectedData.trend.trend.seasonality}.`}
                    </Text>
                  </View>

                  <View style={styles.modalInfoCard}>
                    <Text style={styles.modalInfoLabel}>How to Enhance</Text>
                    <Text style={styles.modalInfoText}>
                      To better align with this trend, consider adding key
                      pieces or adjusting proportions that emphasize the trend's
                      core elements.
                    </Text>
                  </View>
                </View>
              </View>
            ) : (
              selectedData.trend?.count !== undefined && (
                <View style={styles.modalDetailSection}>
                  <Text style={styles.modalSectionTitle}>Trend Overview</Text>
                  <View style={styles.modalTrendOverview}>
                    <Text style={styles.modalTrendCount}>
                      {selectedData.trend.count} Trend
                      {selectedData.trend.count !== 1 ? "s" : ""} Matched
                    </Text>
                    <Text style={styles.modalTrendOverviewText}>
                      {selectedData.trend.description}
                    </Text>
                  </View>
                </View>
              )
            )}
          </ScrollView>
        </View>
      </Modal>

      {/* AI Chat Modal */}
      <AIChatModal
        visible={modals.chatModal}
        onClose={() => setModals(prev => ({ ...prev, chatModal: false }))}
        outfitId={safeAnalysisResults?.outfit_id || safeAnalysisResults?.id}
        outfitData={safeAnalysisResults}
      />

        <Modal
          visible={showShareCard}
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={() => setShowShareCard(false)}
        >
          <ShareableScoreCard
            analysisResults={safeAnalysisResults}
            onClose={() => setShowShareCard(false)}
          />
        </Modal>
    </View>
    </ErrorBoundary>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },

  // Header Statistics Cards
  statsContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 2,
    paddingHorizontal: 0,
    gap: 2,
  },
  statCard: {
    width: '31%',
    padding: 16,
    alignItems: "center",
    height: 150,
    justifyContent: "center",
    borderRadius: 12,
  },
  statCardHorizontal: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-start",
    paddingVertical: 20,
  },
  statIconContainer: {
    width: 48,
    height: 48,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 12,
  },
  statValue: {
    fontSize: 13,
    fontWeight: "600",
    letterSpacing: 0,
    marginBottom: 4,
    textAlign: "center",
  },
  statLabel: {
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.3,
    textAlign: "center",
  },
  statCardLeft: {
    marginRight: 16,
    alignItems: "left",
    justifyContent: "center",
  },
  statCardRight: {
    flex: 1,
    alignItems: "flex-start",
  },

  // Infographic Sections
  infographicSection: {
    padding: 20,
    marginBottom: 2,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 20,
  },
  sectionIconContainer: {
    width: 40,
    height: 40,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  subsectionTitle: {
    fontSize: 14,
    fontWeight: "500",
    letterSpacing: 0,
    marginBottom: 12,
  },

  // Fit Assessment Styles
  fitAssessmentCard: {
    borderRadius: 12,
    padding: 20,
    marginBottom: 16,
  },
  fitScoreContainer: {
    flexDirection: "row",
    alignItems: "center",
  },
  fitScoreBadge: {
    width: 40,
    height: 40,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 16,
  },
  fitScoreText: {
    fontSize: 20,
    fontWeight: "600",
    letterSpacing: 0,
  },
  fitAssessmentText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 20,
  },
  fitDetailsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  fitDetailCard: {
    width: "98%",
    padding: 16,
    marginBottom: 2,
    flexDirection: "row",
    alignItems: "center",
  },
  fitDetailIcon: {
    marginRight: 12,
  },
  fitDetailDot: {
    width: 6,
    height: 6,
  },
  fitDetailText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 20,
  },

  // Style Profile Styles
  styleProfileGrid: {
    marginBottom: 16,
  },
  styleMainCard: {
    borderRadius: 12,
    padding: 20,
    marginBottom: 2,
    alignItems: "center",
  },
  styleMainTitle: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.3,
    marginBottom: 8,
  },
  styleMainValue: {
    fontSize: 22,
    fontWeight: "600",
    letterSpacing: 0,
    textAlign: "center",
  },
  styleAttributesContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 2,
  },
  styleAttributeCard: {
    flex: 1,
    borderRadius: 12,
    padding: 16,
    alignItems: "center",
  },
  attributeLabel: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.3,
    marginBottom: 8,
  },
  attributeValue: {
    fontSize: 14,
    fontWeight: "500",
    letterSpacing: 0,
    textAlign: "center",
  },

  // New Style Assessment Card
  styleAssessmentCard: {
    borderRadius: 12,
    padding: 20,
    marginBottom: 2,
  },
  styleScoreContainer: {
    flexDirection: "row",
    alignItems: "center",
  },
  styleScoreBadge: {
    width: 40,
    height: 40,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 16,
  },
  styleAssessmentContent: {
    flex: 1,
  },
  styleAssessmentText: {
    fontSize: 16,
    fontWeight: "500",
    letterSpacing: 0,
    lineHeight: 24,
  },
  styleAssessmentSubtext: {
    fontSize: 13,
    marginTop: 4,
  },

  // Style Details Grid (individual cards)
  styleDetailsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 2,
  },
  styleDetailCard: {
    width: "48%",
    borderRadius: 8,
    padding: 16,
    marginBottom: 2,
    flexDirection: "row",
    alignItems: "center",
  },
  styleDetailIcon: {
    width: 32,
    height: 32,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  styleDetailContent: {
    flex: 1,
  },
  styleDetailLabel: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.3,
    marginBottom: 4,
  },
  styleDetailValue: {
    fontSize: 13,
    fontWeight: "500",
    letterSpacing: 0,
  },
  elementsSection: {
    marginTop: 16,
  },
  elementsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  elementTag: {
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
  },
  elementText: {
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.3,
  },

  // Color Analysis Styles
  harmonyHighlight: {
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
  },
  harmonyHighlightText: {
    fontSize: 14,
    lineHeight: 22,
    fontStyle: "italic",
  },
  colorAnalysisGrid: {
    flexDirection: "row",
    justifyContent: "space-between",
  },

  // Enhanced Harmony Score Styles
  enhancedHarmonyContainer: {
    marginBottom: 20,
  },
  harmonyScoreCardEnhanced: {
    padding: 20,
  },
  harmonyScoreContent: {
    flexDirection: "row",
    alignItems: "center",
  },
  harmonyScoreLeft: {
    marginRight: 20,
  },
  harmonyScoreRight: {
    flex: 1,
  },
  harmonyScoreTitle: {
    fontSize: 14,
    fontWeight: "500",
    letterSpacing: 0,
    marginBottom: 6,
  },
  harmonyScoreDescription: {
    fontSize: 13,
    lineHeight: 20,
    marginBottom: 12,
  },
  harmonyTapHint: {
    flexDirection: "row",
    alignItems: "center",
  },

  // Enhanced Progress Ring Styles
  enhancedProgressContainer: {
    alignItems: "center",
    justifyContent: "center",
  },
  enhancedProgressRing: {
    position: "relative",
    alignItems: "center",
    justifyContent: "center",
  },
  enhancedProgressBackground: {
    position: "absolute",
  },
  enhancedProgressFill: {
    position: "absolute",
  },
  enhancedProgressCenter: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
  },
  enhancedProgressPercentage: {
    fontSize: 24,
    fontWeight: "700",
    letterSpacing: 0,
    marginBottom: 2,
  },
  enhancedProgressLabel: {
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.3,
  },
  progressGlow: {
    position: "absolute",
    zIndex: -1,
  },

  // Enhanced Color Palette Styles
  colorPaletteSection: {
    padding: 20,
  },
  paletteHeaderEnhanced: {
    marginBottom: 20,
  },
  paletteHeaderContent: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  paletteHeaderLeft: {
    flex: 1,
  },
  enhancedColorSwatchContainer: {
    gap: 20,
  },
  primaryColorSection: {
    alignItems: "center",
    paddingBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(0, 0, 0, 0.05)",
  },
  colorSectionLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: COLORS.text.secondary,
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: 12,
  },
  primaryColorDisplay: {
    alignItems: "center",
  },
  secondaryColorSection: {
    alignItems: "center",
  },
  secondaryColorsEnhancedGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 12,
  },

  // Enhanced Color Chip Styles
  enhancedColorChip: {
    alignItems: "center",
    padding: 8,
    minWidth: 70,
  },
  primaryEnhancedChip: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    minWidth: 90,
  },
  enhancedColorChipWrapper: {
    position: "relative",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  enhancedColorChipCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.8)',
  },
  primaryEnhancedSize: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 3,
  },
  enhancedColorChipGlow: {
    position: "absolute",
    width: 70,
    height: 70,
    borderRadius: 35,
    zIndex: -1,
  },
  enhancedColorChipBorder: {
    position: "absolute",
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "rgba(0, 0, 0, 0.1)",
  },
  enhancedColorChipLabel: {
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.3,
    textAlign: "center",
  },
  primaryEnhancedLabel: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.3,
    marginBottom: 2,
  },
  primaryEnhancedSubtext: {
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.3,
  },

  // Enhanced Suggestions Styles
  quickTipsBanner: {
    flexDirection: "row",
    alignItems: "center",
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
    backgroundColor: "rgba(67, 160, 71, 0.15)",
    justifyContent: "center",
    alignItems: "center",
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
    fontWeight: "700",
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
    fontWeight: "700",
    color: COLORS.white,
    letterSpacing: 0.5,
  },

  // Enhanced Suggestions Container
  enhancedSuggestionsContainer: {
    gap: 2,
  },

  // Enhanced Suggestion Card
  enhancedSuggestionCard: {
    borderRadius: 12,
    overflow: "hidden",
    position: "relative",
  },
  suggestionPriorityIndicator: {
    position: "absolute",
    top: 16,
    right: 16,
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
    zIndex: 2,
  },
  suggestionPriorityText: {
    fontSize: 12,
    fontWeight: "800",
    color: COLORS.white,
  },

  // Enhanced Suggestion Content
  enhancedSuggestionContent: {
    padding: 20,
  },
  suggestionCategoryHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 16,
  },
  suggestionCategoryIcon: {
    width: 36,
    height: 36,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  suggestionCategoryEmoji: {
    fontSize: 18,
  },
  suggestionCategoryLabel: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.3,
    flex: 1,
  },
  suggestionDifficultyBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 20,
    borderWidth: 1,
  },
  suggestionDifficultyText: {
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.3,
  },

  // Main Content
  suggestionMainContent: {
    marginBottom: 16,
  },
  enhancedSuggestionText: {
    fontSize: 14,
    fontWeight: "400",
    lineHeight: 22,
    marginBottom: 12,
  },
  readMoreButton: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
  },
  readMoreText: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.3,
    marginRight: 4,
  },

  // Action Footer
  suggestionActionFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: "rgba(0, 0, 0, 0.06)",
  },
  suggestionImpactIndicator: {
    flexDirection: "row",
    alignItems: "center",
  },
  impactDots: {
    flexDirection: "row",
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
    backgroundColor: "rgba(67, 160, 71, 0.2)",
  },
  impactLabel: {
    fontSize: 12,
    color: COLORS.text.secondary,
    fontWeight: "500",
  },
  tryItButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
  },
  tryItButtonText: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.3,
  },

  // See All Suggestions Card
  seeAllSuggestionsCard: {
    padding: 20,
    borderWidth: 1,
  },
  seeAllSuggestionsContent: {
    flexDirection: "row",
    alignItems: "center",
  },
  seeAllSuggestionsLeft: {
    flex: 1,
  },
  seeAllSuggestionsTitle: {
    fontSize: 16,
    fontWeight: "700",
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
    backgroundColor: "rgba(33, 150, 243, 0.1)",
    justifyContent: "center",
    alignItems: "center",
  },

  // Legacy styles maintained for compatibility
  suggestionsGrid: {
    gap: 16,
  },
  suggestionCard: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 16,
    flexDirection: "row",
    alignItems: "flex-start",
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 2,
    marginBottom: 12,
  },

  // Legacy styles maintained for compatibility
  harmonyScoreCard: {
    width: "30%",
    alignItems: "center",
  },
  circularScoreContainer: {
    alignItems: "center",
  },
  circularProgress: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: "rgba(33, 150, 243, 0.1)",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 12,
  },
  circularProgressInner: {
    alignItems: "center",
  },
  circularScoreText: {
    fontSize: 18,
    fontWeight: "bold",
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
    alignSelf: "stretch",
  },
  colorPaletteCard: {
    width: "65%",
  },
  paletteHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  paletteTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: COLORS.text.primary,
    marginBottom: 4,
  },
  paletteSubtitle: {
    fontSize: 14,
    color: COLORS.text.secondary,
    marginBottom: 16,
  },
  colorSwatchContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  primaryColorSwatch: {
    alignItems: "center",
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
    fontWeight: "600",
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
    flexDirection: "row",
    flexWrap: "wrap",
  },
  enhancedColorChip: {
    alignItems: "center",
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
    textAlign: "center",
  },

  // Trends Styles
  trendsContainer: {
    gap: 12,
  },
  trendCard: {
    backgroundColor: "rgba(196, 75, 140, 0.05)",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "rgba(196, 75, 140, 0.1)",
  },
  trendCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },
  trendIconContainer: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(196, 75, 140, 0.1)",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  trendInfo: {
    flex: 1,
  },
  trendTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: COLORS.text.primary,
    textTransform: "capitalize",
  },
  trendSeason: {
    fontSize: 12,
    color: COLORS.text.secondary,
    marginTop: 2,
  },
  trendScore: {
    alignItems: "center",
  },
  trendPercentage: {
    fontSize: 18,
    fontWeight: "bold",
    color: COLORS.accent,
  },
  trendProgressContainer: {
    marginTop: 8,
  },
  trendProgressBar: {
    height: 8,
    backgroundColor: "rgba(196, 75, 140, 0.1)",
    borderRadius: 4,
    overflow: "hidden",
  },
  trendProgressFill: {
    height: "100%",
    backgroundColor: COLORS.accent,
    borderRadius: 4,
  },

  // Suggestions Styles
  suggestionsGrid: {
    gap: 12,
  },
  suggestionCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: "rgba(67, 160, 71, 0.05)",
    borderRadius: 12,
    padding: 16,
    borderLeftWidth: 3,
    borderLeftColor: COLORS.success,
  },
  suggestionIconContainer: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "rgba(67, 160, 71, 0.1)",
    justifyContent: "center",
    alignItems: "center",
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
    flexDirection: "row",
    marginBottom: 24,
    paddingHorizontal: 4,
  },
  saveButton: {
    flex: 1,
    backgroundColor: COLORS.primary,
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: "center",
    marginRight: 8,
    flexDirection: "row",
    justifyContent: "center",
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  chatButton: {
    flex: 1,
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: "center",
    marginHorizontal: 4,
    flexDirection: "row",
    justifyContent: "center",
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
    alignItems: "center",
    marginHorizontal: 4,
    flexDirection: "row",
    justifyContent: "center",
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
    fontWeight: "bold",
  },
  chatButtonText: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: "bold",
  },
  detailsButtonText: {
    color: COLORS.primary,
    fontSize: 16,
    fontWeight: "bold",
  },
  shareButton: {
    flex: 1,
    backgroundColor: COLORS.white,
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: "center",
    marginLeft: 8,
    borderWidth: 2,
    borderColor: COLORS.lightGray,
    flexDirection: "row",
    justifyContent: "center",
  },
  shareButtonText: {
    color: COLORS.text.primary,
    fontSize: 16,
    fontWeight: "600",
  },

  // Enhanced Interactive Elements
  tapIndicator: {
    marginTop: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: "rgba(33, 150, 243, 0.1)",
    borderRadius: 12,
  },
  tapText: {
    fontSize: 10,
    color: COLORS.primary,
    fontWeight: "500",
    textAlign: "center",
  },
  sectionExpandButton: {
    marginLeft: "auto",
    padding: 8,
    borderRadius: 20,
    backgroundColor: "rgba(0, 0, 0, 0.05)",
  },
  harmonyHighlightHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  paletteHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },

  // Enhanced Color Chip Styles
  colorChipWrapper: {
    position: "relative",
    alignItems: "center",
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
    position: "absolute",
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: "rgba(33, 150, 243, 0.15)",
    top: -9,
    left: -9,
    zIndex: -1,
  },
  primaryColorLabel: {
    fontWeight: "600",
    color: COLORS.text.primary,
  },
  primaryColorSubtext: {
    fontSize: 10,
    color: COLORS.primary,
    fontWeight: "500",
    marginTop: 2,
  },

  // Enhanced Progress Ring Styles
  progressRing: {
    position: "relative",
    justifyContent: "center",
    alignItems: "center",
  },
  progressRingBackground: {
    position: "absolute",
  },
  progressRingFill: {
    position: "absolute",
  },
  progressRingCenter: {
    justifyContent: "center",
    alignItems: "center",
  },
  progressRingText: {
    fontSize: 16,
    fontWeight: "bold",
  },

  // Enhanced Graphic Icon Styles
  graphicIconContainer: {
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    position: "relative",
    marginBottom: 12,
  },
  graphicIconGlow: {
    position: "absolute",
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
    backgroundColor: "rgba(196, 75, 140, 0.1)",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: COLORS.accent,
  },
  trendCardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 8,
  },
  trendCardHint: {
    fontSize: 12,
    color: COLORS.text.secondary,
    fontStyle: "italic",
  },

  // Enhanced Suggestion Styles
  suggestionContent: {
    flex: 1,
  },
  suggestionFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 8,
  },
  suggestionHint: {
    fontSize: 11,
    color: COLORS.text.secondary,
    fontStyle: "italic",
  },
  viewMoreCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "rgba(33, 150, 243, 0.08)",
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: "rgba(33, 150, 243, 0.2)",
    borderStyle: "dashed",
  },
  viewMoreText: {
    fontSize: 14,
    color: COLORS.primary,
    fontWeight: "600",
  },
  statCardLeft: {
    marginRight: 16,
    alignItems: "flex-start",
    justifyContent: "center",
  },
  statCardRight: {
    flex: 1,
    alignItems: "flex-start",
  },

  // Compact Analysis Components
  compactAnalysisContainer: {
    gap: 12,
  },
  compactSummaryCard: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  compactSummaryIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "rgba(67, 160, 71, 0.1)",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 16,
  },
  compactSummaryContent: {
    flex: 1,
  },
  compactSummaryTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: COLORS.text.primary,
    marginBottom: 4,
  },
  compactSummarySubtitle: {
    fontSize: 14,
    color: COLORS.text.secondary,
  },
  compactSummaryAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  compactSummaryActionText: {
    fontSize: 14,
    color: COLORS.primary,
    fontWeight: "500",
  },

  // Modal Trends Styles
  modalTrendsOverview: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(156, 39, 176, 0.08)",
    borderRadius: 20,
    padding: 20,
    marginBottom: 24,
    borderLeftWidth: 5,
    borderLeftColor: COLORS.accent,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  modalColorOverview: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(0, 150, 136, 0.08)",
    borderRadius: 20,
    padding: 20,
    marginBottom: 24,
    borderLeftWidth: 5,
    borderLeftColor: COLORS.mint,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  modalOverviewIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "rgba(67, 160, 71, 0.15)",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 18,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  modalOverviewEmoji: {
    fontSize: 28,
  },
  modalOverviewContent: {
    flex: 1,
  },
  modalOverviewTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: COLORS.text.primary,
    marginBottom: 4,
  },
  modalOverviewSubtitle: {
    fontSize: 14,
    color: COLORS.text.secondary,
  },
  modalColorHarmonySection: {
    marginBottom: 24,
  },

  // Modal Container and Basic Styles
  modalContainer: {
    flex: 1,
    backgroundColor: COLORS.white,
    paddingTop: 8, // Add space for drag indicator
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 8,
  },
  modalAppHeader: {
    borderBottomWidth: 1,
    borderBottomColor: "rgba(0, 0, 0, 0.08)",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
    backgroundColor: COLORS.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  modalCloseButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: `${COLORS.text.secondary}10`,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: COLORS.text.secondary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
    borderWidth: 1,
    borderColor: "rgba(0, 0, 0, 0.05)",
  },
  modalCloseButtonText: {
    fontSize: 20,
    fontWeight: "600",
    color: COLORS.text.secondary,
    lineHeight: 20,
  },
  modalContent: {
    flex: 1,
    paddingHorizontal: 24,
    paddingVertical: 20,
    paddingBottom: 40, // Extra bottom padding for better scrolling
    backgroundColor: COLORS.white,
  },
  modalDetailSection: {
    marginBottom: 32,
  },
  modalSectionTitle: {
    fontSize: 24,
    fontWeight: "800",
    color: COLORS.text.primary,
    marginBottom: 20,
    letterSpacing: 0.3,
  },

  // Modal Color Styles
  modalColorDisplay: {
    alignItems: "center",
    padding: 32,
    backgroundColor: "rgba(0, 150, 136, 0.05)",
    borderRadius: 20,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: "rgba(0, 150, 136, 0.1)",
  },
  modalColorCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    marginBottom: 16,
    borderWidth: 3,
    borderColor: COLORS.white,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 4,
  },
  modalColorName: {
    fontSize: 24,
    fontWeight: "700",
    color: COLORS.text.primary,
    marginBottom: 8,
  },
  modalColorDescription: {
    fontSize: 16,
    color: COLORS.text.secondary,
    textAlign: "center",
  },
  modalPaletteSection: {
    marginBottom: 24,
  },
  modalPaletteDisplay: {
    backgroundColor: "rgba(0, 150, 136, 0.05)",
    borderRadius: 20,
    padding: 24,
    borderWidth: 1,
    borderColor: "rgba(0, 150, 136, 0.1)",
  },
  modalPaletteType: {
    fontSize: 18,
    fontWeight: "600",
    color: COLORS.text.primary,
    marginBottom: 16,
    textAlign: "center",
  },
  modalPaletteGrid: {
    gap: 20,
  },
  modalPrimaryColorSection: {
    alignItems: "center",
    paddingBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(0, 0, 0, 0.1)",
  },
  modalPaletteLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.text.secondary,
    marginBottom: 12,
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  modalPaletteColor: {
    width: 60,
    height: 60,
    borderRadius: 30,
    marginBottom: 8,
    borderWidth: 2,
    borderColor: COLORS.white,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  modalPaletteColorName: {
    fontSize: 16,
    fontWeight: "600",
    color: COLORS.text.primary,
  },
  modalSecondaryColorsSection: {
    alignItems: "center",
  },
  modalSecondaryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 16,
  },
  modalSecondaryColorItem: {
    alignItems: "center",
  },
  modalSecondaryColor: {
    width: 40,
    height: 40,
    borderRadius: 20,
    marginBottom: 4,
    borderWidth: 2,
    borderColor: COLORS.white,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 1,
  },
  modalSecondaryColorName: {
    fontSize: 12,
    fontWeight: "500",
    color: COLORS.text.secondary,
    textAlign: "center",
  },
  modalHarmonyDisplay: {
    alignItems: "center",
    padding: 24,
    backgroundColor: "rgba(76, 175, 80, 0.05)",
    borderRadius: 16,
    marginBottom: 20,
  },
  modalHarmonyInfo: {
    alignItems: "center",
    marginTop: 16,
  },
  modalHarmonyText: {
    fontSize: 18,
    fontWeight: "600",
    color: COLORS.text.primary,
    marginBottom: 8,
    textAlign: "center",
  },
  modalHarmonyDescription: {
    fontSize: 14,
    color: COLORS.text.secondary,
    textAlign: "center",
    lineHeight: 20,
  },
  modalHarmonyTips: {
    backgroundColor: "rgba(76, 175, 80, 0.05)",
    borderRadius: 12,
    padding: 16,
  },
  modalTipsList: {
    gap: 8,
  },
  modalTipItem: {
    fontSize: 14,
    color: COLORS.text.primary,
    lineHeight: 20,
  },
  modalInfoLabel: {
    fontSize: 16,
    fontWeight: "600",
    color: COLORS.text.primary,
    marginBottom: 8,
  },
  modalInfoText: {
    fontSize: 14,
    color: COLORS.text.secondary,
    lineHeight: 20,
  },
  modalInfoCards: {
    gap: 16,
  },
  modalInfoCard: {
    backgroundColor: "rgba(255, 255, 255, 0.8)",
    borderRadius: 16,
    padding: 20,
    borderLeftWidth: 4,
    borderLeftColor: COLORS.primary,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },

  // Modal Style Styles
  modalStyleDisplay: {
    alignItems: "center",
    padding: 32,
    backgroundColor: "rgba(33, 150, 243, 0.05)",
    borderRadius: 20,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: "rgba(33, 150, 243, 0.1)",
  },
  modalStyleIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: `${COLORS.primary}15`,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 16,
  },
  modalStyleName: {
    fontSize: 24,
    fontWeight: "700",
    color: COLORS.text.primary,
    marginBottom: 8,
    textAlign: "center",
  },
  modalStyleDescription: {
    fontSize: 16,
    color: COLORS.text.secondary,
    textAlign: "center",
  },
  modalFitSection: {
    backgroundColor: "rgba(76, 175, 80, 0.05)",
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
  },
  modalFitHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 16,
  },
  modalFitIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.success,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  modalFitTitle: {
    fontSize: 18,
    fontWeight: "600",
    color: COLORS.text.primary,
  },
  modalFitAssessment: {
    fontSize: 16,
    color: COLORS.text.primary,
    lineHeight: 22,
    marginBottom: 16,
  },
  modalFitDetailsList: {
    gap: 12,
  },
  modalFitDetailItem: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  modalFitDetailDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.success,
    marginTop: 7,
    marginRight: 12,
  },
  modalFitDetailText: {
    flex: 1,
    fontSize: 14,
    color: COLORS.text.primary,
    lineHeight: 20,
  },
  modalStyleElementsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  modalStyleElementBadge: {
    backgroundColor: `${COLORS.primary}15`,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  modalStyleElementText: {
    fontSize: 12,
    fontWeight: "500",
    color: COLORS.primary,
  },

  // Modal Suggestions Styles
  modalSuggestionsOverview: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(76, 175, 80, 0.08)",
    borderRadius: 20,
    padding: 20,
    marginBottom: 24,
    borderLeftWidth: 5,
    borderLeftColor: COLORS.success,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  modalEnhancedSuggestionCard: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
    borderLeftWidth: 4,
    borderLeftColor: COLORS.success,
  },
  modalSuggestionHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },
  modalSuggestionNumber: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.success,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  modalSuggestionNumberText: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.white,
  },
  modalSuggestionCategoryBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 4,
  },
  modalSuggestionCategoryEmoji: {
    fontSize: 14,
  },
  modalSuggestionCategoryText: {
    fontSize: 12,
    fontWeight: "600",
  },
  modalSuggestionContentEnhanced: {
    flex: 1,
  },
  modalSuggestionText: {
    fontSize: 14,
    color: COLORS.text.primary,
    lineHeight: 20,
    marginBottom: 12,
  },
  modalSuggestionActions: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  modalDifficultyIndicator: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  modalDifficultyLabel: {
    fontSize: 12,
    color: COLORS.text.secondary,
  },
  modalDifficultyValue: {
    fontSize: 12,
    fontWeight: "600",
    color: COLORS.success,
  },
  modalImpactIndicator: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  modalImpactLabel: {
    fontSize: 12,
    color: COLORS.text.secondary,
  },
  modalImpactStars: {
    flexDirection: "row",
    gap: 2,
  },
  modalImpactStar: {
    fontSize: 12,
  },
  modalSingleSuggestionHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 20,
    gap: 12,
  },
  modalSingleSuggestionBadge: {
    backgroundColor: COLORS.success,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  modalSingleSuggestionNumber: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.white,
  },
  modalSingleSuggestionCategory: {
    backgroundColor: `${COLORS.success}15`,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  modalSingleSuggestionCategoryText: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.success,
  },
  modalSuggestionDetail: {
    gap: 20,
  },
  modalSuggestionDetailText: {
    fontSize: 18,
    fontWeight: "600",
    color: COLORS.text.primary,
    lineHeight: 24,
  },
  modalSuggestionDetailDescription: {
    fontSize: 16,
    color: COLORS.text.secondary,
    lineHeight: 22,
  },
  modalSuggestionTips: {
    backgroundColor: "rgba(76, 175, 80, 0.05)",
    borderRadius: 12,
    padding: 16,
  },
  modalActionSteps: {
    backgroundColor: "rgba(33, 150, 243, 0.05)",
    borderRadius: 12,
    padding: 16,
  },
  modalStepsList: {
    gap: 12,
  },
  modalStep: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  modalStepNumber: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  modalStepNumberText: {
    fontSize: 12,
    fontWeight: "600",
    color: COLORS.white,
  },
  modalStepText: {
    flex: 1,
    fontSize: 14,
    color: COLORS.text.primary,
    lineHeight: 20,
  },

  // Modal Trend Styles  
  modalTrendDisplay: {
    alignItems: "center",
    padding: 24,
    backgroundColor: "rgba(156, 39, 176, 0.05)",
    borderRadius: 16,
    marginBottom: 20,
  },
  modalTrendIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: `${COLORS.accent}15`,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 16,
  },
  modalTrendName: {
    fontSize: 24,
    fontWeight: "700",
    color: COLORS.text.primary,
    marginBottom: 8,
    textAlign: "center",
  },
  modalTrendMatch: {
    fontSize: 18,
    fontWeight: "600",
    color: COLORS.accent,
    marginBottom: 8,
  },
  modalTrendDescription: {
    fontSize: 16,
    color: COLORS.text.secondary,
    textAlign: "center",
  },
  modalTrendOverview: {
    backgroundColor: "rgba(156, 39, 176, 0.05)",
    borderRadius: 12,
    padding: 16,
  },
  modalTrendCount: {
    fontSize: 18,
    fontWeight: "600",
    color: COLORS.text.primary,
    marginBottom: 8,
  },
  modalTrendOverviewText: {
    fontSize: 14,
    color: COLORS.text.secondary,
    lineHeight: 20,
  },
  modalTrendCard: {
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    shadowColor: "#000",
    shadowOffset: {
      width: 0,
      height: 1,
    },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
  },
  modalTrendCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },
  modalTrendNumber: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.accent,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  modalTrendNumberText: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.white,
  },
  modalTrendCardContent: {
    flex: 1,
  },
  modalTrendCardTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: COLORS.text.primary,
    marginBottom: 2,
  },
  modalTrendCardSeason: {
    fontSize: 12,
    color: COLORS.text.secondary,
    textTransform: "capitalize",
  },
  modalTrendCardMatch: {
    backgroundColor: `${COLORS.accent}15`,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  modalTrendCardMatchText: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.accent,
  },
  modalTrendProgressContainer: {
    height: 4,
    backgroundColor: `${COLORS.accent}20`,
    borderRadius: 2,
    overflow: "hidden",
  },
  modalTrendProgressBar: {
    height: "100%",
    backgroundColor: `${COLORS.accent}20`,
    borderRadius: 2,
  },
  modalTrendProgressFill: {
    height: "100%",
    backgroundColor: COLORS.accent,
    borderRadius: 2,
  },

  // Modal Drag Indicator
  modalDragIndicator: {
    width: 48,
    height: 5,
    backgroundColor: "rgba(0, 0, 0, 0.15)",
    borderRadius: 3,
    alignSelf: "center",
    marginTop: 16,
    marginBottom: 12,
  },

  // Additional Modal Enhancement Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    justifyContent: "flex-end",
  },
  modalContentWrapper: {
    backgroundColor: COLORS.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: "90%",
    minHeight: "50%",
  },
  // Ask the Mirror Button Styles
  askMirrorSection: {
    marginTop: 10,
    marginBottom: 24,
    paddingHorizontal: 0,
  },
  askMirrorButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  askMirrorButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.white,
  },
  askMirrorButtonSubtext: {
    fontSize: 12,
    fontWeight: '400',
    color: COLORS.white,
    opacity: 0.8,
    marginTop: 2,
  },
  simpleSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    paddingHorizontal: 4,
  },
  simpleSuggestionsContainer: {
    flexDirection: 'column',
    gap: 8,
  },
  simpleSuggestionCard: {
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.lightGray,
    shadowColor: COLORS.black,
    shadowOffset: {
      width: 0,
      height: 1,
    },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  simpleSuggestionText: {
    fontSize: 14,
    color: COLORS.text.secondary,
    lineHeight: 20,
  },

  // Main Horizontal Cards Styles
  mainHorizontalScroll: {
    marginBottom: 20,
    paddingTop: 8, // Space for top shadows
    paddingBottom: 12, // Space for bottom shadows
  },
  mainHorizontalScrollContainer: {
    paddingLeft: 12, // Space for left shadows
    paddingRight: 32, // Space for right shadows
    paddingVertical: 4, // Additional vertical padding for shadows
  },
  mainCard: {
    backgroundColor: COLORS.white,
    borderRadius: 20,
    padding: 20,
    marginRight: 16,
    marginLeft: 4, // Extra margin for left shadow
    width: screenWidth - 80, // Adjusted for padding and margins
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
  },
  cardParagraph: {
    fontSize: 14,
    color: COLORS.text.secondary,
    lineHeight: 20,
    textAlign: 'left',
  },

  // Card Indicator Styles
  cardIndicatorContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 12,
    marginBottom: 8,
  },
  cardIndicatorDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.lightGray,
    marginHorizontal: 4,
  },
  cardIndicatorDotActive: {
    backgroundColor: COLORS.primary,
    width: 20,
    borderRadius: 10,
  },
  headerSaveButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 20,
  },

  // Enhanced Quick Summary Styles
  quickSummaryContainer: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 20,
    marginHorizontal: 4,
    marginBottom: 20,
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
  },
  quickSummaryTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 16,
    textAlign: 'center',
  },
  enhancedStatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 20,
    gap: 12,
  },
  enhancedStatCard: {
    flex: 1,
    backgroundColor: COLORS.backgroundSecondary,
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.gray[100],
  },
  enhancedStatIcon: {
    marginBottom: 8,
  },
  enhancedStatEmoji: {
    fontSize: 24,
  },
  enhancedStatLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.text.secondary,
    marginBottom: 4,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  enhancedStatValue: {
    fontSize: 20,
    fontWeight: 'bold',
    color: COLORS.primary,
    marginBottom: 8,
  },
  miniRatingBar: {
    width: '100%',
    height: 4,
    backgroundColor: COLORS.gray[200],
    borderRadius: 2,
    overflow: 'hidden',
  },
  miniRatingFill: {
    height: '100%',
    backgroundColor: COLORS.success,
    borderRadius: 2,
  },
  quickHighlights: {
    flexDirection: 'column',
    gap: 12,
    marginBottom: 20,
  },
  highlightCard: {
    backgroundColor: COLORS.primary + '10',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.primary + '20',
  },
  highlightLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.primary,
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  highlightText: {
    fontSize: 13,
    color: COLORS.text.primary,
    lineHeight: 18,
    fontStyle: 'italic',
  },
  // Style Card with Full Image Content
  imageCard: {
    padding: 0,
    overflow: 'hidden',
  },
  fullCardImage: {
    width: '100%',
    height: '100%',
    borderRadius: 16,
  },
  viewMoreButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 16,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  viewMoreText: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.white,
  },

  // Progress Bars Section Styles
  progressBarsContainer: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 20,
    marginHorizontal: 5,
    marginBottom: 10,
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
  },
  progressBarsTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 20,
    textAlign: 'center',
  },
  progressBarItem: {
    marginBottom: 20,
    backgroundColor: COLORS.backgroundSecondary,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 14,
  },
  progressBarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  progressBarIconContainer: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: COLORS.white,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  progressBarLabelContainer: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressBarLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.text.primary,
  },
  progressBarValue: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.primary,
  },
  progressBarTrack: {
    height: 5,
    backgroundColor: COLORS.gray[200],
    borderRadius: 5,
    overflow: 'hidden',
    marginBottom: 8,
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 5,
  },
  progressBarFillAppeal: {
    backgroundColor: COLORS.success,
  },
  progressBarFillBody: {
    backgroundColor: COLORS.primary,
  },
  progressBarFillOccasion: {
    backgroundColor: COLORS.accent,
  },
  progressBarDescription: {
    fontSize: 14,
    color: COLORS.text.secondary,
    lineHeight: 20,
    fontStyle: 'italic',
  },
  
  // No Data Container Styles
  noDataContainer: {
    alignItems: 'center',
    paddingVertical: 40,
    paddingHorizontal: 20,
  },
  noDataText: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.text.primary,
    textAlign: 'center',
    marginBottom: 8,
    lineHeight: 24,
  },
  noDataSubtext: {
    fontSize: 14,
    color: COLORS.text.secondary,
    textAlign: 'center',
    lineHeight: 20,
    opacity: 0.8,
  },
  backendInsightsContainer: {
    gap: 16,
  },
  insightItem: {
    backgroundColor: COLORS.backgroundSecondary,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 14,
  },
  insightHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  insightIconContainer: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: COLORS.white,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  insightLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.text.primary,
    flex: 1,
  },
  insightText: {
    fontSize: 14,
    color: COLORS.text.secondary,
    lineHeight: 21,
    paddingLeft: 0,
  },
  wardrobeSuggestions: {
    marginTop: 20,
    marginBottom: 20,
    marginHorizontal: 0,
  },
  scoreContextCard: {
    backgroundColor: 'rgba(184, 126, 168, 0.08)',
    borderRadius: 12,
    padding: 14,
    marginTop: 8,
    marginBottom: 8,
    borderLeftWidth: 3,
    borderLeftColor: COLORS.primary,
  },
  scoreContextText: {
    fontSize: 14,
    color: COLORS.text.primary,
    lineHeight: 20,
    fontStyle: 'italic',
  },
  shareScoreButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(184, 126, 168, 0.1)',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: COLORS.primary,
    alignSelf: 'flex-end',
    marginTop: 8,
    marginBottom: 8,
  },
  shareScoreButtonText: {
    fontSize: 13,
    color: COLORS.primary,
    fontWeight: '600',
  },
});

export default InsightsScreen;
