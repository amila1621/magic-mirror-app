// OutfitHistory component for Fashion Insight App
import React, { useEffect } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  FlatList,
  ActivityIndicator,
  RefreshControl,
  TouchableOpacity
} from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { NEUTRAL, PRIMARY } from '../../constants/colors';
import { TEXT_STYLE } from '../../constants/typography';
import { fetchOutfitHistory, resetPagination } from '../../store/slices/outfitSlice';
import OutfitCard from './OutfitCard';
import Button from '../common/Button';
import Loading from '../common/Loading';

/**
 * Component for displaying the history of outfit analyses
 * 
 * @param {object} props - Component props
 * @param {function} props.onOutfitPress - Function called when an outfit is pressed
 * @param {function} props.onDeleteOutfit - Function to delete an outfit
 * @param {function} props.onNewAnalysis - Function to start a new analysis
 * @param {object} props.style - Additional styles
 */
const OutfitHistory = ({
  onOutfitPress,
  onDeleteOutfit,
  onNewAnalysis,
  style
}) => {
  const dispatch = useDispatch();
  
  // Get outfits data from Redux store
  const { 
    analysisList: outfits, 
    isLoading, 
    pagination,
    error
  } = useSelector(state => state.outfit);
  
  // Get user data for premium status
  const { user } = useSelector(state => state.auth);
  const isPremium = user?.subscription?.tier === 'PREMIUM';
  
  // Load outfit history on mount
  useEffect(() => {
    loadOutfits(1);
  }, []);
  
  // Load outfits with pagination
  const loadOutfits = (page = 1) => {
    dispatch(fetchOutfitHistory({ page, limit: 10 }));
  };
  
  // Refresh outfits
  const handleRefresh = () => {
    dispatch(resetPagination());
    loadOutfits(1);
  };
  
  // Load more outfits when reaching the end of the list
  const handleLoadMore = () => {
    if (!isLoading && pagination.hasMore) {
      loadOutfits(pagination.page + 1);
    }
  };
  
  // Render an outfit card
  const renderOutfitItem = ({ item }) => {
    return (
      <OutfitCard
        outfit={item}
        onPress={onOutfitPress}
        onDelete={onDeleteOutfit}
        compact
      />
    );
  };
  
  // Render the empty state
  const renderEmptyState = () => {
    if (isLoading) {
      return (
        <View style={styles.emptyContainer}>
          <Loading size="large" />
        </View>
      );
    }
    
    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.emptyTitle}>No Outfit History</Text>
        <Text style={styles.emptyText}>
          Take a photo of your outfit to get AI-powered fashion insights
        </Text>
        
        <Button
          text="Analyze an Outfit"
          variant="primary"
          onPress={onNewAnalysis}
          style={styles.emptyButton}
        />
      </View>
    );
  };
  
  // Render a footer with loading indicator or load more button
  const renderFooter = () => {
    if (isLoading && pagination.page > 1) {
      return (
        <View style={styles.footerContainer}>
          <ActivityIndicator color={PRIMARY.MAIN} size="small" />
        </View>
      );
    }
    
    if (pagination.hasMore) {
      return (
        <View style={styles.footerContainer}>
          <Button
            text="Load More"
            variant="outline"
            onPress={handleLoadMore}
            style={styles.loadMoreButton}
          />
        </View>
      );
    }
    
    if (outfits.length > 0) {
      return (
        <View style={styles.footerContainer}>
          <Text style={styles.footerText}>
            {isPremium 
              ? 'You\'ve reached the end of your outfit history' 
              : 'Free users can view up to 10 past outfits'}
          </Text>
        </View>
      );
    }
    
    return null;
  };
  
  return (
    <View style={[styles.container, style]}>
      <FlatList
        data={outfits}
        renderItem={renderOutfitItem}
        keyExtractor={item => `outfit-${item.id}`}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={renderEmptyState}
        ListFooterComponent={renderFooter}
        refreshControl={
          <RefreshControl
            refreshing={isLoading && pagination.page === 1}
            onRefresh={handleRefresh}
            colors={[PRIMARY.MAIN]}
            tintColor={PRIMARY.MAIN}
          />
        }
        onEndReached={handleLoadMore}
        onEndReachedThreshold={0.2}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: NEUTRAL.LIGHTEST,
  },
  listContent: {
    padding: 16,
    minHeight: '100%',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 40,
    paddingHorizontal: 24,
  },
  emptyTitle: {
    ...TEXT_STYLE.TITLE,
    color: NEUTRAL.DARKER,
    marginBottom: 8,
  },
  emptyText: {
    ...TEXT_STYLE.BODY,
    color: NEUTRAL.DARK,
    textAlign: 'center',
    marginBottom: 24,
  },
  emptyButton: {
    width: 200,
    marginTop: 16,
  },
  footerContainer: {
    paddingVertical: 16,
    alignItems: 'center',
  },
  loadMoreButton: {
    width: 150,
  },
  footerText: {
    ...TEXT_STYLE.CAPTION,
    color: NEUTRAL.DARK,
    textAlign: 'center',
  },
});

export default OutfitHistory;