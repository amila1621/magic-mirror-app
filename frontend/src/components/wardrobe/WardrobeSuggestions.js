import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  Alert
} from 'react-native';
import {
  WardrobeIcon,
  HeartIcon,
  ArrowRightIcon,
  StarIcon,
  ShoppingBagIcon,
  TrendingUpIcon
} from '../../utils/MaterialIcons';
import wardrobeApi from '../../api/wardrobeApi';
import { useAuthStore } from '../../store/zustand';
import { useTheme } from '../../utils/ThemeContext';

const WardrobeSuggestions = ({
  analysisResults,
  onNavigateToWardrobe,
  onNavigateToItem,
  style
}) => {
  const { theme } = useTheme();
  const [suggestions, setSuggestions] = useState(null);
  const [matchingItems, setMatchingItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const { isLoggedIn } = useAuthStore();

  useEffect(() => {
    if (analysisResults) {
      loadWardrobeSuggestions();
    }
  }, [analysisResults, isLoggedIn]);

  const loadWardrobeSuggestions = async () => {
    try {
      setLoading(true);
      setError(null);

      // Check if user is authenticated
      if (!isLoggedIn) {
        setError('Please log in to view wardrobe suggestions');
        setLoading(false);
        return;
      }

      // Extract style and occasion info from analysis results
      const occasion = extractOccasion(analysisResults);
      const style = extractStyle(analysisResults);

      // Get outfit suggestions based on analysis
      let suggestionsResponse = null;
      try {
        suggestionsResponse = await wardrobeApi.getOutfitSuggestions(occasion, 6);
      } catch (suggestionError) {
        // Silently handle 422 errors (route conflict with backend)
        if (suggestionError.response?.status === 422) {
          console.log('Wardrobe suggestions endpoint not available (route conflict) - continuing without suggestions');
        } else {
          throw suggestionError; // Re-throw other errors
        }
      }
      
      // Get general wardrobe items that might match
      let wardrobeResponse = null;
      try {
        wardrobeResponse = await wardrobeApi.getWardrobe({
          style: style,
          per_page: 6
        });
      } catch (wardrobeError) {
        // Silently handle 403 errors (authentication issues with backend)
        if (wardrobeError.response?.status === 403) {
          console.log('Wardrobe endpoint authentication issue - continuing without wardrobe items');
        } else {
          throw wardrobeError; // Re-throw other errors
        }
      }

      setSuggestions(suggestionsResponse?.data || []);
      setMatchingItems(wardrobeResponse?.data?.data || []);
    } catch (error) {
      console.error('Error loading wardrobe suggestions:', error);
      
      // Handle specific error types
      if (error.status === 404 || error.response?.status === 422) {
        setError('Wardrobe suggestions feature not available yet');
      } else if (error.status === 401 || error.status === 403) {
        setError('Please log in to view wardrobe suggestions');
      } else {
        const errorMessage = error.message || 'Failed to load wardrobe suggestions';
        setError(errorMessage);
      }
    } finally {
      setLoading(false);
    }
  };

  const extractOccasion = (analysis) => {
    // Try to extract occasion from various possible locations in analysis
    if (analysis?.insights?.occasion_appropriateness?.suitable_occasions) {
      return analysis.insights.occasion_appropriateness.suitable_occasions[0];
    }
    if (analysis?.occasion) {
      return analysis.occasion;
    }
    return 'casual'; // default
  };

  const extractStyle = (analysis) => {
    // Try to extract style from various possible locations in analysis
    if (analysis?.insights?.style_personality?.style_category) {
      return analysis.insights.style_personality.style_category;
    }
    if (analysis?.style?.category) {
      return analysis.style.category;
    }
    return null;
  };

  const renderMatchingItem = (item, index) => (
    <TouchableOpacity
      key={item.id}
      style={[styles.matchingItem, { backgroundColor: theme.background }]}
      onPress={() => onNavigateToItem?.(item)}
    >
      {item.outfit?.image_path && (
        <Image
          source={{ uri: item.outfit.image_path }}
          style={[styles.itemImage, { backgroundColor: theme.border }]}
          resizeMode="cover"
        />
      )}
      <View style={styles.itemInfo}>
        <Text style={[styles.itemType, { color: theme.text.primary }]} numberOfLines={1}>
          {item.item_type}
        </Text>
        <Text style={[styles.itemColor, { color: theme.text.secondary }]} numberOfLines={1}>
          {item.primary_color}
        </Text>
        {item.is_favorite && (
          <HeartIcon size={16} color={theme.error} filled />
        )}
      </View>
    </TouchableOpacity>
  );

  const renderSuggestionCard = (suggestion, index) => (
    <View key={index} style={[styles.suggestionCard, { backgroundColor: theme.background }]}>
      <View style={styles.suggestionHeader}>
        <View style={[styles.suggestionIcon, { backgroundColor: theme.primaryPale }]}>
          <StarIcon size={20} color={theme.primary} />
        </View>
        <Text style={[styles.suggestionTitle, { color: theme.text.primary }]}>
          {suggestion.suggestion_type === 'complete_outfit' ? 'Complete Outfit' : 'Item Pairing'}
        </Text>
        {suggestion.confidence && (
          <View style={[styles.confidenceContainer, { backgroundColor: theme.success + '22' }]}>
            <Text style={[styles.confidenceText, { color: theme.success }]}>
              {Math.round(suggestion.confidence * 100)}%
            </Text>
          </View>
        )}
      </View>

      <Text style={[styles.suggestionReason, { color: theme.text.secondary }]} numberOfLines={2}>
        {suggestion.reason || 'Great style combination for your wardrobe'}
      </Text>

      {suggestion.items && suggestion.items.length > 0 && (
        <ScrollView horizontal style={styles.suggestionItems} showsHorizontalScrollIndicator={false}>
          {suggestion.items.map((item, itemIndex) => (
            <TouchableOpacity
              key={itemIndex}
              style={styles.suggestionItemCard}
              onPress={() => onNavigateToItem?.(item)}
            >
              {item.outfit?.image_path && (
                <Image
                  source={{ uri: item.outfit.image_path }}
                  style={[styles.suggestionItemImage, { backgroundColor: theme.border }]}
                  resizeMode="cover"
                />
              )}
              <Text style={[styles.suggestionItemText, { color: theme.text.secondary }]} numberOfLines={1}>
                {item.item_type}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
    </View>
  );

  if (loading) {
    return (
      <View style={[styles.container, styles.loadingContainer, { backgroundColor: theme.surface, borderColor: theme.border }, style]}>
        <ActivityIndicator size="large" color={theme.primary} />
        <Text style={[styles.loadingText, { color: theme.text.secondary }]}>Finding wardrobe matches...</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={[styles.container, { backgroundColor: theme.surface, borderColor: theme.border }, style]}>
        <View style={styles.errorContainer}>
          <Text style={[styles.errorText, { color: theme.error }]}>{error}</Text>
          <TouchableOpacity style={[styles.retryButton, { backgroundColor: theme.primary }]} onPress={loadWardrobeSuggestions}>
            <Text style={styles.retryText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const hasMatchingItems = matchingItems && matchingItems.length > 0;
  const hasSuggestions = suggestions?.suggestions && suggestions.suggestions.length > 0;

  if (!hasMatchingItems && !hasSuggestions) {
    return (
      <View style={[styles.container, { backgroundColor: theme.surface, borderColor: theme.border }, style]}>
        <View style={styles.emptyState}>
          <WardrobeIcon size={48} color={theme.text.secondary} />
          <Text style={[styles.emptyTitle, { color: theme.text.primary }]}>No Wardrobe Matches Found</Text>
          <Text style={[styles.emptySubtitle, { color: theme.text.secondary }]}>
            Analyze more outfits to build your wardrobe and get personalized suggestions!
          </Text>
          <TouchableOpacity style={[styles.buildWardrobeButton, { backgroundColor: theme.primary }]} onPress={onNavigateToWardrobe}>
            <Text style={styles.buildWardrobeText}>View My Wardrobe</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.surface, borderColor: theme.border }, style]}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <TrendingUpIcon size={24} color={theme.primary} />
          <Text style={[styles.headerTitle, { color: theme.text.primary }]}>Wardrobe Suggestions</Text>
        </View>
        <TouchableOpacity onPress={onNavigateToWardrobe}>
          <Text style={[styles.viewAllText, { color: theme.primary }]}>View All</Text>
        </TouchableOpacity>
      </View>

      <ScrollView showsVerticalScrollIndicator={false}>
        {/* Matching Items from Wardrobe */}
        {hasMatchingItems && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.text.secondary }]}>Items from Your Wardrobe</Text>
            <ScrollView horizontal style={styles.matchingItemsContainer} showsHorizontalScrollIndicator={false}>
              {matchingItems.slice(0, 6).map(renderMatchingItem)}
            </ScrollView>
          </View>
        )}

        {/* AI-Generated Outfit Suggestions */}
        {hasSuggestions && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.text.secondary }]}>Outfit Suggestions</Text>
            {suggestions.suggestions.slice(0, 3).map(renderSuggestionCard)}
          </View>
        )}

        {/* Call to Action */}
        <TouchableOpacity style={[styles.ctaButton, { backgroundColor: theme.accent }]} onPress={onNavigateToWardrobe}>
          <ShoppingBagIcon size={20} color={theme.white} />
          <Text style={styles.ctaText}>Explore My Wardrobe</Text>
          <ArrowRightIcon size={16} color={theme.white} />
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: 16,
    marginVertical: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  loadingContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 120,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
  },
  errorContainer: {
    alignItems: 'center',
    padding: 20,
  },
  errorText: {
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 12,
  },
  retryButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  retryText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: '200',
    letterSpacing: 1,
    marginLeft: 8,
  },
  viewAllText: {
    fontSize: 14,
    fontWeight: '500',
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2.5,
    textTransform: 'uppercase',
    marginBottom: 12,
  },
  matchingItemsContainer: {
    flexDirection: 'row',
  },
  matchingItem: {
    width: 100,
    marginRight: 12,
    overflow: 'hidden',
  },
  itemImage: {
    width: '100%',
    height: 80,
  },
  itemInfo: {
    padding: 8,
    flexDirection: 'column',
    alignItems: 'flex-start',
  },
  itemType: {
    fontSize: 12,
    fontWeight: '500',
    textTransform: 'capitalize',
  },
  itemColor: {
    fontSize: 11,
    textTransform: 'capitalize',
    marginTop: 2,
  },
  suggestionCard: {
    padding: 12,
    marginBottom: 12,
  },
  suggestionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  suggestionIcon: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  suggestionTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  confidenceContainer: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  confidenceText: {
    fontSize: 12,
    fontWeight: '600',
  },
  suggestionReason: {
    fontSize: 13,
    marginBottom: 12,
    lineHeight: 18,
  },
  suggestionItems: {
    flexDirection: 'row',
  },
  suggestionItemCard: {
    width: 60,
    marginRight: 8,
    alignItems: 'center',
  },
  suggestionItemImage: {
    width: 60,
    height: 60,
    marginBottom: 4,
  },
  suggestionItemText: {
    fontSize: 10,
    textAlign: 'center',
    textTransform: 'capitalize',
  },
  emptyState: {
    alignItems: 'center',
    padding: 20,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginTop: 12,
    marginBottom: 8,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 16,
  },
  buildWardrobeButton: {
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  buildWardrobeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  ctaButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    gap: 8,
  },
  ctaText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
});

export default WardrobeSuggestions;