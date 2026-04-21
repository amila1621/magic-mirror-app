import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { COLORS } from '../../constants/colors';
import { FilterIcon, GridIcon, ListIcon } from '../../utils/MaterialIcons';
import { AppHeader } from '../../components/common';
import wardrobeApi from '../../api/wardrobeApi';
import WardrobeItem from '../../components/wardrobe/WardrobeItem';
import WardrobeFilters from '../../components/wardrobe/WardrobeFilters';
import WardrobeStats from '../../components/wardrobe/WardrobeStats';
import WardrobeCharts from '../../components/wardrobe/WardrobeCharts';
import WardrobeInsights from '../../components/wardrobe/WardrobeInsights';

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

  const loadWardrobe = useCallback(async (activeFilters = filters) => {
    try {
      setError(null);
      const response = await wardrobeApi.getWardrobe(activeFilters);
      setWardrobeItems(response.data?.items || []);
    } catch (err) {
      console.error('Error loading wardrobe:', err);
      setWardrobeItems([]);
      if (err.response?.status !== 403) {
        setError('Failed to load wardrobe items');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [filters]);

  const loadStats = useCallback(async () => {
    try {
      const response = await wardrobeApi.getWardrobeStats();
      setStats(response.data);
    } catch (err) {
      console.error('Error loading wardrobe stats:', err);
    }
  }, []);

  // Refresh whenever the tab comes into focus
  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      loadWardrobe(filters);
      loadStats();
    }, [])
  );

  const onRefresh = () => {
    setRefreshing(true);
    loadWardrobe(filters);
    loadStats();
  };

  const toggleFavorite = async (item) => {
    try {
      await wardrobeApi.toggleFavorite(item.id, !item.is_favorite);
      setWardrobeItems(prev =>
        prev.map(w => w.id === item.id ? { ...w, is_favorite: !w.is_favorite } : w)
      );
    } catch (err) {
      console.error('Toggle favorite error:', err);
    }
  };

  const deleteItem = async (item) => {
    try {
      await wardrobeApi.deleteWardrobeItem(item.id);
      setWardrobeItems(prev => prev.filter(w => w.id !== item.id));
      loadStats();
    } catch (err) {
      console.error('Delete item error:', err);
    }
  };

  const applyFilters = (newFilters) => {
    setFilters(newFilters);
    loadWardrobe(newFilters);
  };

  const clearFilters = () => {
    setFilters({});
    loadWardrobe({});
  };

  const hasActiveFilters = Object.keys(filters).length > 0;
  const activeFilterCount = Object.keys(filters).filter(k => filters[k]).length;

  const renderItem = ({ item }) => (
    <WardrobeItem
      item={item}
      gridView={gridView}
      onToggleFavorite={() => toggleFavorite(item)}
      onDelete={() => deleteItem(item)}
    />
  );

  const EmptyState = () => (
    <View style={styles.emptyState}>
      <MaterialCommunityIcons name="hanger" size={72} color={COLORS.lightGray} />
      <Text style={styles.emptyTitle}>
        {hasActiveFilters ? t('wardrobe.noFilterResults') : t('wardrobe.empty')}
      </Text>
      <Text style={styles.emptySubtitle}>
        {hasActiveFilters ? t('wardrobe.clearFilters') : t('wardrobe.addItems')}
      </Text>
      {hasActiveFilters && (
        <TouchableOpacity style={styles.clearBtn} onPress={clearFilters}>
          <Text style={styles.clearBtnText}>{t('wardrobe.clearFilters')}</Text>
        </TouchableOpacity>
      )}
    </View>
  );

  const headerRight = (
    <View style={styles.headerActions}>
      <TouchableOpacity
        style={[styles.headerBtn, showFilters && styles.headerBtnActive]}
        onPress={() => setShowFilters(!showFilters)}
      >
        <FilterIcon size={20} color={COLORS.white} />
        {activeFilterCount > 0 && (
          <View style={styles.filterBadge}>
            <Text style={styles.filterBadgeText}>{activeFilterCount}</Text>
          </View>
        )}
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.headerBtn}
        onPress={() => setGridView(!gridView)}
      >
        {gridView
          ? <ListIcon size={20} color={COLORS.white} />
          : <GridIcon size={20} color={COLORS.white} />
        }
      </TouchableOpacity>
    </View>
  );

  if (loading) {
    return (
      <View style={styles.safeArea}>
        <AppHeader title={t('wardrobe.title')} showBackButton={true}
        onBackPress={() => navigation.goBack()} />
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.safeArea}>
      <AppHeader
        title={t('wardrobe.title')}
        showBackButton={true}
        onBackPress={() => navigation.goBack()}
        rightComponent={headerRight}
      />

      {/* Filters panel */}
      {showFilters && (
        <WardrobeFilters
          filters={filters}
          onFiltersChange={applyFilters}
          onClose={() => setShowFilters(false)}
          stats={stats}
        />
      )}

      {/* Error banner */}
      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={() => loadWardrobe(filters)}>
            <Text style={styles.retryText}>{t('common.retry')}</Text>
          </TouchableOpacity>
        </View>
      )}

      <FlatList
        data={wardrobeItems}
        renderItem={renderItem}
        keyExtractor={(item) => item.id.toString()}
        numColumns={gridView ? 3 : 1}
        key={gridView ? 'grid' : 'list'}
        ListHeaderComponent={
          wardrobeItems.length > 0 ? (
            <>
              {stats && <WardrobeStats stats={stats} />}
              <WardrobeCharts stats={stats} items={wardrobeItems} />
              <WardrobeInsights stats={stats} />
            </>
          ) : null
        }
        ListHeaderComponentStyle={styles.statsWrapper}
        contentContainerStyle={[
          gridView ? styles.gridContainer : styles.listContainer,
          wardrobeItems.length === 0 && styles.emptyContainer,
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
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Header action buttons (right side of AppHeader)
  headerActions: {
    flexDirection: 'row',
    gap: 8,
  },
  headerBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  headerBtnActive: {
    backgroundColor: 'rgba(255,255,255,0.35)',
  },
  filterBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBadgeText: {
    fontSize: 9,
    color: COLORS.white,
    fontWeight: '700',
  },

  // Stats
  statsWrapper: {
    paddingBottom: 8,
  },

  // Lists
  gridContainer: {
    paddingHorizontal: 4,
    paddingTop: 4,
    paddingBottom: 20,
  },
  listContainer: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 20,
  },
  emptyContainer: {
    flexGrow: 1,
  },

  // Empty state
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
    paddingVertical: 80,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: COLORS.text.primary,
    textAlign: 'center',
    marginTop: 20,
    marginBottom: 10,
  },
  emptySubtitle: {
    fontSize: 15,
    color: COLORS.text.secondary,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 24,
  },
  clearBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 28,
    paddingVertical: 12,
    borderRadius: 24,
  },
  clearBtnText: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: '600',
  },

  // Error
  errorBanner: {
    backgroundColor: '#FFF0F3',
    marginHorizontal: 16,
    marginTop: 8,
    padding: 12,
    borderRadius: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  errorText: {
    fontSize: 13,
    color: '#C0392B',
    flex: 1,
  },
  retryText: {
    fontSize: 13,
    color: COLORS.primary,
    fontWeight: '600',
    marginLeft: 12,
  },
});

export default WardrobeScreen;
