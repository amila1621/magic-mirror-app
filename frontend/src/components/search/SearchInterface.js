import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  FlatList,
  ActivityIndicator,
  Keyboard
} from 'react-native';
import { Input } from '../../design-system/components';
import { COLORS, TYPOGRAPHY, SPACING, RADIUS, SHADOWS } from '../../design-system/tokens';
import { ACCESSIBILITY_ROLES } from '../../utils/accessibility';
import { searchApi } from '../../api';
import Logger from '../../utils/logger';
import Icon from '../../utils/Icons';

/**
 * Enhanced Search Interface Component for Phase 3
 * Provides unified text search, visual search, and filter capabilities
 */
const SearchInterface = ({
  onSearchResults = () => {},
  onSearchStart = () => {},
  onError = () => {},
  style,
  placeholder = "Search outfits...",
  showFilters = true,
  showSuggestions = true,
  autoFocus = false,
  initialQuery = ''
}) => {
  const { t } = useTranslation();
  // Search state
  const [query, setQuery] = useState(initialQuery);
  const [isSearching, setIsSearching] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestionsVisible] = useState(false);
  const [recentSearches, setRecentSearches] = useState([]);
  
  // Filter state
  const [activeFilters, setActiveFilters] = useState([]);
  const [showFilterPanel, setShowFilterPanel] = useState(false);
  
  // Component refs
  const searchInputRef = useRef(null);
  const suggestionTimeoutRef = useRef(null);

  // Available filter options
  const filterOptions = [
    { id: 'casual', label: 'Casual', type: 'style' },
    { id: 'formal', label: 'Formal', type: 'style' },
    { id: 'summer', label: 'Summer', type: 'season' },
    { id: 'winter', label: 'Winter', type: 'season' },
    { id: 'trending', label: 'Trending', type: 'special' },
    { id: 'high-rated', label: 'High Rated', type: 'score' },
  ];

  // Load recent searches on mount
  useEffect(() => {
    loadRecentSearches();
  }, []);

  // Auto-focus if requested
  useEffect(() => {
    if (autoFocus) {
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 100);
    }
  }, [autoFocus]);

  // Debounced suggestions loading
  useEffect(() => {
    if (!showSuggestions) return;

    // Clear previous timeout
    if (suggestionTimeoutRef.current) {
      clearTimeout(suggestionTimeoutRef.current);
    }

    // Set new timeout for suggestions
    if (query.length >= 2) {
      suggestionTimeoutRef.current = setTimeout(() => {
        loadSuggestions(query);
      }, 300);
    } else {
      setSuggestions([]);
    }

    return () => {
      if (suggestionTimeoutRef.current) {
        clearTimeout(suggestionTimeoutRef.current);
      }
    };
  }, [query, showSuggestions]);

  // Load search suggestions
  const loadSuggestions = useCallback(async (searchQuery) => {
    try {
      const suggestions = await searchApi.getSearchSuggestions(searchQuery);
      setSuggestions(suggestions);
      setShowSuggestionsVisible(true);
    } catch (error) {
      Logger.error('Failed to load suggestions:', error);
      setSuggestions([]);
    }
  }, []);

  // Load recent searches
  const loadRecentSearches = useCallback(async () => {
    try {
      const history = await searchApi.getSearchHistory(10);
      setRecentSearches(history.map(item => item.query || item));
    } catch (error) {
      Logger.error('Failed to load search history:', error);
    }
  }, []);

  // Handle search execution
  const executeSearch = useCallback(async (searchQuery = query, additionalFilters = []) => {
    if (!searchQuery.trim()) {
      return;
    }

    setIsSearching(true);
    setShowSuggestionsVisible(false);
    Keyboard.dismiss();
    
    onSearchStart();

    try {
      Logger.log('🔍 Executing search:', { query: searchQuery, filters: [...activeFilters, ...additionalFilters] });

      const results = await searchApi.searchByText(searchQuery, {
        filters: [...activeFilters, ...additionalFilters],
        limit: 20,
        sortBy: 'relevance'
      });

      Logger.log('✅ Search results received:', { count: results.outfits?.length || 0 });

      onSearchResults(results, searchQuery);

      // Add to recent searches (deduplicate)
      setRecentSearches(prev => {
        const filtered = prev.filter(search => search !== searchQuery);
        return [searchQuery, ...filtered].slice(0, 10);
      });

    } catch (error) {
      Logger.error('❌ Search failed:', error);
      onError(error);
    } finally {
      setIsSearching(false);
    }
  }, [query, activeFilters, onSearchResults, onSearchStart, onError]);

  // Handle query change
  const handleQueryChange = useCallback((text) => {
    setQuery(text);
  }, []);

  // Handle suggestion selection
  const handleSuggestionSelect = useCallback((suggestion) => {
    setQuery(suggestion);
    setShowSuggestionsVisible(false);
    executeSearch(suggestion);
  }, [executeSearch]);

  // Handle recent search selection
  const handleRecentSearchSelect = useCallback((recentQuery) => {
    setQuery(recentQuery);
    executeSearch(recentQuery);
  }, [executeSearch]);

  // Handle filter toggle
  const toggleFilter = useCallback((filter) => {
    setActiveFilters(prev => {
      const isActive = prev.some(f => f.id === filter.id);
      if (isActive) {
        return prev.filter(f => f.id !== filter.id);
      } else {
        return [...prev, filter];
      }
    });
  }, []);

  // Handle filter application
  const applyFilters = useCallback(() => {
    if (query.trim()) {
      executeSearch(query, []);
    }
    setShowFilterPanel(false);
  }, [query, executeSearch]);

  // Clear all filters
  const clearFilters = useCallback(() => {
    setActiveFilters([]);
  }, []);

  // Handle search input focus
  const handleSearchFocus = useCallback(() => {
    if (query.length < 2 && recentSearches.length > 0) {
      setShowSuggestionsVisible(true);
      setSuggestions(recentSearches);
    }
  }, [query, recentSearches]);

  // Handle search input blur
  const handleSearchBlur = useCallback(() => {
    // Delay hiding suggestions to allow for selection
    setTimeout(() => {
      setShowSuggestionsVisible(false);
    }, 200);
  }, []);

  // Render suggestion item
  const renderSuggestionItem = useCallback(({ item, index }) => (
    <TouchableOpacity
      key={`suggestion-${index}`}
      style={styles.suggestionItem}
      onPress={() => handleSuggestionSelect(item)}
      accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
      accessibilityLabel={`Search for ${item}`}
    >
      <Icon name="search" size={16} color={COLORS.text.secondary} />
      <Text style={styles.suggestionText}>{item}</Text>
    </TouchableOpacity>
  ), [handleSuggestionSelect]);

  // Render filter chip
  const renderFilterChip = useCallback((filter, isActive) => (
    <TouchableOpacity
      key={filter.id}
      style={[
        styles.filterChip,
        isActive && styles.filterChipActive
      ]}
      onPress={() => toggleFilter(filter)}
      accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
      accessibilityLabel={`${isActive ? 'Remove' : 'Add'} ${filter.label} filter`}
      accessibilityState={{ selected: isActive }}
    >
      <Text style={[
        styles.filterChipText,
        isActive && styles.filterChipTextActive
      ]}>
        {filter.label}
      </Text>
    </TouchableOpacity>
  ), [toggleFilter]);

  return (
    <View style={[styles.container, style]}>
      {/* Search Input */}
      <View style={styles.searchInputContainer}>
        <Input
          ref={searchInputRef}
          placeholder={placeholder}
          value={query}
          onChangeText={handleQueryChange}
          onSubmitEditing={() => executeSearch()}
          onFocus={handleSearchFocus}
          onBlur={handleSearchBlur}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
          leftIcon={
            isSearching ? (
              <ActivityIndicator size="small" color={COLORS.primary} />
            ) : (
              <Icon name="search" size={20} color={COLORS.text.secondary} />
            )
          }
          rightIcon={
            query.length > 0 ? (
              <TouchableOpacity
                onPress={() => {
                  setQuery('');
                  setShowSuggestionsVisible(false);
                }}
                accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
                accessibilityLabel={t('search.clearSearch')}
              >
                <Icon name="close" size={20} color={COLORS.text.secondary} />
              </TouchableOpacity>
            ) : showFilters ? (
              <TouchableOpacity
                onPress={() => setShowFilterPanel(!showFilterPanel)}
                accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
                accessibilityLabel={t('search.openFilters')}
              >
                <Icon 
                  name="tune" 
                  size={20} 
                  color={activeFilters.length > 0 ? COLORS.primary : COLORS.text.secondary} 
                />
                {activeFilters.length > 0 && (
                  <View style={styles.filterBadge}>
                    <Text style={styles.filterBadgeText}>{activeFilters.length}</Text>
                  </View>
                )}
              </TouchableOpacity>
            ) : null
          }
          containerStyle={styles.searchInput}
          testID="search-input"
        />
      </View>

      {/* Quick Filter Chips */}
      {showFilters && !showFilterPanel && activeFilters.length === 0 && (
        <View style={styles.quickFilters}>
          <ScrollView 
            horizontal 
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.quickFiltersContent}
          >
            {filterOptions.slice(0, 6).map(filter => {
              const isActive = activeFilters.some(f => f.id === filter.id);
              return renderFilterChip(filter, isActive);
            })}
          </ScrollView>
        </View>
      )}

      {/* Active Filters Display */}
      {activeFilters.length > 0 && (
        <View style={styles.activeFilters}>
          <ScrollView 
            horizontal 
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.activeFiltersContent}
          >
            {activeFilters.map(filter => renderFilterChip(filter, true))}
            <TouchableOpacity
              style={styles.clearFiltersButton}
              onPress={clearFilters}
              accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
              accessibilityLabel={t('search.clearAllFilters')}
            >
              <Text style={styles.clearFiltersText}>{t('search.clearAllFilters')}</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      )}

      {/* Suggestions Dropdown */}
      {showSuggestionsVisible && (suggestions.length > 0 || recentSearches.length > 0) && (
        <View style={styles.suggestionsContainer}>
          <FlatList
            data={suggestions.length > 0 ? suggestions : recentSearches.slice(0, 5)}
            renderItem={renderSuggestionItem}
            keyExtractor={(item, index) => `suggestion-${index}`}
            style={styles.suggestionsList}
            maxToRenderPerBatch={10}
            windowSize={10}
            removeClippedSubviews={true}
            ListHeaderComponent={
              suggestions.length === 0 && recentSearches.length > 0 ? (
                <View style={styles.suggestionsHeader}>
                  <Text style={styles.suggestionsHeaderText}>Recent Searches</Text>
                </View>
              ) : null
            }
          />
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    zIndex: 1000, // Ensure suggestions appear above other content
  },
  
  searchInputContainer: {
    marginBottom: SPACING.sm,
  },
  
  searchInput: {
    marginVertical: 0,
  },
  
  quickFilters: {
    marginBottom: SPACING.sm,
  },
  
  quickFiltersContent: {
    paddingHorizontal: SPACING.md,
  },
  
  activeFilters: {
    marginBottom: SPACING.sm,
  },
  
  activeFiltersContent: {
    paddingHorizontal: SPACING.md,
  },
  
  filterChip: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border.primary,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    marginRight: SPACING.xs,
    minHeight: 32,
    justifyContent: 'center',
    borderRadius: 20,
  },
  
  filterChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  
  filterChipText: {
    fontSize: TYPOGRAPHY.fontSize.sm,
    color: COLORS.text.primary,
    fontWeight: TYPOGRAPHY.fontWeight.medium,
  },
  
  filterChipTextActive: {
    color: COLORS.white,
  },
  
  clearFiltersButton: {
    backgroundColor: COLORS.gray[100],
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    justifyContent: 'center',
    marginRight: SPACING.xs,
  },
  
  clearFiltersText: {
    fontSize: TYPOGRAPHY.fontSize.sm,
    color: COLORS.text.secondary,
    fontWeight: TYPOGRAPHY.fontWeight.medium,
  },
  
  filterBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: COLORS.error,
    minWidth: 16,
    height: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  
  filterBadgeText: {
    color: COLORS.white,
    fontSize: 10,
    fontWeight: TYPOGRAPHY.fontWeight.bold,
  },
  
  suggestionsContainer: {
    position: 'absolute',
    top: '100%',
    left: 0,
    right: 0,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border?.secondary || '#e5e5e5',
    maxHeight: 300,
    zIndex: 1001,
    borderRadius: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  
  suggestionsList: {
    flex: 1,
  },
  
  suggestionsHeader: {
    padding: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border.secondary,
  },
  
  suggestionsHeaderText: {
    fontSize: TYPOGRAPHY.fontSize.sm,
    color: COLORS.text.secondary,
    fontWeight: TYPOGRAPHY.fontWeight.medium,
  },
  
  suggestionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border.secondary,
  },
  
  suggestionText: {
    flex: 1,
    marginLeft: SPACING.sm,
    fontSize: TYPOGRAPHY.fontSize.base,
    color: COLORS.text.primary,
  },
});

export default SearchInterface;