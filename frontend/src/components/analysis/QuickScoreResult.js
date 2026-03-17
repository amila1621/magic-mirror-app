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
import { COLORS } from '../../constants/colors';
import Logger from '../../utils/logger';

const { width } = Dimensions.get('window');

const QuickScoreResult = ({ 
  result, 
  onDetailedAnalysis, 
  onClose, 
  showUpgradePrompt = true,
  remainingQuota = 0 
}) => {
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

  const getScoreColor = (score) => {
    if (score >= 8) return '#4CAF50';
    if (score >= 6) return '#FF9800';
    return '#F44336';
  };

  const getScoreGradient = (score) => {
    if (score >= 8) return ['#4CAF50', '#66BB6A'];
    if (score >= 6) return ['#FF9800', '#FFB74D'];
    return ['#F44336', '#EF5350'];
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
          <Text style={styles.scoreBarLabel}>{label}</Text>
          <Text style={styles.scoreBarValue}>
            {score.toFixed(1)}/10
          </Text>
        </View>
        <View style={styles.scoreBarTrack}>
          <Animated.View 
            style={[
              styles.scoreBarFill, 
              { 
                width: scoreWidth,
                backgroundColor: getScoreColor(score)
              }
            ]} 
          />
        </View>
        {analysisText && (
          <Text style={styles.scoreAnalysis}>{analysisText}</Text>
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
      <View key={index} style={styles.detectedItem}>
        <View style={styles.itemIcon}>
          <MaterialCommunityIcons name={icon} size={20} color={COLORS.primary} />
        </View>
        <View style={styles.itemInfo}>
          <Text style={styles.itemType}>
            {item.color} {item.type?.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
          </Text>
          <Text style={styles.itemConfidence}>{confidence}% confidence</Text>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>Quick Rating</Text>
        <TouchableOpacity onPress={onClose} style={styles.closeButton}>
          <MaterialCommunityIcons name="close" size={24} color={COLORS.text} />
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
          <Text style={styles.breakdownTitle}>Breakdown</Text>
          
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
            <Text style={styles.detectedItemsTitle}>
              Detected Items ({detected_items.length})
            </Text>
            {detected_items.map(renderDetectedItem)}
          </View>
        )}

        {/* Quick Insights */}
        {result.quick_insights && result.quick_insights.length > 0 && (
          <View style={styles.insightsContainer}>
            <Text style={styles.insightsTitle}>Quick Tips</Text>
            {result.quick_insights.map((insight, index) => (
              <View key={index} style={styles.insightItem}>
                <Text style={styles.insightBullet}>•</Text>
                <Text style={styles.insightText}>{insight}</Text>
              </View>
            ))}
          </View>
        )}

        {/* Performance Info */}
        <View style={styles.performanceInfo}>
          <Text style={styles.performanceText}>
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
              <MaterialCommunityIcons name="crown-outline" size={24} color="white" />
              <View style={styles.upgradeContent}>
                <Text style={styles.upgradeTitle}>Want Detailed AI Insights?</Text>
                <Text style={styles.upgradeDescription}>
                  Get personalized recommendations, trend analysis, and styling tips
                </Text>
              </View>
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
            </LinearGradient>
          </TouchableOpacity>
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: 'white',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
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
    borderBottomColor: '#F0F0F0'
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.text
  },
  closeButton: {
    padding: 8,
    borderRadius: 20,
    backgroundColor: '#F5F5F5'
  },
  content: {
    flex: 1
  },
  overallScoreContainer: {
    margin: 20,
    padding: 24,
    borderRadius: 16,
    alignItems: 'center'
  },
  overallScoreTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: 'white',
    marginBottom: 12
  },
  overallScoreContent: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginBottom: 8
  },
  overallScoreValue: {
    fontSize: 48,
    fontWeight: '700',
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
    borderRadius: 3
  },
  overallProgressFill: {
    height: '100%',
    backgroundColor: 'white',
    borderRadius: 3
  },
  breakdownContainer: {
    paddingHorizontal: 20,
    marginBottom: 24
  },
  breakdownTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.text,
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
    color: COLORS.text
  },
  scoreBarValue: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text
  },
  scoreBarTrack: {
    height: 8,
    backgroundColor: '#F0F0F0',
    borderRadius: 4,
    overflow: 'hidden'
  },
  scoreBarFill: {
    height: '100%',
    borderRadius: 4
  },
  scoreAnalysis: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 4
  },
  detectedItemsContainer: {
    paddingHorizontal: 20,
    marginBottom: 24
  },
  detectedItemsTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.text,
    marginBottom: 12
  },
  detectedItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: '#F8F9FA',
    borderRadius: 12,
    marginBottom: 8
  },
  itemIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'white',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12
  },
  itemInfo: {
    flex: 1
  },
  itemType: {
    fontSize: 14,
    fontWeight: '500',
    color: COLORS.text,
    textTransform: 'capitalize'
  },
  itemConfidence: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2
  },
  insightsContainer: {
    paddingHorizontal: 20,
    marginBottom: 24
  },
  insightsTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.text,
    marginBottom: 12
  },
  insightItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 8
  },
  insightBullet: {
    fontSize: 16,
    color: COLORS.primary,
    marginRight: 8,
    marginTop: 2
  },
  insightText: {
    flex: 1,
    fontSize: 14,
    color: COLORS.text,
    lineHeight: 20
  },
  performanceInfo: {
    paddingHorizontal: 20,
    marginBottom: 20
  },
  performanceText: {
    fontSize: 12,
    color: COLORS.textSecondary,
    textAlign: 'center',
    fontStyle: 'italic'
  },
  upgradePrompt: {
    marginHorizontal: 20,
    marginBottom: 20,
    borderRadius: 16,
    overflow: 'hidden'
  },
  upgradeGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 20
  },
  upgradeContent: {
    flex: 1,
    marginHorizontal: 16
  },
  upgradeTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: 'white'
  },
  upgradeDescription: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.9)',
    marginTop: 4,
    lineHeight: 18
  },
  upgradeAction: {
    alignItems: 'flex-end'
  },
  upgradeButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: 'white'
  },
  quotaRemaining: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.8)',
    marginTop: 2
  }
});

export default QuickScoreResult;