import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Dimensions
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { COLORS } from '../../constants/colors';
import { SCREENS } from '../../constants/routes';
import {
  TrendingUpIcon,
  ColorLensIcon,
  StyleIcon,
  StarIcon,
  ArrowRightIcon,
  MoreIcon
} from '../../utils/MaterialIcons';
import AppHeader from '../../components/common/AppHeader';
import { useAuthStore } from '../../store/zustand';
import { generateGeneralInsights } from '../../services/generalInsightsService';

const { width: screenWidth } = Dimensions.get('window');

const GeneralInsightsScreen = ({ navigation, route }) => {
  const { t } = useTranslation();
  const { user: profile } = useAuthStore();
  const [insights, setInsights] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [expandedCards, setExpandedCards] = useState(new Set());
  
  // Check if we came from bottom navigation (no back button needed)
  const isFromBottomNav = route?.name === SCREENS.INSIGHTS;

  // Load insights on component mount
  useEffect(() => {
    loadInsights();
  }, []);

  const loadInsights = async (isRefresh = false) => {
    try {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      const result = await generateGeneralInsights(profile);
      
      if (result.success) {
        setInsights(result.insights);
      } else {
        setInsights(result.insights); // Still show fallback insights
        setError('Some insights may be limited due to connectivity');
      }
    } catch (error) {
      console.error('Error loading insights:', error);
      setError('Failed to load insights. Please try again.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const onRefresh = () => {
    loadInsights(true);
  };

  const toggleCardExpansion = (insightId) => {
    setExpandedCards(prev => {
      const newSet = new Set(prev);
      if (newSet.has(insightId)) {
        newSet.delete(insightId);
      } else {
        newSet.add(insightId);
      }
      return newSet;
    });
  };

  const handleLearnMore = (insight) => {
    // Option 1: Expand the card inline
    toggleCardExpansion(insight.id);
    
    // Option 2: Navigate to detailed view (you can uncomment this instead)
    // navigation.navigate(SCREENS.STYLE_INSPIRATION, { 
    //   styleTitle: insight.title,
    //   insights: [insight]
    // });
  };

  const getCategoryIcon = (category) => {
    switch (category) {
      case 'seasonal': return TrendingUpIcon;
      case 'styling': return StyleIcon;
      case 'psychology': return ColorLensIcon;
      case 'personal': return StarIcon;
      case 'trending': return TrendingUpIcon;
      case 'weather': return MoreIcon;
      default: return StyleIcon;
    }
  };

  const getCategoryColor = (category) => {
    switch (category) {
      case 'seasonal': return COLORS.primary;
      case 'styling': return COLORS.mint;
      case 'psychology': return COLORS.periwinkle;
      case 'personal': return COLORS.accent;
      case 'trending': return COLORS.deepTeal;
      case 'weather': return COLORS.warning;
      default: return COLORS.primary;
    }
  };

  const renderInsightCard = (insight, index) => {
    const IconComponent = getCategoryIcon(insight.category);
    const categoryColor = getCategoryColor(insight.category);
    const isExpanded = expandedCards.has(insight.id);
    
    return (
      <View
        key={insight.id}
        style={styles.insightCard}
      >
        <View style={styles.cardHeader}>
          <View style={[styles.iconContainer, { backgroundColor: `${categoryColor}15` }]}>
            <IconComponent size={24} color={categoryColor} />
          </View>
          <View style={styles.headerText}>
            <Text style={styles.insightTitle} numberOfLines={2}>
              {insight.title}
            </Text>
            <Text style={styles.insightCategory}>
              {insight.category.charAt(0).toUpperCase() + insight.category.slice(1)}
            </Text>
          </View>
          <View style={styles.confidenceContainer}>
            <Text style={styles.confidenceText}>{insight.confidence || 90}%</Text>
            <Text style={styles.confidenceLabel}>Match</Text>
          </View>
        </View>

        <Text style={styles.insightDescription} numberOfLines={isExpanded ? undefined : 3}>
          {insight.description}
        </Text>

        {insight.tips && insight.tips.length > 0 && (
          <View style={styles.tipsContainer}>
            <Text style={styles.tipsTitle}>Quick Tips:</Text>
            {(isExpanded ? insight.tips : insight.tips.slice(0, 2)).map((tip, tipIndex) => (
              <View key={tipIndex} style={styles.tipItem}>
                <View style={styles.tipBullet} />
                <Text style={styles.tipText} numberOfLines={isExpanded ? undefined : 1}>
                  {tip}
                </Text>
              </View>
            ))}
            {!isExpanded && insight.tips.length > 2 && (
              <Text style={styles.moreTips}>+{insight.tips.length - 2} more tips</Text>
            )}
          </View>
        )}

        {insight.recommendations && (
          <View style={styles.recommendationsContainer}>
            <Text style={styles.recommendationsTitle}>Recommendations:</Text>
            {(isExpanded ? insight.recommendations : insight.recommendations.slice(0, 2)).map((rec, recIndex) => (
              <Text key={recIndex} style={styles.recommendationText} numberOfLines={isExpanded ? undefined : 1}>
                • {rec}
              </Text>
            ))}
          </View>
        )}

        <View style={styles.cardFooter}>
          <TouchableOpacity 
            style={styles.learnMoreButton}
            onPress={() => handleLearnMore(insight)}
          >
            <Text style={styles.learnMoreText}>
              {isExpanded ? 'Show Less' : 'Learn More'}
            </Text>
            <ArrowRightIcon 
              size={16} 
              color={categoryColor} 
              style={{ 
                transform: [{ rotate: isExpanded ? '270deg' : '0deg' }] 
              }} 
            />
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const renderQuickActions = () => (
    <View style={styles.quickActionsContainer}>
      <Text style={styles.quickActionsTitle}>Quick Actions</Text>
      <View style={styles.quickActionsGrid}>
        <TouchableOpacity
          style={styles.quickActionCard}
          onPress={() => navigation.navigate('Main', { screen: SCREENS.CAMERA })}
        >
          <StyleIcon size={28} color={COLORS.primary} />
          <Text style={styles.quickActionText}>Analyze Outfit</Text>
        </TouchableOpacity>
        
        <TouchableOpacity
          style={styles.quickActionCard}
          onPress={() => navigation.navigate(SCREENS.STYLE_INSPIRATION)}
        >
          <TrendingUpIcon size={28} color={COLORS.mint} />
          <Text style={styles.quickActionText}>Get Inspired</Text>
        </TouchableOpacity>
        
        <TouchableOpacity
          style={styles.quickActionCard}
          onPress={() => navigation.navigate(SCREENS.LOOKBOOK)}
        >
          <StarIcon size={28} color={COLORS.accent} />
          <Text style={styles.quickActionText}>My Lookbook</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.primary} />
        <Text style={styles.loadingText}>{t('common.loading')}</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <AppHeader 
        title="Style Insights" 
        showBack={!isFromBottomNav}
        onBackPress={() => navigation.goBack()}
        rightComponent={
          <TouchableOpacity onPress={onRefresh} disabled={refreshing}>
            <MoreIcon size={24} color={COLORS.text.primary} />
          </TouchableOpacity>
        }
      />

      <ScrollView
        style={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[COLORS.primary]}
            tintColor={COLORS.primary}
          />
        }
      >
        {/* Welcome Section */}
        <View style={styles.welcomeSection}>
          <Text style={styles.welcomeTitle}>
            Hello {profile?.name ? profile.name.split(' ')[0] : 'Fashion Lover'}! 👋
          </Text>
          <Text style={styles.welcomeSubtitle}>
            Here are your personalized fashion insights and trending style tips
          </Text>
        </View>

        {/* Error Message */}
        {error && (
          <View style={styles.errorContainer}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        {/* Quick Actions */}
        {renderQuickActions()}

        {/* Insights Section */}
        <View style={styles.insightsSection}>
          <Text style={styles.sectionTitle}>Your Fashion Insights</Text>
          <Text style={styles.sectionSubtitle}>
            {insights.length} insights • Updated just now
          </Text>
          
          {insights.map((insight, index) => renderInsightCard(insight, index))}
        </View>

        {/* Bottom Spacing */}
        <View style={styles.bottomSpacing} />
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.background,
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: COLORS.text.secondary,
    textAlign: 'center',
  },
  content: {
    flex: 1,
  },
  welcomeSection: {
    padding: 20,
    backgroundColor: COLORS.white,
    marginBottom: 16,
  },
  welcomeTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 8,
  },
  welcomeSubtitle: {
    fontSize: 16,
    color: COLORS.text.secondary,
    lineHeight: 24,
  },
  errorContainer: {
    margin: 20,
    padding: 16,
    backgroundColor: `${COLORS.error}15`,
    borderRadius: 12,
    borderLeftWidth: 4,
    borderLeftColor: COLORS.error,
  },
  errorText: {
    fontSize: 14,
    color: COLORS.error,
  },
  quickActionsContainer: {
    marginHorizontal: 20,
    marginBottom: 24,
  },
  quickActionsTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 16,
  },
  quickActionsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  quickActionCard: {
    width: '30%',
    backgroundColor: COLORS.white,
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  quickActionText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.text.primary,
    textAlign: 'center',
    marginTop: 8,
  },
  insightsSection: {
    paddingHorizontal: 20,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 4,
  },
  sectionSubtitle: {
    fontSize: 14,
    color: COLORS.text.secondary,
    marginBottom: 20,
  },
  insightCard: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  iconContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  headerText: {
    flex: 1,
    marginRight: 12,
  },
  insightTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    lineHeight: 22,
    marginBottom: 4,
  },
  insightCategory: {
    fontSize: 12,
    color: COLORS.text.secondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  confidenceContainer: {
    alignItems: 'center',
  },
  confidenceText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.primary,
  },
  confidenceLabel: {
    fontSize: 10,
    color: COLORS.text.secondary,
    textTransform: 'uppercase',
  },
  insightDescription: {
    fontSize: 14,
    color: COLORS.text.secondary,
    lineHeight: 20,
    marginBottom: 16,
  },
  tipsContainer: {
    marginBottom: 16,
  },
  tipsTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: 8,
  },
  tipItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 4,
  },
  tipBullet: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.primary,
    marginTop: 8,
    marginRight: 8,
  },
  tipText: {
    flex: 1,
    fontSize: 13,
    color: COLORS.text.secondary,
    lineHeight: 18,
  },
  moreTips: {
    fontSize: 12,
    color: COLORS.primary,
    fontWeight: '600',
    marginTop: 4,
  },
  recommendationsContainer: {
    marginBottom: 16,
  },
  recommendationsTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: 8,
  },
  recommendationText: {
    fontSize: 13,
    color: COLORS.text.secondary,
    lineHeight: 18,
    marginBottom: 2,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  learnMoreButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  learnMoreText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.primary,
    marginRight: 4,
  },
  bottomSpacing: {
    height: 32,
  },
});

export default GeneralInsightsScreen;