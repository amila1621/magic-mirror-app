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
import { COLORS } from '../../constants/colors';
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

const WardrobeSuggestions = ({ 
  analysisResults, 
  onNavigateToWardrobe, 
  onNavigateToItem,
  style 
}) => {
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
      style={styles.matchingItem}
      onPress={() => onNavigateToItem?.(item)}
    >
      {item.outfit?.image_path && (
        <Image 
          source={{ uri: item.outfit.image_path }}
          style={styles.itemImage}
          resizeMode="cover"
        />
      )}
      <View style={styles.itemInfo}>
        <Text style={styles.itemType} numberOfLines={1}>
          {item.item_type}
        </Text>
        <Text style={styles.itemColor} numberOfLines={1}>
          {item.primary_color}
        </Text>
        {item.is_favorite && (
          <HeartIcon size={16} color={COLORS.error.text} filled />
        )}
      </View>
    </TouchableOpacity>
  );

  const renderSuggestionCard = (suggestion, index) => (
    <View key={index} style={styles.suggestionCard}>
      <View style={styles.suggestionHeader}>
        <View style={styles.suggestionIcon}>
          <StarIcon size={20} color={COLORS.primary} />
        </View>
        <Text style={styles.suggestionTitle}>
          {suggestion.suggestion_type === 'complete_outfit' ? 'Complete Outfit' : 'Item Pairing'}
        </Text>
        {suggestion.confidence && (
          <View style={styles.confidenceContainer}>
            <Text style={styles.confidenceText}>
              {Math.round(suggestion.confidence * 100)}%
            </Text>
          </View>
        )}
      </View>
      
      <Text style={styles.suggestionReason} numberOfLines={2}>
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
                  style={styles.suggestionItemImage}
                  resizeMode="cover"
                />
              )}
              <Text style={styles.suggestionItemText} numberOfLines={1}>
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
      <View style={[styles.container, styles.loadingContainer, style]}>
        <ActivityIndicator size="large" color={COLORS.primary} />
        <Text style={styles.loadingText}>Finding wardrobe matches...</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={[styles.container, style]}>
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={loadWardrobeSuggestions}>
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
      <View style={[styles.container, style]}>
        <View style={styles.emptyState}>
          <WardrobeIcon size={48} color={COLORS.text.secondary} />
          <Text style={styles.emptyTitle}>No Wardrobe Matches Found</Text>
          <Text style={styles.emptySubtitle}>
            Analyze more outfits to build your wardrobe and get personalized suggestions!
          </Text>
          <TouchableOpacity style={styles.buildWardrobeButton} onPress={onNavigateToWardrobe}>
            <Text style={styles.buildWardrobeText}>View My Wardrobe</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, style]}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <TrendingUpIcon size={24} color={COLORS.primary} />
          <Text style={styles.headerTitle}>Wardrobe Suggestions</Text>
        </View>
        <TouchableOpacity onPress={onNavigateToWardrobe}>
          <Text style={styles.viewAllText}>View All</Text>
        </TouchableOpacity>
      </View>

      <ScrollView showsVerticalScrollIndicator={false}>
        {/* Matching Items from Wardrobe */}
        {hasMatchingItems && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Items from Your Wardrobe</Text>
            <ScrollView horizontal style={styles.matchingItemsContainer} showsHorizontalScrollIndicator={false}>
              {matchingItems.slice(0, 6).map(renderMatchingItem)}
            </ScrollView>
          </View>
        )}

        {/* AI-Generated Outfit Suggestions */}
        {hasSuggestions && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Outfit Suggestions</Text>
            {suggestions.suggestions.slice(0, 3).map(renderSuggestionCard)}
          </View>
        )}

        {/* Call to Action */}
        <TouchableOpacity style={styles.ctaButton} onPress={onNavigateToWardrobe}>
          <ShoppingBagIcon size={20} color={COLORS.white} />
          <Text style={styles.ctaText}>Explore My Wardrobe</Text>
          <ArrowRightIcon size={16} color={COLORS.white} />
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 16,
    marginVertical: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  loadingContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 120,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    color: COLORS.text.secondary,
  },
  errorContainer: {
    alignItems: 'center',
    padding: 20,
  },
  errorText: {
    fontSize: 14,
    color: COLORS.error.text,
    textAlign: 'center',
    marginBottom: 12,
  },
  retryButton: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 6,
  },
  retryText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '600',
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
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginLeft: 8,
  },
  viewAllText: {
    fontSize: 14,
    color: COLORS.primary,
    fontWeight: '500',
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: 12,
  },
  matchingItemsContainer: {
    flexDirection: 'row',
  },
  matchingItem: {
    width: 100,
    marginRight: 12,
    backgroundColor: COLORS.background,
    borderRadius: 8,
    overflow: 'hidden',
  },
  itemImage: {
    width: '100%',
    height: 80,
    backgroundColor: COLORS.lightGray,
  },
  itemInfo: {
    padding: 8,
    flexDirection: 'column',
    alignItems: 'flex-start',
  },
  itemType: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.text.primary,
    textTransform: 'capitalize',
  },
  itemColor: {
    fontSize: 11,
    color: COLORS.text.secondary,
    textTransform: 'capitalize',
    marginTop: 2,
  },
  suggestionCard: {
    backgroundColor: COLORS.background,
    borderRadius: 8,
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
    borderRadius: 16,
    backgroundColor: COLORS.primary + '20',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  suggestionTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text.primary,
  },
  confidenceContainer: {
    backgroundColor: COLORS.success.background,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  confidenceText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.success.text,
  },
  suggestionReason: {
    fontSize: 13,
    color: COLORS.text.secondary,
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
    borderRadius: 6,
    backgroundColor: COLORS.lightGray,
    marginBottom: 4,
  },
  suggestionItemText: {
    fontSize: 10,
    color: COLORS.text.secondary,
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
    color: COLORS.text.primary,
    marginTop: 12,
    marginBottom: 8,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 14,
    color: COLORS.text.secondary,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 16,
  },
  buildWardrobeButton: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  buildWardrobeText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '600',
  },
  ctaButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primary,
    paddingVertical: 12,
    borderRadius: 8,
    gap: 8,
  },
  ctaText: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: '600',
  },
});

export default WardrobeSuggestions;