import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Dimensions,
  ScrollView
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../../utils/ThemeContext';
import Logger from '../../utils/logger';

const { width } = Dimensions.get('window');

const QuickScoreResult = ({
  result,
  onDetailedAnalysis,
  onClose,
  showUpgradePrompt = true,
  remainingQuota = 0
}) => {
  const { theme, isDarkMode } = useTheme();
  const [animatedValues] = useState({
    overall: new Animated.Value(0),
    colorHarmony: new Animated.Value(0),
    styleCohesion: new Animated.Value(0),
    fitProportion: new Animated.Value(0)
  });

  React.useEffect(() => {
    // Animate score bars when component mounts
    const animations = Object.keys(animatedValues).map((key, index) => {
      const scoreKey = key === 'overall' ? 'overall' : 
                      key === 'colorHarmony' ? 'color_harmony' :
                      key === 'styleCohesion' ? 'style_cohesion' : 'fit_proportion';
      
      const targetValue = result?.scores?.[scoreKey]?.value || 0;
      
      return Animated.timing(animatedValues[key], {
        toValue: targetValue / 10, // Normalize to 0-1
        duration: 1000 + (index * 200), // Staggered animation
        useNativeDriver: false,
      });
    });

    Animated.stagger(200, animations).start();
  }, [result]);

  if (!result || !result.scores) {
    Logger.warn('QuickScoreResult: No result data provided');
    return null;
  }

  const { scores, detected_items = [], processing_time_ms = 0 } = result;
  const overallScore = scores.overall?.value || 0;
  const confidence = scores.overall?.confidence || 0;
  const percentile = scores.overall?.percentile || 0;

  const getScoreGradient = (score) => {
    if (score >= 8) return [theme.success, theme.success + 'CC'];
    if (score >= 6) return [theme.warning, theme.warning + 'CC'];
    return [theme.error, theme.error + 'CC'];
  };

  const renderStars = (score) => {
    const fullStars = Math.floor(score / 2);
    const hasHalfStar = (score % 2) >= 1;
    const stars = [];

    for (let i = 0; i < 5; i++) {
      if (i < fullStars) {
        stars.push(
          <MaterialCommunityIcons key={i} name="star" size={16} color="#FFD700" />
        );
      } else if (i === fullStars && hasHalfStar) {
        stars.push(
          <MaterialCommunityIcons key={i} name="star-half-full" size={16} color="#FFD700" />
        );
      } else {
        stars.push(
          <MaterialCommunityIcons key={i} name="star-outline" size={16} color="#DDD" />
        );
      }
    }

    return <View style={styles.starsContainer}>{stars}</View>;
  };

  const renderScoreBar = (label, scoreData, animatedValue, analysisText) => {
    const score = scoreData?.value || 0;
    const scoreWidth = animatedValue.interpolate({
      inputRange: [0, 1],
      outputRange: ['0%', `${Math.min(100, score * 10)}%`],
    });

    return (
      <View style={styles.scoreBarContainer}>
        <View style={styles.scoreBarHeader}>
          <Text style={[styles.scoreBarLabel, { color: theme.text.primary }]}>{label}</Text>
          <Text style={[styles.scoreBarValue, { color: theme.text.primary }]}>
            {score.toFixed(1)}/10
          </Text>
        </View>
        <View style={[styles.scoreBarTrack, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)' }]}>
          <Animated.View
            style={[
              styles.scoreBarFill,
              {
                width: scoreWidth,
                backgroundColor: theme.primary
              }
            ]}
          />
        </View>
        {analysisText && (
          <Text style={[styles.scoreAnalysis, { color: theme.text.secondary }]}>{analysisText}</Text>
        )}
      </View>
    );
  };

  const renderDetectedItem = (item, index) => {
    const categoryIcons = {
      'top': 'tshirt-crew-outline',
      'bottom': 'human-male',
      'footwear': 'shoe-formal',
      'accessory': 'watch',
      'outerwear': 'hanger',
    };

    const icon = categoryIcons[item.category] || 'shirt';
    const confidence = Math.round((item.confidence || 0) * 100);

    return (
      <View key={index} style={[styles.detectedItem, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.06)' : '#F8F9FA' }]}>
        <View style={[styles.itemIcon, { backgroundColor: theme.surface }]}>
          <MaterialCommunityIcons name={icon} size={20} color={theme.primary} />
        </View>
        <View style={styles.itemInfo}>
          <Text style={[styles.itemType, { color: theme.text.primary }]}>
            {item.color} {item.type?.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
          </Text>
          <Text style={[styles.itemConfidence, { color: theme.text.secondary }]}>{confidence}% confidence</Text>
        </View>
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.surface }]}>
      {/* Header */}
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Text style={[styles.title, { color: theme.text.primary }]}>Quick Rating</Text>
        <TouchableOpacity onPress={onClose} style={styles.closeButton}>
          <MaterialCommunityIcons name="close" size={24} color={theme.text.primary} />
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        {/* Overall Score Section */}
        <LinearGradient
          colors={getScoreGradient(overallScore)}
          style={styles.overallScoreContainer}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
        >
          <Text style={styles.overallScoreTitle}>Overall Score</Text>
          <View style={styles.overallScoreContent}>
            <Text style={styles.overallScoreValue}>
              {overallScore.toFixed(1)}
            </Text>
            <Text style={styles.overallScoreMax}>/10</Text>
          </View>
          {renderStars(overallScore)}
          <View style={styles.overallScoreDetails}>
            <Text style={styles.percentileText}>
              Better than {percentile}% of outfits
            </Text>
            <Text style={styles.confidenceText}>
              {Math.round(confidence * 100)}% confidence
            </Text>
          </View>
          
          {/* Progress Bar */}
          <View style={styles.overallProgressTrack}>
            <Animated.View 
              style={[
                styles.overallProgressFill,
                { 
                  width: animatedValues.overall.interpolate({
                    inputRange: [0, 1],
                    outputRange: ['0%', `${Math.min(100, overallScore * 10)}%`],
                  })
                }
              ]} 
            />
          </View>
        </LinearGradient>

        {/* Score Breakdown */}
        <View style={styles.breakdownContainer}>
          <Text style={[styles.breakdownTitle, { color: theme.text.primary }]}>Breakdown</Text>
          
          {renderScoreBar(
            'Color Harmony', 
            scores.color_harmony, 
            animatedValues.colorHarmony,
            scores.color_harmony?.analysis
          )}
          
          {renderScoreBar(
            'Style Match', 
            scores.style_cohesion, 
            animatedValues.styleCohesion,
            scores.style_cohesion?.analysis
          )}
          
          {renderScoreBar(
            'Fit & Proportion', 
            scores.fit_proportion, 
            animatedValues.fitProportion,
            scores.fit_proportion?.analysis
          )}
        </View>

        {/* Detected Items */}
        {detected_items.length > 0 && (
          <View style={styles.detectedItemsContainer}>
            <Text style={[styles.detectedItemsTitle, { color: theme.text.primary }]}>
              Detected Items ({detected_items.length})
            </Text>
            {detected_items.map(renderDetectedItem)}
          </View>
        )}

        {/* Quick Insights */}
        {result.quick_insights && result.quick_insights.length > 0 && (
          <View style={styles.insightsContainer}>
            <Text style={[styles.insightsTitle, { color: theme.text.primary }]}>Quick Tips</Text>
            {result.quick_insights.map((insight, index) => (
              <View key={index} style={styles.insightItem}>
                <Text style={[styles.insightBullet, { color: theme.primary }]}>•</Text>
                <Text style={[styles.insightText, { color: theme.text.primary }]}>{insight}</Text>
              </View>
            ))}
          </View>
        )}

        {/* Performance Info */}
        <View style={styles.performanceInfo}>
          <Text style={[styles.performanceText, { color: theme.text.secondary }]}>
            Analyzed in {processing_time_ms}ms using AI fashion models
          </Text>
        </View>

        {/* Upgrade Prompt */}
        {showUpgradePrompt && (
          <TouchableOpacity 
            style={styles.upgradePrompt}
            onPress={onDetailedAnalysis}
            activeOpacity={0.8}
          >
            <LinearGradient
              colors={['#6366F1', '#8B5CF6']}
              style={styles.upgradeGradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
            >
              <View style={styles.upgradeAction}>
                <Text style={styles.upgradeButtonText}>
                  Get Detailed Analysis
                </Text>
                {remainingQuota > 0 && (
                  <Text style={styles.quotaRemaining}>
                    ({remainingQuota} free left)
                  </Text>
                )}
              </View>
              <Text style={styles.upgradeDescription}>
                Get personalized recommendations, trend analysis, and styling tips
              </Text>
            </LinearGradient>
          </TouchableOpacity>
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    maxHeight: '90%'
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 16,
    borderBottomWidth: 1,
  },
  title: {
    fontSize: 20,
    fontWeight: '600',
  },
  closeButton: {
    padding: 8,
  },
  content: {
    flex: 1
  },
  overallScoreContainer: {
    margin: 20,
    padding: 24,
    alignItems: 'center',
    borderRadius: 12,
  },
  overallScoreTitle: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    color: 'rgba(255,255,255,0.7)',
    marginBottom: 12
  },
  overallScoreContent: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginBottom: 8
  },
  overallScoreValue: {
    fontSize: 48,
    fontWeight: '600',
    color: 'white'
  },
  overallScoreMax: {
    fontSize: 24,
    fontWeight: '500',
    color: 'rgba(255,255,255,0.8)',
    marginLeft: 4
  },
  starsContainer: {
    flexDirection: 'row',
    marginBottom: 16
  },
  overallScoreDetails: {
    alignItems: 'center',
    marginBottom: 16
  },
  percentileText: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.9)',
    marginBottom: 4
  },
  confidenceText: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.7)'
  },
  overallProgressTrack: {
    width: '100%',
    height: 6,
    backgroundColor: 'rgba(255,255,255,0.3)',
    borderRadius: 3,
  },
  overallProgressFill: {
    height: '100%',
    backgroundColor: 'white',
    borderRadius: 3,
  },
  breakdownContainer: {
    paddingHorizontal: 20,
    marginBottom: 24,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  breakdownTitle: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    marginBottom: 16
  },
  scoreBarContainer: {
    marginBottom: 16
  },
  scoreBarHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8
  },
  scoreBarLabel: {
    fontSize: 14,
    fontWeight: '500',
  },
  scoreBarValue: {
    fontSize: 14,
    fontWeight: '600',
  },
  scoreBarTrack: {
    height: 6,
    overflow: 'hidden',
    borderRadius: 3,
  },
  scoreBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  scoreAnalysis: {
    fontSize: 12,
    marginTop: 4
  },
  detectedItemsContainer: {
    paddingHorizontal: 20,
    marginBottom: 24,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  detectedItemsTitle: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    marginBottom: 12
  },
  detectedItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    marginBottom: 8,
    borderRadius: 8,
  },
  itemIcon: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
    borderRadius: 8,
  },
  itemInfo: {
    flex: 1
  },
  itemType: {
    fontSize: 14,
    fontWeight: '500',
    textTransform: 'capitalize'
  },
  itemConfidence: {
    fontSize: 12,
    marginTop: 2
  },
  insightsContainer: {
    paddingHorizontal: 20,
    marginBottom: 24,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  insightsTitle: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    marginBottom: 12
  },
  insightItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 8
  },
  insightBullet: {
    fontSize: 16,
    marginRight: 8,
    marginTop: 2
  },
  insightText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20
  },
  performanceInfo: {
    paddingHorizontal: 20,
    marginBottom: 20
  },
  performanceText: {
    fontSize: 12,
    textAlign: 'center',
    fontStyle: 'italic'
  },
  upgradePrompt: {
    marginHorizontal: 20,
    marginBottom: 20,
    overflow: 'hidden',
    borderRadius: 12,
  },
  upgradeGradient: {
    flexDirection: 'column',
    padding: 20,
    gap: 8,
    borderRadius: 12,
  },
  upgradeDescription: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.85)',
    lineHeight: 18
  },
  upgradeAction: {
    alignItems: 'flex-start'
  },
  upgradeButtonText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    color: 'white'
  },
  quotaRemaining: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.8)',
    marginTop: 2
  }
});

export default QuickScoreResult;