import React, { useState, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
  RefreshControl,
  ActivityIndicator
} from 'react-native';
import { FlatGrid } from 'react-native-super-grid';
import { OptimizedImage } from '../OptimizedImage';
import { COLORS, TYPOGRAPHY, SPACING, RADIUS, SHADOWS } from '../../design-system/tokens';
import { ACCESSIBILITY_ROLES } from '../../utils/accessibility';
import Logger from '../../utils/logger';
import Icon from '../../utils/Icons';
import { ERROR_MESSAGES } from '../../constants/errorMessages';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const GRID_ITEM_SPACING = SPACING.sm;
const GRID_PADDING = SPACING.md;

/**
 * Search Results Grid Component for Phase 3
 * Displays outfit search results in an optimized grid layout
 */
const SearchResults = ({
  results = {},
  loading = false,
  error = null,
  onOutfitPress = () => {},
  onTryOn = () => {},
  onLoadMore = () => {},
  onRefresh = () => {},
  refreshing = false,
  showTryOnButton = true,
  showScores = true,
  gridColumns = 2,
  style,
  testID = 'search-results'
}) => {
  const { t } = useTranslation();
  const [selectedItems, setSelectedItems] = useState(new Set());
  const [imageErrors, setImageErrors] = useState(new Set());

  // Calculate item dimensions
  const itemWidth = useMemo(() => {
    const availableWidth = SCREEN_WIDTH - (GRID_PADDING * 2) - ((gridColumns - 1) * GRID_ITEM_SPACING);
    return Math.floor(availableWidth / gridColumns);
  }, [gridColumns]);

  const outfits = results.outfits || [];
  const hasMore = results.hasMore || false;
  const searchId = results.searchId;

  // Handle outfit selection
  const handleOutfitPress = useCallback((outfit) => {
    Logger.log('📱 Outfit selected:', { id: outfit.id, title: outfit.title });
    onOutfitPress(outfit);
  }, [onOutfitPress]);

  // Handle try-on button press
  const handleTryOnPress = useCallback((outfit, event) => {
    event?.stopPropagation();
    Logger.log('🎭 Try-on requested:', { id: outfit.id, title: outfit.title });
    onTryOn(outfit);
  }, [onTryOn]);

  // Handle item selection (for multi-select)
  const handleItemLongPress = useCallback((outfit) => {
    setSelectedItems(prev => {
      const newSet = new Set(prev);
      if (newSet.has(outfit.id)) {
        newSet.delete(outfit.id);
      } else {
        newSet.add(outfit.id);
      }
      return newSet;
    });
  }, []);

  // Handle image load error
  const handleImageError = useCallback((outfitId) => {
    setImageErrors(prev => new Set([...prev, outfitId]));
  }, []);

  // Clear selection
  const clearSelection = useCallback(() => {
    setSelectedItems(new Set());
  }, []);

  // Format score for display
  const formatScore = useCallback((score) => {
    if (typeof score !== 'number') return null;
    return Math.round(score * 10) / 10;
  }, []);

  // Render score badge
  const renderScoreBadge = useCallback((score, similarity) => {
    if (!showScores) return null;

    const displayScore = similarity || formatScore(score);
    if (displayScore === null) return null;

    const scoreColor = similarity 
      ? COLORS.purple[600]  // Similarity score
      : score >= 8 ? COLORS.green[600] 
      : score >= 6 ? COLORS.orange[600] 
      : COLORS.gray[500];

    const label = similarity ? `${Math.round(similarity * 100)}%` : displayScore;

    return (
      <View style={[styles.scoreBadge, { backgroundColor: scoreColor }]}>
        <Text style={styles.scoreText}>{label}</Text>
      </View>
    );
  }, [showScores, formatScore]);

  // Render outfit item
  const renderOutfitItem = useCallback(({ item: outfit }) => {
    const isSelected = selectedItems.has(outfit.id);
    const hasImageError = imageErrors.has(outfit.id);

    return (
      <TouchableOpacity
        style={[
          styles.outfitItem,
          { width: itemWidth },
          isSelected && styles.outfitItemSelected
        ]}
        onPress={() => handleOutfitPress(outfit)}
        onLongPress={() => handleItemLongPress(outfit)}
        activeOpacity={0.8}
        accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
        accessibilityLabel={`Outfit ${outfit.title || 'Untitled'}, score ${formatScore(outfit.score) || 'unrated'}`}
        accessibilityState={{ selected: isSelected }}
        testID={`outfit-item-${outfit.id}`}
      >
        {/* Image Container */}
        <View style={styles.imageContainer}>
          {hasImageError ? (
            <View style={styles.imagePlaceholder}>
              <Icon name="image-outline" size={32} color={COLORS.text.tertiary} />
              <Text style={styles.imageErrorText}>Image unavailable</Text>
            </View>
          ) : (
            <OptimizedImage
              source={{ uri: outfit.thumbnailUrl || outfit.imageUrl }}
              style={styles.outfitImage}
              resizeMode="cover"
              onError={() => handleImageError(outfit.id)}
              placeholder="outfit"
            />
          )}

          {/* Score Badge */}
          {renderScoreBadge(outfit.score, outfit.similarity)}

          {/* Selection Overlay */}
          {isSelected && (
            <View style={styles.selectionOverlay}>
              <Icon name="check-circle" size={24} color={COLORS.white} />
            </View>
          )}

          {/* Try-On Button */}
          {showTryOnButton && !hasImageError && (
            <TouchableOpacity
              style={styles.tryOnButton}
              onPress={(e) => handleTryOnPress(outfit, e)}
              accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
              accessibilityLabel={`Try on ${outfit.title || 'this outfit'}`}
            >
              <Icon name="account-outline" size={16} color={COLORS.white} />
              <Text style={styles.tryOnText}>Try On</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Outfit Info */}
        <View style={styles.outfitInfo}>
          <Text style={styles.outfitTitle} numberOfLines={2}>
            {outfit.title || 'Untitled Outfit'}
          </Text>
          
          {outfit.tags && outfit.tags.length > 0 && (
            <View style={styles.tagsContainer}>
              {outfit.tags.slice(0, 2).map((tag, index) => (
                <View key={`tag-${index}`} style={styles.tag}>
                  <Text style={styles.tagText}>{tag}</Text>
                </View>
              ))}
              {outfit.tags.length > 2 && (
                <Text style={styles.moreTagsText}>+{outfit.tags.length - 2}</Text>
              )}
            </View>
          )}

          {outfit.metadata && outfit.metadata.reason && (
            <Text style={styles.reasonText} numberOfLines={1}>
              {outfit.metadata.reason}
            </Text>
          )}
        </View>
      </TouchableOpacity>
    );
  }, [
    itemWidth, 
    selectedItems, 
    imageErrors, 
    showTryOnButton, 
    handleOutfitPress, 
    handleItemLongPress, 
    handleTryOnPress,
    handleImageError,
    formatScore,
    renderScoreBadge
  ]);

  // Render empty state
  const renderEmptyState = useCallback(() => {
    if (loading) return null;

    return (
      <View style={styles.emptyState}>
        <Icon name="search-off" size={64} color={COLORS.text.tertiary} />
        <Text style={styles.emptyStateTitle}>
          {error ? 'Search Error' : 'No Results Found'}
        </Text>
        <Text style={styles.emptyStateMessage}>
          {error 
            ? ERROR_MESSAGES.SEARCH
            : 'Try adjusting your search terms or filters to find what you\'re looking for.'
          }
        </Text>
        {error && (
          <TouchableOpacity
            style={styles.retryButton}
            onPress={onRefresh}
            accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
            accessibilityLabel={t('search.retrySearch')}
          >
            <Text style={styles.retryButtonText}>Try Again</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  }, [loading, error, onRefresh]);

  // Render loading state
  const renderLoadingState = useCallback(() => (
    <View style={styles.loadingState}>
      <ActivityIndicator size="large" color={COLORS.primary} />
      <Text style={styles.loadingText}>Searching outfits...</Text>
    </View>
  ), []);

  // Render footer (load more)
  const renderFooter = useCallback(() => {
    if (!hasMore || loading) return null;

    return (
      <TouchableOpacity
        style={styles.loadMoreButton}
        onPress={onLoadMore}
        accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
        accessibilityLabel={t('search.loadMore')}
      >
        <Text style={styles.loadMoreText}>{t('search.loadMoreButton')}</Text>
        <Icon name="chevron-down" size={20} color={COLORS.primary} />
      </TouchableOpacity>
    );
  }, [hasMore, loading, onLoadMore]);

  // Render header with results count
  const renderHeader = useCallback(() => {
    if (outfits.length === 0) return null;

    return (
      <View style={styles.resultsHeader}>
        <Text style={styles.resultsCount}>
          {results.total ? `${results.total.toLocaleString()} results` : `${outfits.length} results`}
        </Text>
        {results.processingTime && (
          <Text style={styles.processingTime}>
            Found in {results.processingTime}ms
          </Text>
        )}
        {selectedItems.size > 0 && (
          <TouchableOpacity
            onPress={clearSelection}
            accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
            accessibilityLabel={`Clear selection of ${selectedItems.size} items`}
          >
            <Text style={styles.clearSelectionText}>
              Clear ({selectedItems.size})
            </Text>
          </TouchableOpacity>
        )}
      </View>
    );
  }, [outfits.length, results.total, results.processingTime, selectedItems.size, clearSelection]);

  // Main render
  if (loading && outfits.length === 0) {
    return renderLoadingState();
  }

  if (outfits.length === 0) {
    return renderEmptyState();
  }

  return (
    <View style={[styles.container, style]} testID={testID}>
      {renderHeader()}
      
      <FlatGrid
        data={outfits}
        renderItem={renderOutfitItem}
        spacing={GRID_ITEM_SPACING}
        staticDimension={SCREEN_WIDTH - (GRID_PADDING * 2)}
        maxItemsPerRow={gridColumns}
        itemDimension={itemWidth}
        style={styles.grid}
        contentContainerStyle={styles.gridContent}
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={true}
        maxToRenderPerBatch={10}
        windowSize={10}
        initialNumToRender={8}
        getItemLayout={null} // Disable for variable heights
        keyExtractor={(item) => `outfit-${item.id}`}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[COLORS.primary]}
            tintColor={COLORS.primary}
          />
        }
        ListFooterComponent={renderFooter}
        onEndReachedThreshold={0.5}
        onEndReached={hasMore ? onLoadMore : null}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  
  grid: {
    flex: 1,
  },
  
  gridContent: {
    padding: GRID_PADDING,
  },
  
  resultsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border.secondary,
  },
  
  resultsCount: {
    fontSize: TYPOGRAPHY.fontSize.sm,
    fontWeight: TYPOGRAPHY.fontWeight.medium,
    color: COLORS.text.primary,
  },
  
  processingTime: {
    fontSize: TYPOGRAPHY.fontSize.xs,
    color: COLORS.text.tertiary,
  },
  
  clearSelectionText: {
    fontSize: TYPOGRAPHY.fontSize.sm,
    color: COLORS.primary,
    fontWeight: TYPOGRAPHY.fontWeight.medium,
  },
  
  outfitItem: {
    backgroundColor: COLORS.white,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.border?.secondary || '#e5e5e5',
    borderRadius: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  
  outfitItemSelected: {
    borderWidth: 2,
    borderColor: COLORS.primary,
  },
  
  imageContainer: {
    position: 'relative',
    aspectRatio: 3/4,
    backgroundColor: COLORS.gray[100],
  },
  
  outfitImage: {
    width: '100%',
    height: '100%',
  },
  
  imagePlaceholder: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.gray[100],
  },
  
  imageErrorText: {
    fontSize: TYPOGRAPHY.fontSize.xs,
    color: COLORS.text.tertiary,
    marginTop: SPACING.xs,
    textAlign: 'center',
  },
  
  scoreBadge: {
    position: 'absolute',
    top: SPACING.xs,
    right: SPACING.xs,
    paddingHorizontal: SPACING.xs,
    paddingVertical: 2,
    backgroundColor: COLORS.primary,
  },
  
  scoreText: {
    fontSize: TYPOGRAPHY.fontSize.xs,
    fontWeight: TYPOGRAPHY.fontWeight.bold,
    color: COLORS.white,
  },
  
  selectionOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  
  tryOnButton: {
    position: 'absolute',
    bottom: SPACING.xs,
    left: SPACING.xs,
    right: SPACING.xs,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: SPACING.xs,
    paddingHorizontal: SPACING.sm,
  },
  
  tryOnText: {
    color: COLORS.white,
    fontSize: TYPOGRAPHY.fontSize.xs,
    fontWeight: TYPOGRAPHY.fontWeight.medium,
    marginLeft: SPACING.xs,
  },
  
  outfitInfo: {
    padding: SPACING.sm,
  },
  
  outfitTitle: {
    fontSize: TYPOGRAPHY.fontSize.sm,
    fontWeight: TYPOGRAPHY.fontWeight.medium,
    color: COLORS.text.primary,
    lineHeight: 18,
  },
  
  tagsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: SPACING.xs,
    alignItems: 'center',
  },
  
  tag: {
    backgroundColor: COLORS.gray[100],
    paddingHorizontal: SPACING.xs,
    paddingVertical: 2,
    marginRight: SPACING.xs,
    marginBottom: SPACING.xs,
    borderRadius: 4,
  },
  
  tagText: {
    fontSize: TYPOGRAPHY.fontSize.xs,
    color: COLORS.text.secondary,
  },
  
  moreTagsText: {
    fontSize: TYPOGRAPHY.fontSize.xs,
    color: COLORS.text.tertiary,
  },
  
  reasonText: {
    fontSize: TYPOGRAPHY.fontSize.xs,
    color: COLORS.primary,
    fontStyle: 'italic',
    marginTop: SPACING.xs,
  },
  
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.xl,
  },
  
  emptyStateTitle: {
    fontSize: TYPOGRAPHY.fontSize.lg,
    fontWeight: TYPOGRAPHY.fontWeight.semibold,
    color: COLORS.text.primary,
    marginTop: SPACING.md,
    marginBottom: SPACING.sm,
  },
  
  emptyStateMessage: {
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
  
  loadingState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.xl,
  },
  
  loadingText: {
    fontSize: TYPOGRAPHY.fontSize.base,
    color: COLORS.text.secondary,
    marginTop: SPACING.md,
  },
  
  loadMoreButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.md,
    marginTop: SPACING.sm,
  },
  
  loadMoreText: {
    fontSize: TYPOGRAPHY.fontSize.base,
    color: COLORS.primary,
    fontWeight: TYPOGRAPHY.fontWeight.medium,
    marginRight: SPACING.xs,
  },
});

export default SearchResults;