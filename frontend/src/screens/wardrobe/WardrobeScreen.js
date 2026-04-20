import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Alert,
  RefreshControl,
  ActivityIndicator
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { COLORS } from '../../constants/colors';
import { FilterIcon, GridIcon, ListIcon } from '../../utils/MaterialIcons';
import wardrobeApi from '../../api/wardrobeApi';
import WardrobeItem from '../../components/wardrobe/WardrobeItem';
import WardrobeFilters from '../../components/wardrobe/WardrobeFilters';
import WardrobeStats from '../../components/wardrobe/WardrobeStats';
import AppHeader from '../../components/common/AppHeader';

const WardrobeScreen = ({ navigation }) => {
  const { t } = useTranslation();
  const [wardrobeItems, setWardrobeItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [gridView, setGridView] = useState(true);
  const [stats, setStats] = useState(null);
  const [filters, setFilters] = useState({});
  const [error, setError] = useState(null);

  useEffect(() => {
    loadWardrobe();
    loadStats();
  }, []);

  useEffect(() => {
    if (Object.keys(filters).length > 0) {
      loadWardrobe();
    }
  }, [filters]);

  const loadWardrobe = async () => {
    try {
      setError(null);
      const response = await wardrobeApi.getWardrobe(filters);
      // The API returns paginated data: response.data.data contains the actual items
      setWardrobeItems(response.data?.data || []);
    } catch (error) {
      console.error('Error loading wardrobe:', error);
      // Handle 403 authentication errors gracefully - just show empty state
      if (error.response?.status === 403) {
        console.log('Wardrobe endpoint authentication issue - showing empty state');
        setError(null); // Don't show error, just empty state
      } else {
        setError('Failed to load wardrobe items');
      }
      setWardrobeItems([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const loadStats = async () => {
    try {
      const response = await wardrobeApi.getWardrobeStats();
      setStats(response);
    } catch (error) {
      console.error('Error loading wardrobe stats:', error);
      // Silently handle 422 errors (route conflict)
      if (error.response?.status === 422) {
        console.log('Wardrobe stats endpoint not available (route conflict)');
        setStats({ total_items: 0, total_outfits: 0, favorite_items: 0 });
      }
    }
  };

  const onRefresh = () => {
    setRefreshing(true);
    loadWardrobe();
    loadStats();
  };

  const toggleFavorite = async (item) => {
    try {
      const newFavoriteStatus = !item.is_favorite;
      await wardrobeApi.toggleFavorite(item.id, newFavoriteStatus);
      
      // Update local state
      setWardrobeItems(prevItems =>
        prevItems.map(wardrobeItem =>
          wardrobeItem.id === item.id
            ? { ...wardrobeItem, is_favorite: newFavoriteStatus }
            : wardrobeItem
        )
      );
    } catch (error) {
      console.error('Error toggling favorite:', error);
      Alert.alert('Error', 'Failed to update favorite status');
    }
  };

  const deleteItem = async (item) => {
    Alert.alert(
      'Delete Item',
      `Are you sure you want to remove this ${item.item_type} from your wardrobe?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await wardrobeApi.deleteWardrobeItem(item.id);
              setWardrobeItems(prevItems =>
                prevItems.filter(wardrobeItem => wardrobeItem.id !== item.id)
              );
              loadStats(); // Refresh stats
            } catch (error) {
              console.error('Error deleting item:', error);
              Alert.alert('Error', 'Failed to delete item');
            }
          }
        }
      ]
    );
  };

  const clearFilters = () => {
    setFilters({});
  };

  const hasActiveFilters = Object.keys(filters).length > 0;

  const renderWardrobeItem = ({ item }) => (
    <WardrobeItem
      item={item}
      gridView={gridView}
      onToggleFavorite={() => toggleFavorite(item)}
      onDelete={() => deleteItem(item)}
    />
  );

  const EmptyState = () => (
    <View style={styles.emptyState}>
      <Text style={styles.emptyTitle}>
        {hasActiveFilters ? t('wardrobe.empty') : t('wardrobe.empty')}
      </Text>
      <Text style={styles.emptySubtitle}>
        {hasActiveFilters
          ? t('wardrobe.addItems')
          : t('wardrobe.addItems')
        }
      </Text>
      {hasActiveFilters && (
        <TouchableOpacity style={styles.clearFiltersButton} onPress={clearFilters}>
          <Text style={styles.clearFiltersText}>{t('common.back')}</Text>
        </TouchableOpacity>
      )}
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

  // Header right component with filter and view toggle buttons
  const HeaderRightComponent = () => (
    <View style={styles.headerActions}>
      <TouchableOpacity
        style={styles.headerButton}
        onPress={() => setShowFilters(!showFilters)}
      >
        <FilterIcon size={24} color={showFilters ? COLORS.primary : COLORS.white} />
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.headerButton}
        onPress={() => setGridView(!gridView)}
      >
        {gridView ? (
          <ListIcon size={24} color={COLORS.white} />
        ) : (
          <GridIcon size={24} color={COLORS.white} />
        )}
      </TouchableOpacity>
    </View>
  );

  return (
    <>
      {/* App Header */}
      <AppHeader
        title={t('wardrobe.title')}
        showBackButton={true}
        onBackPress={() => navigation.goBack()}
        rightComponent={<HeaderRightComponent />}
      />
      
      <View style={styles.container}>
        {/* Stats */}
       

        {/* Filters */}
      {showFilters && (
        <WardrobeFilters
          filters={filters}
          onFiltersChange={setFilters}
          onClose={() => setShowFilters(false)}
        />
      )}

      {/* Error Message */}
      {error && (
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={loadWardrobe}>
            <Text style={styles.retryText}>{t('common.retry')}</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Wardrobe Items */}
      <FlatList
        data={wardrobeItems}
        renderItem={renderWardrobeItem}
        keyExtractor={(item) => item.id.toString()}
        numColumns={gridView ? 2 : 1}
        key={gridView ? 'grid' : 'list'} // Force re-render when view changes
        contentContainerStyle={[
          styles.listContainer,
          wardrobeItems.length === 0 && styles.emptyListContainer
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[COLORS.primary]}
            tintColor={COLORS.primary}
          />
        }
        ListEmptyComponent={EmptyState}
        showsVerticalScrollIndicator={false}
      />
    </View>
    </>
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
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerButton: {
    padding: 6,
  },
  listContainer: {
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  emptyListContainer: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  emptyState: {
    alignItems: 'center',
    paddingHorizontal: 40,
    paddingVertical: 60,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: COLORS.text.primary,
    textAlign: 'center',
    marginBottom: 12,
  },
  emptySubtitle: {
    fontSize: 16,
    color: COLORS.text.secondary,
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: 24,
  },
  clearFiltersButton: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 24,
  },
  clearFiltersText: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: '600',
  },
  errorContainer: {
    backgroundColor: COLORS.error.background,
    marginHorizontal: 16,
    marginVertical: 8,
    padding: 16,
    borderRadius: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  errorText: {
    color: COLORS.error.text,
    fontSize: 14,
    flex: 1,
  },
  retryButton: {
    backgroundColor: COLORS.error.text,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 6,
    marginLeft: 12,
  },
  retryText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '600',
  },
});

export default WardrobeScreen;