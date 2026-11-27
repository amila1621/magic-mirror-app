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
import { useTheme } from '../../utils/ThemeContext';
import { makeEditorialStyles } from '../../design-system/editorial';
import { FilterIcon, GridIcon, ListIcon } from '../../utils/MaterialIcons';
import { AppHeader } from '../../components/common';
import wardrobeApi from '../../api/wardrobeApi';
import WardrobeItem from '../../components/wardrobe/WardrobeItem';
import WardrobeFilters from '../../components/wardrobe/WardrobeFilters';
import WardrobeStats from '../../components/wardrobe/WardrobeStats';
import WardrobeCharts from '../../components/wardrobe/WardrobeCharts';
import WardrobeInsights from '../../components/wardrobe/WardrobeInsights';
import { SCREENS } from '../../constants/routes';

// Wardrobe categories → FASHN try-on categories
const TRYON_CATEGORY = {
  tops: 'tops',
  outerwear: 'tops',
  bottoms: 'bottoms',
  dresses: 'one-pieces',
  dress: 'one-pieces',
  'one-pieces': 'one-pieces',
};

// Coats and other bulky or layered garments are tried on without removing the
// clothes in the person photo (FASHN segmentation_free); everything else is
// fitted to the body underneath.
const BULKY_TYPE = /\b(coat|jacket|parka|puffer|blazer|cardigan|gilet|trench|bomber|anorak|overcoat|raincoat)\b/i;
const isBulkyGarment = (item) =>
  (item.item_category || '').toLowerCase() === 'outerwear' || BULKY_TYPE.test(item.item_type || '');

const WardrobeScreen = ({ navigation }) => {
  const { t } = useTranslation();
  const { theme, isDarkMode } = useTheme();
  const E = makeEditorialStyles(theme, isDarkMode);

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
      const rawItems = response.data?.items || [];
      // Safety net: deduplicate by category + last word of type + first word of color
      const seen = new Map();
      for (const item of rawItems) {
        const baseType = (item.item_type || '').toLowerCase().trim().split(/\s+/).pop() || 'unknown';
        const baseColor = (item.primary_color || '').toLowerCase().trim().split(/\s+/)[0] || 'unknown';
        const key = `${item.item_category || ''}|${baseType}|${baseColor}`;
        const existing = seen.get(key);
        if (!existing || (item.wear_count || 0) > (existing.wear_count || 0)) {
          seen.set(key, item);
        }
      }
      setWardrobeItems(Array.from(seen.values()));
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
      // Try-on handles clothing only (not footwear or accessories). The item's
      // photo is the whole outfit it was detected in, so tell FASHN which part to use.
      onTryOn={TRYON_CATEGORY[(item.item_category || '').toLowerCase()]
        ? (localImage) => navigation.navigate(SCREENS.VIRTUAL_TRYON, {
          garmentUri: localImage,
          garmentSource: 'wardrobe',
          category: TRYON_CATEGORY[item.item_category.toLowerCase()],
          garmentPhotoType: 'model',
          segmentationFree: isBulkyGarment(item),
        })
        : undefined}
    />
  );

  const EmptyState = () => (
    <View style={E.emptyWrap}>
      <MaterialCommunityIcons
        name="hanger"
        size={72}
        color={isDarkMode ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.12)'}
      />
      <Text style={[E.emptyTitle, { marginTop: 20 }]}>
        {(hasActiveFilters ? t('wardrobe.noFilterResults') : t('wardrobe.empty')).toUpperCase()}
      </Text>
      <Text style={E.emptySub}>
        {hasActiveFilters ? t('wardrobe.clearFilters') : t('wardrobe.addItems')}
      </Text>
      {hasActiveFilters && (
        <TouchableOpacity style={[E.btnOutline, { marginTop: 20, paddingHorizontal: 28 }]} onPress={clearFilters}>
          <Text style={E.btnTextDark}>{t('wardrobe.clearFilters').toUpperCase()}</Text>
        </TouchableOpacity>
      )}
    </View>
  );

  const headerRight = (
    <View style={S.headerActions}>
      <TouchableOpacity
        style={[S.headerBtn, showFilters && S.headerBtnActive, { borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', borderRadius: 8 }]}
        onPress={() => setShowFilters(!showFilters)}
      >
        <FilterIcon size={20} color={theme.primary} />
        {activeFilterCount > 0 && (
          <View style={S.filterBadge}>
            <Text style={[E.label, { color: theme.primary, letterSpacing: 0 }]}>{activeFilterCount}</Text>
          </View>
        )}
      </TouchableOpacity>
      <TouchableOpacity
        style={[S.headerBtn, { borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', borderRadius: 8 }]}
        onPress={() => setGridView(!gridView)}
      >
        {gridView
          ? <ListIcon size={20} color={theme.primary} />
          : <GridIcon size={20} color={theme.primary} />
        }
      </TouchableOpacity>
    </View>
  );

  if (loading) {
    return (
      <View style={[E.container, { backgroundColor: theme.background }]}>
        <AppHeader title={t('wardrobe.title')} showBackButton={true}
        onBackPress={() => navigation.goBack()} />
        <View style={E.center}>
          <ActivityIndicator size="large" color={theme.primary} />
        </View>
      </View>
    );
  }

  return (
    <View style={[E.container, { backgroundColor: theme.background }]}>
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
        <View style={[S.errorBanner, { borderWidth: 1, borderColor: '#FF3B30', backgroundColor: isDarkMode ? 'rgba(255,59,48,0.08)' : 'rgba(255,59,48,0.06)' }]}>
          <Text style={[E.bodySmall, { color: '#FF3B30', flex: 1 }]}>{error}</Text>
          <TouchableOpacity onPress={() => loadWardrobe(filters)}>
            <Text style={[E.label, { color: theme.primary, letterSpacing: 1.5, marginLeft: 12 }]}>{t('common.retry').toUpperCase()}</Text>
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
        ListHeaderComponentStyle={S.statsWrapper}
        contentContainerStyle={[
          gridView ? S.gridContainer : S.listContainer,
          wardrobeItems.length === 0 && S.emptyContainer,
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[theme.primary]}
            tintColor={theme.primary}
          />
        }
        ListEmptyComponent={EmptyState}
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
};

const S = StyleSheet.create({
  // Header action buttons (right side of AppHeader)
  headerActions: {
    flexDirection: 'row',
    gap: 8,
  },
  headerBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  headerBtnActive: {
    backgroundColor: 'rgba(255,255,255,0.15)',
  },
  filterBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    width: 14,
    height: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FF3B30',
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

  // Error
  errorBanner: {
    marginHorizontal: 16,
    marginTop: 8,
    padding: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
});

export default WardrobeScreen;
