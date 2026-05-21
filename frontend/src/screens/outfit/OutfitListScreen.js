import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useTranslation } from 'react-i18next';
import ApiService from '../services/apiService';
import { AppHeader } from '../../components';
import OptimizedFlatList from '../../components/OptimizedFlatList';
import OptimizedImage from '../../components/OptimizedImage';
import { useMemoizedCallback } from '../../utils/memoization';
import { useTheme } from '../../utils/ThemeContext';
import { makeEditorialStyles } from '../../design-system/editorial';

const OutfitListScreen = () => {
  const { t } = useTranslation();
  const { theme, isDarkMode } = useTheme();
  const E = makeEditorialStyles(theme, isDarkMode);

  const [outfits, setOutfits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    // Fetch outfits when component mounts
    fetchOutfits();
  }, []);

  const fetchOutfits = async () => {
    setLoading(true);
    setError(null);

    try {
      // Use the API service to fetch outfits from the backend
      const response = await ApiService.outfits.getAll();

      if (response.success) {
        setOutfits(response.data || []);
      } else {
        setError(response.message || 'Failed to fetch outfits');
      }
    } catch (err) {
      setError(err.message || 'An error occurred while fetching outfits');
      console.error('Error fetching outfits:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleRefresh = () => {
    fetchOutfits();
  };

  // Render an outfit item with memoization
  const renderOutfitItem = useMemoizedCallback(({ item }) => (
    <TouchableOpacity
      style={[S.outfitItem, { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: isDarkMode ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)' }]}
      onPress={() => navigateToOutfitDetail(item._id)}
    >
      {item.image_url && (
        <OptimizedImage
          source={{ uri: item.image_url }}
          style={S.outfitImage}
          resizeMode="cover"
        />
      )}
      <View style={S.outfitContent}>
        <Text style={[E.subheading, { fontSize: 15, letterSpacing: 1, marginBottom: 6 }]}>{item.title}</Text>
        <Text style={[E.bodySmall, { marginBottom: 8 }]}>{item.description}</Text>
        {item.tags && item.tags.length > 0 && (
          <View style={E.chipWrap}>
            {item.tags.map(tag => (
              <View key={tag} style={E.chip}>
                <Text style={E.chipTxt}>{tag.toUpperCase()}</Text>
              </View>
            ))}
          </View>
        )}
      </View>
    </TouchableOpacity>
  ), [navigateToOutfitDetail, isDarkMode, E]);

  // Navigate to outfit detail screen with memoization
  const navigateToOutfitDetail = useMemoizedCallback((outfitId) => {
    console.log(`Navigate to outfit detail for ID: ${outfitId}`);
    // In a real app, you would use navigation:
    // navigation.navigate('OutfitDetail', { outfitId });
  }, []);

  // Key extractor for FlatList performance
  const keyExtractor = useMemoizedCallback((item) => item._id, []);

  // Function to extract image URLs for prefetching
  const getPrefetchImageUrls = useMemoizedCallback((item) => {
    return item.image_url ? [item.image_url] : [];
  }, []);

  return (
    <View style={E.container}>
      <AppHeader title={t('outfit.title')} onBackPress={() => console.log('Back pressed')} />
      <Text style={[E.sectionTitle, { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 8 }]}>{t('outfit.title').toUpperCase()}</Text>

      {loading ? (
        <View style={E.center}>
          <ActivityIndicator size="large" color={theme.primary} />
        </View>
      ) : error ? (
        <View style={E.center}>
          <Text style={[E.emptyTitle, { color: '#FF3B30' }]}>{error.toUpperCase()}</Text>
          <TouchableOpacity style={[E.btnFilled, { marginTop: 16, paddingHorizontal: 28 }]} onPress={handleRefresh}>
            <Text style={E.btnText}>{t('common.retry').toUpperCase()}</Text>
          </TouchableOpacity>
        </View>
      ) : outfits.length === 0 ? (
        <View style={E.emptyWrap}>
          <Text style={E.emptyTitle}>{t('outfit.noOutfits').toUpperCase()}</Text>
          <TouchableOpacity style={[E.btnFilled, { marginTop: 16, paddingHorizontal: 28 }]} onPress={() => console.log('Add outfit')}>
            <Text style={E.btnText}>ADD YOUR FIRST OUTFIT</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <OptimizedFlatList
          data={outfits}
          renderItem={renderOutfitItem}
          keyExtractor={keyExtractor}
          itemHeight={160}
          contentContainerStyle={S.listContainer}
          onRefresh={handleRefresh}
          refreshing={loading}
          prefetchImageUrls={getPrefetchImageUrls}
        />
      )}
    </View>
  );
};

const S = StyleSheet.create({
  listContainer: {
    paddingBottom: 24,
  },
  outfitItem: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    paddingVertical: 16,
    height: 160,
  },
  outfitImage: {
    width: 100,
    height: 128,
    marginRight: 16,
  },
  outfitContent: {
    flex: 1,
    justifyContent: 'flex-start',
  },
});

export default OutfitListScreen;
