import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View,
  StyleSheet,
  SafeAreaView,
  StatusBar,
  Alert,
  BackHandler
} from 'react-native';
import { useTranslation } from 'react-i18next';
import * as FileSystem from 'expo-file-system';
import { SearchInterface, SearchResults } from '../../components/search';
import { AppHeader } from '../../components/common';
import { searchApi } from '../../api';
import { SPACING } from '../../design-system/tokens';
import { SCREENS } from '../../constants/routes';
import Logger from '../../utils/logger';
import useAuthStore from '../../store/zustand/authStore';
import { useFocusEffect } from '@react-navigation/native';
import { useTheme } from '../../utils/ThemeContext';

/**
 * Main Search Screen for Phase 3 Search & Discovery
 * Integrates search interface, results, and navigation
 */
const SearchScreen = ({ navigation, route }) => {
  const { t } = useTranslation();
  const { theme, isDarkMode } = useTheme();
  // Search state
  const [searchResults, setSearchResults] = useState({});
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [currentQuery, setCurrentQuery] = useState('');
  
  const user = useAuthStore((state) => state.user);

  // Pagination state
  const [hasMoreResults, setHasMoreResults] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  // Component refs
  const searchStateRef = useRef({
    query: '',
    filters: [],
    offset: 0
  });

  // Handle initial search from navigation params
  useEffect(() => {
    const { searchQuery, searchFilters } = route.params || {};
    if (searchQuery) {
      searchStateRef.current.query = searchQuery;
      searchStateRef.current.filters = searchFilters || [];
      executeSearch(searchQuery, searchFilters);
    }
  }, [route.params]);

  // Handle back button
  useFocusEffect(
    useCallback(() => {
      const onBackPress = () => {
        if (searchResults.outfits?.length > 0) {
          // Show confirmation if user has search results
          Alert.alert(
            'Leave Search',
            'Are you sure you want to leave? Your search results will be lost.',
            [
              { text: 'Stay', style: 'cancel' },
              { text: 'Leave', style: 'destructive', onPress: () => navigation.goBack() }
            ]
          );
          return true;
        }
        return false;
      };

      const subscription = BackHandler.addEventListener('hardwareBackPress', onBackPress);
      return () => subscription?.remove();
    }, [searchResults.outfits, navigation])
  );

  // Execute search
  const executeSearch = useCallback(async (query, filters = [], offset = 0) => {
    try {
      Logger.log('🔍 Executing search:', { query, filters, offset });

      // Update search state
      if (offset === 0) {
        setIsSearching(true);
        setSearchError(null);
        setCurrentQuery(query);
      } else {
        setLoadingMore(true);
      }

      // Update ref for pagination
      searchStateRef.current = { query, filters, offset };

      const results = await searchApi.searchByText(query, {
        filters,
        limit: 20,
        offset,
        sortBy: 'relevance'
      });

      Logger.log('✅ Search completed:', { 
        resultCount: results.outfits?.length || 0,
        hasMore: results.hasMore 
      });

      if (offset === 0) {
        // New search - replace results
        setSearchResults(results);
      } else {
        // Load more - append results
        setSearchResults(prevResults => ({
          ...results,
          outfits: [...(prevResults.outfits || []), ...(results.outfits || [])]
        }));
      }

      setHasMoreResults(results.hasMore || false);

    } catch (error) {
      Logger.error('❌ Search failed:', error);
      
      const errorMessage = error.message || 'Search failed. Please try again.';
      setSearchError(errorMessage);
      
      if (offset === 0) {
        setSearchResults({});
      }

      // Show error alert for user-facing errors
      if (!error.message?.includes('timeout') && !error.message?.includes('Network')) {
        Alert.alert('Search Error', errorMessage);
      }
    } finally {
      setIsSearching(false);
      setLoadingMore(false);
    }
  }, []);

  // Handle search start
  const handleSearchStart = useCallback(() => {
    setIsSearching(true);
    setSearchError(null);
  }, []);

  // Handle search results
  const handleSearchResults = useCallback((results, query) => {
    setSearchResults(results);
    setCurrentQuery(query);
    setHasMoreResults(results.hasMore || false);
  }, []);

  // Handle search error
  const handleSearchError = useCallback((error) => {
    setSearchError(error.message || 'Search failed');
    setSearchResults({});
  }, []);

  // Handle outfit press
  const handleOutfitPress = useCallback((outfit) => {
    Logger.log('📱 Navigating to outfit details:', outfit.id);
    
    navigation.navigate(SCREENS.OUTFIT_DETAILS, {
      outfitId: outfit.id,
      outfit: outfit,
      source: 'search',
      searchQuery: currentQuery
    });
  }, [navigation, currentQuery]);

  // Handle try-on press: download the result photo to the cache so it can be
  // uploaded as the garment image (VirtualTryOnScreen deletes it afterwards)
  const handleTryOnPress = useCallback(async (outfit) => {
    const imageUrl = outfit.imageUrl || outfit.thumbnailUrl;
    if (!imageUrl) return;
    try {
      const { uri } = await FileSystem.downloadAsync(
        imageUrl,
        `${FileSystem.cacheDirectory}tryon-garment-${Date.now()}.jpg`
      );
      navigation.navigate(SCREENS.VIRTUAL_TRYON, {
        garmentUri: uri,
        garmentSource: 'search',
        garmentPhotoType: 'model',
      });
    } catch (error) {
      Logger.error('Could not prepare try-on image:', error);
      Alert.alert(t('virtualTryOn.title'), t('virtualTryOn.errors.network_error'));
    }
  }, [navigation, t]);

  // Handle load more
  const handleLoadMore = useCallback(() => {
    if (!hasMoreResults || loadingMore || isSearching) {
      return;
    }

    const { query, filters, offset } = searchStateRef.current;
    const newOffset = (searchResults.outfits?.length || 0);
    
    executeSearch(query, filters, newOffset);
  }, [hasMoreResults, loadingMore, isSearching, searchResults.outfits, executeSearch]);

  // Handle refresh
  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    
    try {
      const { query, filters } = searchStateRef.current;
      if (query) {
        await executeSearch(query, filters, 0);
      }
    } catch (error) {
      Logger.error('❌ Refresh failed:', error);
    } finally {
      setRefreshing(false);
    }
  }, [executeSearch]);

  // Handle visual search (camera button)
  const handleVisualSearch = useCallback(() => {
    Logger.log('📸 Starting visual search');
    
    navigation.navigate(SCREENS.CAMERA_SEARCH, {
      returnTo: 'Search'
    });
  }, [navigation]);

  // Handle trending outfits
  const handleShowTrending = useCallback(async () => {
    try {
      setIsSearching(true);
      setSearchError(null);
      setCurrentQuery('trending');

      const results = await searchApi.getTrending({
        timeframe: '24h',
        limit: 20
      });

      setSearchResults(results);
      setHasMoreResults(false); // Trending doesn't have pagination typically

    } catch (error) {
      Logger.error('❌ Failed to load trending:', error);
      setSearchError(error.message || 'Failed to load trending outfits');
    } finally {
      setIsSearching(false);
    }
  }, []);

  // Handle discovery feed
  const handleShowDiscovery = useCallback(async () => {
    try {
      setIsSearching(true);
      setSearchError(null);
      setCurrentQuery('discovery');

      const styleMap = user?.stylePreferences || {};
      const userPreferences = {
        preferred_styles: Object.keys(styleMap).filter(k => styleMap[k]),
        favorite_colors: Array.isArray(user?.favoriteColors) ? user.favoriteColors : [],
        common_occasions: Array.isArray(user?.commonOccasions) ? user.commonOccasions : [],
      };

      const results = await searchApi.getDiscoveryFeed(userPreferences, {
        limit: 30,
        diversity_factor: 0.7
      });

      // Convert discovery format to search results format
      const discoveryResults = {
        outfits: results.sections?.flatMap(section => section.outfits) || [],
        total: results.total || 0,
        hasMore: false,
        searchId: results.refreshId
      };

      setSearchResults(discoveryResults);
      setHasMoreResults(false);

    } catch (error) {
      Logger.error('❌ Failed to load discovery feed:', error);
      setSearchError(error.message || 'Failed to load personalized recommendations');
    } finally {
      setIsSearching(false);
    }
  }, [user]);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar barStyle={isDarkMode ? 'light-content' : 'dark-content'} backgroundColor={theme.background} />
      
      {/* Header */}
      <AppHeader
        title={t('search.title')}
        showBack={true}
        onBackPress={() => navigation.goBack()}
        rightActions={[
          {
            icon: 'camera',
            onPress: handleVisualSearch,
            accessibilityLabel: 'Visual search with camera'
          },
          {
            icon: 'trending-up',
            onPress: handleShowTrending,
            accessibilityLabel: 'Show trending outfits'
          },
          {
            icon: 'compass',
            onPress: handleShowDiscovery,
            accessibilityLabel: 'Show discovery feed'
          }
        ]}
      />

      {/* Search Interface */}
      <View style={[styles.searchContainer, { backgroundColor: theme.surface, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: isDarkMode ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)' }]}>
        <SearchInterface
          onSearchResults={handleSearchResults}
          onSearchStart={handleSearchStart}
          onError={handleSearchError}
          autoFocus={true}
          placeholder={t('search.placeholder')}
          showFilters={true}
          showSuggestions={true}
          initialQuery={route.params?.searchQuery || ''}
        />
      </View>

      {/* Search Results */}
      <View style={styles.resultsContainer}>
        <SearchResults
          results={searchResults}
          loading={isSearching}
          error={searchError}
          onOutfitPress={handleOutfitPress}
          onTryOn={handleTryOnPress}
          onLoadMore={handleLoadMore}
          onRefresh={handleRefresh}
          refreshing={refreshing}
          showTryOnButton={true}
          showScores={true}
          gridColumns={2}
        />
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },

  searchContainer: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },

  resultsContainer: {
    flex: 1,
  },
});

export default SearchScreen;