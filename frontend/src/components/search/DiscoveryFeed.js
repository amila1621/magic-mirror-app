import React, { useState, useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator
} from 'react-native';
import { FlatGrid } from 'react-native-super-grid';
import { OptimizedImage } from '../OptimizedImage';
import { COLORS, TYPOGRAPHY, SPACING, RADIUS, SHADOWS } from '../../design-system/tokens';
import { ACCESSIBILITY_ROLES } from '../../utils/accessibility';
import { searchApi } from '../../api';
import Logger from '../../utils/logger';
import Icon from '../../utils/Icons';

/**
 * Discovery Feed Component for personalized outfit recommendations
 * Part of Phase 3 Search & Discovery features
 */
const DiscoveryFeed = ({
  userPreferences = {},
  onOutfitPress = () => {},
  onSectionPress = () => {},
  refreshing = false,
  onRefresh = () => {},
  style,
  testID = 'discovery-feed'
}) => {
  const { t } = useTranslation();
  const [feedData, setFeedData] = useState({ sections: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Load discovery feed on mount
  useEffect(() => {
    loadDiscoveryFeed();
  }, [userPreferences]);

  // Load discovery feed data
  const loadDiscoveryFeed = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      Logger.log('🎯 Loading discovery feed with preferences:', userPreferences);

      const results = await searchApi.getDiscoveryFeed(userPreferences, {
        limit: 30,
        diversity_factor: 0.7,
        include_new: true,
        exclude_seen: true
      });

      setFeedData(results);
      Logger.log('✅ Discovery feed loaded:', { sections: results.sections?.length || 0 });

    } catch (error) {
      Logger.error('❌ Failed to load discovery feed:', error);
      setError(error.message || 'Failed to load recommendations');
    } finally {
      setLoading(false);
    }
  }, [userPreferences]);

  // Handle refresh
  const handleRefresh = useCallback(async () => {
    await loadDiscoveryFeed();
    onRefresh();
  }, [loadDiscoveryFeed, onRefresh]);

  // Render section header
  const renderSectionHeader = useCallback((section) => (
    <View style={styles.sectionHeader}>
      <View style={styles.sectionTitleContainer}>
        <Text style={styles.sectionTitle}>{section.title}</Text>
        {section.subtitle && (
          <Text style={styles.sectionSubtitle}>{section.subtitle}</Text>
        )}
      </View>
      
      <TouchableOpacity
        style={styles.seeAllButton}
        onPress={() => onSectionPress(section)}
        accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
        accessibilityLabel={`See all ${section.title} items`}
      >
        <Text style={styles.seeAllText}>See All</Text>
        <Icon name="chevron-right" size={16} color={COLORS.primary} />
      </TouchableOpacity>
    </View>
  ), [onSectionPress]);

  // Render outfit card for discovery
  const renderOutfitCard = useCallback((outfit, size = 'medium') => {
    const cardStyle = size === 'large' ? styles.largeCard : styles.mediumCard;
    const imageStyle = size === 'large' ? styles.largeCardImage : styles.mediumCardImage;

    return (
      <TouchableOpacity
        key={outfit.id}
        style={[styles.outfitCard, cardStyle]}
        onPress={() => onOutfitPress(outfit)}
        accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
        accessibilityLabel={`${outfit.title || 'Outfit'}, ${outfit.reasonShown || 'recommended'}`}
      >
        <OptimizedImage
          source={{ uri: outfit.thumbnailUrl || outfit.imageUrl }}
          style={[styles.cardImage, imageStyle]}
          resizeMode="cover"
          placeholder="outfit"
        />
        
        {outfit.score && (
          <View style={styles.scorebadge}>
            <Text style={styles.scoreText}>{Math.round(outfit.score * 10) / 10}</Text>
          </View>
        )}
        
        <View style={styles.cardContent}>
          <Text style={styles.cardTitle} numberOfLines={1}>
            {outfit.title || 'Stylish Outfit'}
          </Text>
          
          {outfit.reasonShown && (
            <Text style={styles.reasonText} numberOfLines={1}>
              {outfit.reasonShown}
            </Text>
          )}
          
          {outfit.tags && outfit.tags.length > 0 && (
            <View style={styles.cardTags}>
              {outfit.tags.slice(0, 2).map((tag, index) => (
                <View key={index} style={styles.tag}>
                  <Text style={styles.tagText}>{tag}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      </TouchableOpacity>
    );
  }, [onOutfitPress]);

  // Render horizontal scroll section
  const renderHorizontalSection = useCallback((section) => (
    <View key={section.title} style={styles.section}>
      {renderSectionHeader(section)}
      
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.horizontalScrollContent}
        removeClippedSubviews={true}
        maxToRenderPerBatch={5}
      >
        {section.outfits.map(outfit => renderOutfitCard(outfit, 'medium'))}
      </ScrollView>
    </View>
  ), [renderSectionHeader, renderOutfitCard]);

  // Render featured section (larger cards)
  const renderFeaturedSection = useCallback((section) => (
    <View key={section.title} style={styles.section}>
      {renderSectionHeader(section)}
      
      <View style={styles.featuredGrid}>
        {section.outfits.slice(0, 4).map((outfit, index) => {
          // Make first item larger
          const size = index === 0 ? 'large' : 'medium';
          return renderOutfitCard(outfit, size);
        })}
      </View>
    </View>
  ), [renderSectionHeader, renderOutfitCard]);

  // Render grid section
  const renderGridSection = useCallback((section) => (
    <View key={section.title} style={styles.section}>
      {renderSectionHeader(section)}
      
      <FlatGrid
        data={section.outfits.slice(0, 6)}
        spacing={SPACING.sm}
        itemDimension={150}
        renderItem={({ item }) => renderOutfitCard(item, 'medium')}
        staticDimension={300}
        maxItemsPerRow={2}
        scrollEnabled={false}
      />
    </View>
  ), [renderSectionHeader, renderOutfitCard]);

  // Render section based on type
  const renderSection = useCallback((section, index) => {
    switch (section.type) {
      case 'featured':
        return renderFeaturedSection(section);
      case 'grid':
        return renderGridSection(section);
      case 'trending':
      case 'recommended':
      default:
        return renderHorizontalSection(section);
    }
  }, [renderFeaturedSection, renderGridSection, renderHorizontalSection]);

  // Render loading state
  const renderLoading = useCallback(() => (
    <View style={styles.loadingContainer}>
      <ActivityIndicator size="large" color={COLORS.primary} />
      <Text style={styles.loadingText}>Loading personalized recommendations...</Text>
    </View>
  ), []);

  // Render error state
  const renderError = useCallback(() => (
    <View style={styles.errorContainer}>
      <Icon name="alert-circle" size={48} color={COLORS.error} />
      <Text style={styles.errorTitle}>Couldn't Load Recommendations</Text>
      <Text style={styles.errorMessage}>
        {error || 'Please check your connection and try again.'}
      </Text>
      <TouchableOpacity
        style={styles.retryButton}
        onPress={loadDiscoveryFeed}
        accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
        accessibilityLabel={t('search.retryRecommendations')}
      >
        <Text style={styles.retryButtonText}>{t('common.retry')}</Text>
      </TouchableOpacity>
    </View>
  ), [error, loadDiscoveryFeed]);

  // Render empty state
  const renderEmpty = useCallback(() => (
    <View style={styles.emptyContainer}>
      <Icon name="compass-outline" size={64} color={COLORS.text.tertiary} />
      <Text style={styles.emptyTitle}>{t('search.noRecommendations')}</Text>
      <Text style={styles.emptyMessage}>
        {t('search.noRecommendationsMessage')}
      </Text>
      <TouchableOpacity
        style={styles.exploreButton}
        onPress={() => onSectionPress({ type: 'trending' })}
        accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
        accessibilityLabel={t('search.exploreTrendingLabel')}
      >
        <Text style={styles.exploreButtonText}>{t('search.exploreTrending')}</Text>
      </TouchableOpacity>
    </View>
  ), [onSectionPress]);

  // Main render
  if (loading && feedData.sections.length === 0) {
    return renderLoading();
  }

  if (error && feedData.sections.length === 0) {
    return renderError();
  }

  if (feedData.sections.length === 0) {
    return renderEmpty();
  }

  return (
    <ScrollView
      style={[styles.container, style]}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={handleRefresh}
          colors={[COLORS.primary]}
          tintColor={COLORS.primary}
        />
      }
      testID={testID}
    >
      {feedData.sections.map(renderSection)}
      
      {/* Refresh timestamp */}
      {feedData.refreshId && (
        <View style={styles.refreshInfo}>
          <Text style={styles.refreshText}>
            Updated just now
          </Text>
        </View>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  
  section: {
    marginBottom: SPACING.xl,
  },
  
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingHorizontal: SPACING.md,
    marginBottom: SPACING.md,
  },
  
  sectionTitleContainer: {
    flex: 1,
  },
  
  sectionTitle: {
    fontSize: TYPOGRAPHY.fontSize.lg,
    fontWeight: TYPOGRAPHY.fontWeight.bold,
    color: COLORS.text.primary,
  },
  
  sectionSubtitle: {
    fontSize: TYPOGRAPHY.fontSize.sm,
    color: COLORS.text.secondary,
    marginTop: SPACING.xs,
  },
  
  seeAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SPACING.xs,
  },
  
  seeAllText: {
    fontSize: TYPOGRAPHY.fontSize.sm,
    fontWeight: TYPOGRAPHY.fontWeight.medium,
    color: COLORS.primary,
    marginRight: SPACING.xs,
  },
  
  horizontalScrollContent: {
    paddingHorizontal: SPACING.md,
    paddingRight: SPACING.xl,
  },
  
  featuredGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: SPACING.md,
    justifyContent: 'space-between',
  },
  
  outfitCard: {
    backgroundColor: COLORS.white,
    overflow: 'hidden',
    marginRight: SPACING.md,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  
  mediumCard: {
    width: 140,
  },
  
  largeCard: {
    width: '48%',
    marginRight: 0,
    marginBottom: SPACING.md,
  },
  
  cardImage: {
    backgroundColor: COLORS.gray[100],
  },
  
  mediumCardImage: {
    width: 140,
    height: 180,
  },
  
  largeCardImage: {
    width: '100%',
    height: 200,
  },
  
  scoreBadge: {
    position: 'absolute',
    top: SPACING.xs,
    right: SPACING.xs,
    backgroundColor: COLORS.primary,
    paddingHorizontal: SPACING.xs,
    paddingVertical: 2,
  },
  
  scoreText: {
    fontSize: TYPOGRAPHY.fontSize.xs,
    fontWeight: TYPOGRAPHY.fontWeight.bold,
    color: COLORS.white,
  },
  
  cardContent: {
    padding: SPACING.sm,
  },
  
  cardTitle: {
    fontSize: TYPOGRAPHY.fontSize.sm,
    fontWeight: TYPOGRAPHY.fontWeight.medium,
    color: COLORS.text.primary,
  },
  
  reasonText: {
    fontSize: TYPOGRAPHY.fontSize.xs,
    color: COLORS.primary,
    fontStyle: 'italic',
    marginTop: SPACING.xs,
  },
  
  cardTags: {
    flexDirection: 'row',
    marginTop: SPACING.xs,
  },
  
  tag: {
    backgroundColor: COLORS.gray[100],
    paddingHorizontal: SPACING.xs,
    paddingVertical: 2,
    marginRight: SPACING.xs,
    borderRadius: 4,
  },
  
  tagText: {
    fontSize: TYPOGRAPHY.fontSize.xs,
    color: COLORS.text.secondary,
  },
  
  refreshInfo: {
    alignItems: 'center',
    padding: SPACING.md,
    marginTop: SPACING.lg,
  },
  
  refreshText: {
    fontSize: TYPOGRAPHY.fontSize.xs,
    color: COLORS.text.tertiary,
  },
  
  // Loading, error, and empty states
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.xl,
  },
  
  loadingText: {
    fontSize: TYPOGRAPHY.fontSize.base,
    color: COLORS.text.secondary,
    marginTop: SPACING.md,
    textAlign: 'center',
  },
  
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.xl,
  },
  
  errorTitle: {
    fontSize: TYPOGRAPHY.fontSize.lg,
    fontWeight: TYPOGRAPHY.fontWeight.semibold,
    color: COLORS.text.primary,
    marginTop: SPACING.md,
    marginBottom: SPACING.sm,
  },
  
  errorMessage: {
    fontSize: TYPOGRAPHY.fontSize.base,
    color: COLORS.text.secondary,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: SPACING.lg,
  },
  
  retryButton: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderRadius: 8,
  },
  
  retryButtonText: {
    color: COLORS.white,
    fontSize: TYPOGRAPHY.fontSize.base,
    fontWeight: TYPOGRAPHY.fontWeight.medium,
  },
  
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.xl,
  },
  
  emptyTitle: {
    fontSize: TYPOGRAPHY.fontSize.lg,
    fontWeight: TYPOGRAPHY.fontWeight.semibold,
    color: COLORS.text.primary,
    marginTop: SPACING.md,
    marginBottom: SPACING.sm,
  },
  
  emptyMessage: {
    fontSize: TYPOGRAPHY.fontSize.base,
    color: COLORS.text.secondary,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: SPACING.lg,
  },
  
  exploreButton: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderRadius: 8,
  },
  
  exploreButtonText: {
    color: COLORS.white,
    fontSize: TYPOGRAPHY.fontSize.base,
    fontWeight: TYPOGRAPHY.fontWeight.medium,
  },
});

export default DiscoveryFeed;