import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import ApiService from '../services/apiService';
import { AppHeader } from '../../components';
import OptimizedFlatList from '../../components/OptimizedFlatList';
import OptimizedImage from '../../components/OptimizedImage';
import { useMemoizedCallback } from '../../utils/memoization';
import { COLORS } from '../../constants/colors';

const OutfitListScreen = () => {
  const [outfits, setOutfits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  
  // Mock token for demo purposes - in a real app, this would come from authentication state
  // For example: const { token } = useAuth();
  const token = 'your-auth-token';

  useEffect(() => {
    // Fetch outfits when component mounts
    fetchOutfits();
  }, []);

  const fetchOutfits = async () => {
    setLoading(true);
    setError(null);
    
    try {
      // Use the API service to fetch outfits from the backend
      const response = await ApiService.outfits.getAll(token);
      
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
      style={styles.outfitItem}
      onPress={() => navigateToOutfitDetail(item._id)}
    >
      {item.image_url && (
        <OptimizedImage 
          source={{ uri: item.image_url }}
          style={styles.outfitImage}
          resizeMode="cover"
        />
      )}
      <View style={styles.outfitContent}>
        <Text style={styles.outfitTitle}>{item.title}</Text>
        <Text style={styles.outfitDescription}>{item.description}</Text>
        {item.tags && item.tags.length > 0 && (
          <View style={styles.tagsContainer}>
            {item.tags.map(tag => (
              <View key={tag} style={styles.tag}>
                <Text style={styles.tagText}>{tag}</Text>
              </View>
            ))}
          </View>
        )}
      </View>
    </TouchableOpacity>
  ), [navigateToOutfitDetail]);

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
    <View style={styles.container}>
      <AppHeader title="My Outfits" onBackPress={() => console.log('Back pressed')} />
      <Text style={styles.title}>My Outfits</Text>
      
      {loading ? (
        <ActivityIndicator size="large" color="#007AFF" />
      ) : error ? (
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={handleRefresh}>
            <Text style={styles.retryButtonText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : outfits.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyText}>No outfits found</Text>
          <TouchableOpacity style={styles.addButton} onPress={() => console.log('Add outfit')}>
            <Text style={styles.addButtonText}>Add Your First Outfit</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <OptimizedFlatList
          data={outfits}
          renderItem={renderOutfitItem}
          keyExtractor={keyExtractor}
          itemHeight={180}
          contentContainerStyle={styles.listContainer}
          onRefresh={handleRefresh}
          refreshing={loading}
          prefetchImageUrls={getPrefetchImageUrls}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F8F8',
    padding: 16,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 16,
    color: '#333',
  },
  listContainer: {
    paddingBottom: 16,
  },
  outfitItem: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
    flexDirection: 'row',
    height: 160,
  },
  outfitImage: {
    width: 100,
    height: 100,
    borderRadius: 8,
    marginRight: 12,
  },
  outfitContent: {
    flex: 1,
    justifyContent: 'space-between',
  },
  outfitTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
    marginBottom: 8,
  },
  outfitDescription: {
    fontSize: 14,
    color: '#666',
    marginBottom: 8,
  },
  tagsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  tag: {
    backgroundColor: '#E1F5FE',
    borderRadius: 16,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginRight: 8,
    marginTop: 4,
  },
  tagText: {
    color: '#0288D1',
    fontSize: 12,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  errorText: {
    color: '#D32F2F',
    fontSize: 16,
    marginBottom: 16,
    textAlign: 'center',
  },
  retryButton: {
    backgroundColor: '#007AFF',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 16,
    color: '#666',
    marginBottom: 16,
  },
  addButton: {
    backgroundColor: '#007AFF',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  addButtonText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
});

export default OutfitListScreen;