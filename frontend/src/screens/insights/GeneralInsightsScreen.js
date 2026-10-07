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
import { makeEditorialStyles } from '../../design-system/editorial';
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
import { useTheme } from '../../utils/ThemeContext';

const { width: screenWidth } = Dimensions.get('window');

const GeneralInsightsScreen = ({ navigation, route }) => {
  const { t } = useTranslation();
  const { theme, isDarkMode } = useTheme();
  const E = makeEditorialStyles(theme, isDarkMode);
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
    const hairlineColor = isDarkMode ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.10)';

    return (
      <View
        key={insight.id}
        style={[styles.insightCard, {
          backgroundColor: theme.surface,
          borderWidth: 1,
          borderColor: hairlineColor,
        }]}
      >
        <View style={styles.cardHeader}>
          <View style={[styles.iconContainer, { backgroundColor: `${categoryColor}15`, borderRadius: 24 }]}>
            <IconComponent size={24} color={categoryColor} />
          </View>
          <View style={styles.headerText}>
            <Text style={[styles.insightTitle, { color: theme.text.primary }]} numberOfLines={2}>
              {insight.title}
            </Text>
            <Text style={[styles.insightCategory, { color: theme.text.secondary }]}>
              {insight.category.toUpperCase()}
            </Text>
          </View>
          <View style={styles.confidenceContainer}>
            <Text style={[styles.confidenceText, { color: theme.text.primary }]}>
              {insight.confidence || 90}%
            </Text>
            <Text style={[styles.confidenceLabel, { color: theme.text.secondary }]}>MATCH</Text>
          </View>
        </View>

        <Text style={[E.body, { color: theme.text.secondary }]} numberOfLines={isExpanded ? undefined : 3}>
          {insight.description}
        </Text>

        {insight.tips && insight.tips.length > 0 && (
          <View style={styles.tipsContainer}>
            <Text style={[styles.tipsTitle, { color: theme.text.secondary }]}>QUICK TIPS</Text>
            {(isExpanded ? insight.tips : insight.tips.slice(0, 2)).map((tip, tipIndex) => (
              <View key={tipIndex} style={styles.tipItem}>
                <View style={[styles.tipBullet, { backgroundColor: categoryColor }]} />
                <Text style={[E.bodySmall, { color: theme.text.secondary }]} numberOfLines={isExpanded ? undefined : 1}>
                  {tip}
                </Text>
              </View>
            ))}
            {!isExpanded && insight.tips.length > 2 && (
              <Text style={[styles.moreTips, { color: categoryColor }]}>
                +{insight.tips.length - 2} more tips
              </Text>
            )}
          </View>
        )}

        {insight.recommendations && (
          <View style={styles.recommendationsContainer}>
            <Text style={[styles.recommendationsTitle, { color: theme.text.secondary }]}>RECOMMENDATIONS</Text>
            {(isExpanded ? insight.recommendations : insight.recommendations.slice(0, 2)).map((rec, recIndex) => (
              <Text key={recIndex} style={[E.bodySmall, { color: theme.text.secondary }]} numberOfLines={isExpanded ? undefined : 1}>
                • {rec}
              </Text>
            ))}
          </View>
        )}

        <View style={[styles.cardFooter, {
          borderTopWidth: 1,
          borderTopColor: isDarkMode ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)',
        }]}>
          <TouchableOpacity
            style={styles.learnMoreButton}
            onPress={() => handleLearnMore(insight)}
          >
            <Text style={[styles.learnMoreText, { color: categoryColor }]}>
              {isExpanded ? 'SHOW LESS' : 'LEARN MORE'}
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

  const renderQuickActions = () => {
    const hairlineColor = isDarkMode ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.10)';
    return (
      <View style={styles.quickActionsContainer}>
        <Text style={[styles.quickActionsTitle, { color: theme.text.secondary }]}>QUICK ACTIONS</Text>
        <View style={styles.quickActionsGrid}>
          <TouchableOpacity
            style={[styles.quickActionCard, {
              backgroundColor: theme.surface,
              borderWidth: 1,
              borderColor: hairlineColor,
            }]}
            onPress={() => navigation.navigate('Main', { screen: SCREENS.CAMERA })}
          >
            <StyleIcon size={28} color={theme.primary} />
            <Text style={[styles.quickActionText, { color: theme.text.primary }]}>ANALYZE</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.quickActionCard, {
              backgroundColor: theme.surface,
              borderWidth: 1,
              borderColor: hairlineColor,
            }]}
            onPress={() => navigation.navigate(SCREENS.STYLE_INSPIRATION)}
          >
            <TrendingUpIcon size={28} color={theme.primary} />
            <Text style={[styles.quickActionText, { color: theme.text.primary }]}>INSPIRE</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.quickActionCard, {
              backgroundColor: theme.surface,
              borderWidth: 1,
              borderColor: hairlineColor,
            }]}
            onPress={() => navigation.navigate(SCREENS.LOOKBOOK)}
          >
            <StarIcon size={28} color={theme.primary} />
            <Text style={[styles.quickActionText, { color: theme.text.primary }]}>LOOKBOOK</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const hairlineColor = isDarkMode ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.10)';

  if (loading) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.primary} />
        <Text style={[styles.loadingText, { color: theme.text.secondary }]}>{t('common.loading')}</Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AppHeader
        title="Style Insights"
        showBack={!isFromBottomNav}
        onBackPress={() => navigation.goBack()}
        rightComponent={
          <TouchableOpacity onPress={onRefresh} disabled={refreshing}>
            <MoreIcon size={24} color={theme.text.primary} />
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
            colors={[theme.primary]}
            tintColor={theme.primary}
          />
        }
      >
        {/* Welcome Section */}
        <View style={[styles.welcomeSection, {
          backgroundColor: theme.surface,
          borderBottomWidth: 1,
          borderBottomColor: hairlineColor,
        }]}>
          <Text style={[styles.welcomeTitle, { color: theme.text.primary }]}>
            Hello {profile?.name ? profile.name.split(' ')[0] : 'Fashion Lover'}!
          </Text>
          <Text style={[E.bodySmall, { color: theme.text.secondary }]}>
            Here are your personalized fashion insights and trending style tips
          </Text>
        </View>

        {/* Error Message */}
        {error && (
          <View style={[styles.errorContainer, {
            borderLeftColor: theme.error,
            backgroundColor: isDarkMode ? 'rgba(229,90,106,0.12)' : 'rgba(255,59,48,0.06)',
          }]}>
            <Text style={[E.bodySmall, { color: theme.error }]}>{error}</Text>
          </View>
        )}

        {/* Quick Actions */}
        {renderQuickActions()}

        {/* Insights Section */}
        <View style={styles.insightsSection}>
          <Text style={[styles.sectionTitle, { color: theme.text.primary }]}>
            YOUR FASHION INSIGHTS
          </Text>
          <Text style={[styles.sectionSubtitle, { color: theme.text.secondary }]}>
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
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 16,
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.3,
    textAlign: 'center',
  },
  content: {
    flex: 1,
  },
  welcomeSection: {
    padding: 20,
    marginBottom: 2,
  },
  welcomeTitle: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: 0,
    marginBottom: 8,
  },
  welcomeSubtitle: {
    lineHeight: 20,
    letterSpacing: 0.3,
  },
  errorContainer: {
    margin: 20,
    padding: 16,
    borderRadius: 8,
    borderLeftWidth: 3,
  },
  errorText: {
    letterSpacing: 0.3,
  },
  quickActionsContainer: {
    marginHorizontal: 20,
    marginBottom: 24,
    marginTop: 16,
  },
  quickActionsTitle: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.3,
    marginBottom: 12,
  },
  quickActionsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  quickActionCard: {
    flex: 1,
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
  },
  quickActionText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.3,
    textAlign: 'center',
  },
  insightsSection: {
    paddingHorizontal: 20,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.3,
    marginBottom: 4,
  },
  sectionSubtitle: {
    fontSize: 11,
    letterSpacing: 0.3,
    marginBottom: 20,
  },
  insightCard: {
    borderRadius: 14,
    padding: 20,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  iconContainer: {
    width: 48,
    height: 48,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  headerText: {
    flex: 1,
    marginRight: 12,
  },
  insightTitle: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: 0.1,
    lineHeight: 22,
    marginBottom: 4,
  },
  insightCategory: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  confidenceContainer: {
    alignItems: 'center',
  },
  confidenceText: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: 0,
  },
  confidenceLabel: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  insightDescription: {
    lineHeight: 20,
    marginBottom: 16,
  },
  tipsContainer: {
    marginBottom: 16,
  },
  tipsTitle: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.3,
    marginBottom: 8,
  },
  tipItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 4,
  },
  tipBullet: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginTop: 7,
    marginRight: 8,
  },
  tipText: {
    flex: 1,
    lineHeight: 18,
  },
  moreTips: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    marginTop: 4,
  },
  recommendationsContainer: {
    marginBottom: 16,
  },
  recommendationsTitle: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.3,
    marginBottom: 8,
  },
  recommendationText: {
    lineHeight: 18,
    marginBottom: 2,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingTop: 10,
    marginTop: 4,
  },
  learnMoreButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 4,
    gap: 4,
  },
  learnMoreText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  bottomSpacing: {
    height: 32,
  },
});

export default GeneralInsightsScreen;