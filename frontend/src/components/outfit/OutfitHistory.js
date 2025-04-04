// src/components/outfit/OutfitHistory.js
import React, { useState, useEffect } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  FlatList, 
  TouchableOpacity,
  ActivityIndicator
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { colors } from '../../constants/colors';
import { typography } from '../../constants/typography';
import OutfitCard from './OutfitCard';
import { useOutfits } from '../../hooks/useOutfits';

const OutfitHistory = ({ limit, showTitle = true, showViewAll = true }) => {
  const navigation = useNavigation();
  const { outfits, loading, error, fetchOutfits } = useOutfits();
  const [displayedOutfits, setDisplayedOutfits] = useState([]);
  
  useEffect(() => {
    fetchOutfits();
  }, [fetchOutfits]);
  
  useEffect(() => {
    if (outfits) {
      if (limit && limit > 0) {
        setDisplayedOutfits(outfits.slice(0, limit));
      } else {
        setDisplayedOutfits(outfits);
      }
    }
  }, [outfits, limit]);
  
  const handleOutfitPress = (outfit) => {
    navigation.navigate('InsightDetails', { outfitId: outfit.id });
  };
  
  const handleViewAllPress = () => {
    navigation.navigate('Insights');
  };
  
  if (loading && !displayedOutfits.length) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>Loading your outfits...</Text>
      </View>
    );
  }
  
  if (error && !displayedOutfits.length) {
    return (
      <View style={styles.errorContainer}>
        <Ionicons name="alert-circle-outline" size={36} color={colors.error} />
        <Text style={styles.errorText}>
          {error.message || 'Failed to load outfits'}
        </Text>
        <TouchableOpacity style={styles.retryButton} onPress={fetchOutfits}>
          <Text style={styles.retryText}>Try Again</Text>
        </TouchableOpacity>
      </View>
    );
  }
  
  if (!displayedOutfits.length) {
    return (
      <View style={styles.emptyContainer}>
        <Ionicons name="shirt-outline" size={50} color={colors.primary} />
        <Text style={styles.emptyTitle}>No Outfits Yet</Text>
        <Text style={styles.emptyText}>
          Take a photo of your outfit to get personalized fashion insights
        </Text>
        <TouchableOpacity 
          style={styles.captureButton}
          onPress={() => navigation.navigate('Camera')}
        >
          <Text style={styles.captureButtonText}>Capture Outfit</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {showTitle && (
        <View style={styles.header}>
          <Text style={styles.title}>Your Outfit History</Text>
          
          {showViewAll && displayedOutfits.length > 0 && outfits.length > limit && (
            <TouchableOpacity onPress={handleViewAllPress}>
              <Text style={styles.viewAllText}>View All</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
      
      <FlatList
        data={displayedOutfits}
        keyExtractor={(item) => item.id.toString()}
        renderItem={({ item }) => (
          <OutfitCard 
            outfit={item} 
            onPress={handleOutfitPress}
          />
        )}
        horizontal={limit !== undefined}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={
          limit !== undefined 
            ? styles.horizontalListContent 
            : styles.verticalListContent
        }
        ItemSeparatorComponent={() => (
          <View style={limit !== undefined ? styles.horizontalSeparator : styles.verticalSeparator} />
        )}
      />
      
      {loading && displayedOutfits.length > 0 && (
        <View style={styles.loadingMoreContainer}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={styles.loadingMoreText}>Loading more...</Text>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    paddingHorizontal: 16,
  },
  title: {
    ...typography.h2,
    color: colors.text,
  },
  viewAllText: {
    ...typography.body,
    color: colors.primary,
    fontWeight: '600',
  },
  horizontalListContent: {
    paddingLeft: 16,
    paddingRight: 6, // Accounting for the card's margin
    paddingVertical: 8,
  },
  verticalListContent: {
    padding: 16,
  },
  horizontalSeparator: {
    width: 16, // Space between cards
  },
  verticalSeparator: {
    height: 24, // Space between cards
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  loadingText: {
    ...typography.body,
    color: colors.text,
    marginTop: 16,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  errorText: {
    ...typography.body,
    color: colors.text,
    textAlign: 'center',
    marginTop: 16,
    marginBottom: 24,
  },
  retryButton: {
    paddingHorizontal: 24,
    paddingVertical: 10,
    backgroundColor: colors.primary,
    borderRadius: 8,
  },
  retryText: {
    ...typography.body,
    color: colors.white,
    fontWeight: '600',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  emptyTitle: {
    ...typography.h2,
    color: colors.text,
    marginTop: 16,
    marginBottom: 8,
  },
  emptyText: {
    ...typography.body,
    color: colors.lightText,
    textAlign: 'center',
    marginBottom: 24,
  },
  captureButton: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    backgroundColor: colors.primary,
    borderRadius: 8,
  },
  captureButtonText: {
    ...typography.body,
    color: colors.white,
    fontWeight: '600',
  },
  loadingMoreContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 16,
  },
  loadingMoreText: {
    ...typography.caption,
    color: colors.lightText,
    marginLeft: 8,
  },
});

export default OutfitHistory;