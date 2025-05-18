import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  Image,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { COLORS } from '../../constants/colors';
import { BackIcon, HeartIcon, ShareIcon } from '../../utils/MaterialIcons';
import outfitApi from '../../api/outfitApi';

const OutfitDetailsScreen = ({ route, navigation }) => {
  // Extract the outfitId from navigation params - support both 'id' and 'outfitId' for compatibility
  const { outfitId, id } = route.params || {};
  const outfitIdentifier = outfitId || id;
  
  const [outfit, setOutfit] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isFavorite, setIsFavorite] = useState(false);

  useEffect(() => {
    fetchOutfitDetails();
  }, [outfitIdentifier]);

  const fetchOutfitDetails = async () => {
    if (!outfitIdentifier) {
      setError('No outfit ID provided');
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError(null);
      
      const response = await outfitApi.getOutfit(outfitIdentifier);
      
      if (response && response.data) {
        // Handle different API response formats
        const outfitData = response.data.data || response.data;
        setOutfit(outfitData);
        setIsFavorite(outfitData.is_favorite);
      } else {
        setError('Failed to load outfit details');
      }
    } catch (err) {
      console.error('Error fetching outfit details:', err);
      setError('Failed to load outfit details. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const toggleFavorite = async () => {
    try {
      const updatedValue = !isFavorite;
      setIsFavorite(updatedValue); // Optimistic update

      await outfitApi.updateOutfit(outfitIdentifier, {
        is_favorite: updatedValue
      });
    } catch (err) {
      console.error('Error updating favorite status:', err);
      setIsFavorite(isFavorite); // Revert on failure
      // Could show an error toast here
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity 
            style={styles.backButton}
            onPress={() => navigation.goBack()}
          >
            <BackIcon size={24} color={COLORS.primary} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Outfit Details</Text>
          <View style={styles.placeholderRight} />
        </View>
        
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.loadingText}>Loading outfit details...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error || !outfit) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity 
            style={styles.backButton}
            onPress={() => navigation.goBack()}
          >
            <BackIcon size={24} color={COLORS.primary} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Outfit Details</Text>
          <View style={styles.placeholderRight} />
        </View>
        
        <View style={styles.errorContainer}>
          <Text style={styles.errorTitle}>Oops!</Text>
          <Text style={styles.errorMessage}>{error || 'Could not load outfit details'}</Text>
          <TouchableOpacity
            style={styles.retryButton}
            onPress={fetchOutfitDetails}
          >
            <Text style={styles.retryButtonText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity 
          style={styles.backButton}
          onPress={() => navigation.goBack()}
        >
          <BackIcon size={24} color={COLORS.primary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Outfit Details</Text>
        <View style={styles.placeholderRight} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Outfit Image */}
        <View style={styles.imageContainer}>
          <Image 
            source={{ uri: outfit.image_url }} 
            style={styles.outfitImage}
            defaultSource={require('../../../assets/images/placeholder-outfit.png')}
          />
          
          {/* Action buttons overlay */}
          <View style={styles.actionButtons}>
            <TouchableOpacity 
              style={styles.actionButton}
              onPress={toggleFavorite}
            >
              <HeartIcon 
                size={24} 
                color={isFavorite ? '#FF3B30' : COLORS.white} 
              />
            </TouchableOpacity>
            
            <TouchableOpacity style={styles.actionButton}>
              <ShareIcon size={24} color={COLORS.white} />
            </TouchableOpacity>
          </View>
        </View>
        
        {/* Analysis Info */}
        <View style={styles.analysisContainer}>
          <Text style={styles.analysisTitle}>
            {outfit.title || 'Outfit Analysis'}
          </Text>
          
          <View style={styles.analysisDate}>
            <Text style={styles.dateLabel}>
              Analyzed on {new Date(outfit.created_at).toLocaleDateString()}
            </Text>
          </View>
          
          {/* Summary */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Summary</Text>
            <Text style={styles.summaryText}>
              {outfit.analysis_summary || 'No summary available for this outfit.'}
            </Text>
          </View>
          
          {/* Style Analysis */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Style Analysis</Text>
            <Text style={styles.analysisText}>
              {outfit.style_analysis || 'No style analysis available.'}
            </Text>
          </View>
          
          {/* Color Palette */}
          {outfit.colors && outfit.colors.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Color Palette</Text>
              <View style={styles.colorPalette}>
                {outfit.colors.map((color, index) => (
                  <View 
                    key={index} 
                    style={[styles.colorSwatch, { backgroundColor: color }]}
                  />
                ))}
              </View>
            </View>
          )}
          
          {/* Tags */}
          {outfit.tags && outfit.tags.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Tags</Text>
              <View style={styles.tagsContainer}>
                {outfit.tags.map((tag, index) => (
                  <View key={index} style={styles.tag}>
                    <Text style={styles.tagText}>
                      {typeof tag === 'string' ? tag : tag.name || `Tag ${index + 1}`}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          )}
          
          {/* Recommendations */}
          {outfit.recommendations && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Recommendations</Text>
              <Text style={styles.recommendationsText}>
                {outfit.recommendations}
              </Text>
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.lightGray,
    backgroundColor: COLORS.white,
  },
  backButton: {
    padding: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.text.primary,
  },
  placeholderRight: {
    width: 40,
  },
  scrollContent: {
    paddingBottom: 24,
  },
  imageContainer: {
    position: 'relative',
    width: '100%',
    height: 450,
  },
  outfitImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  actionButtons: {
    position: 'absolute',
    bottom: 16,
    right: 16,
    flexDirection: 'row',
  },
  actionButton: {
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  analysisContainer: {
    padding: 16,
  },
  analysisTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 8,
  },
  analysisDate: {
    marginBottom: 16,
  },
  dateLabel: {
    fontSize: 14,
    color: COLORS.text.secondary,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: 8,
  },
  summaryText: {
    fontSize: 16,
    lineHeight: 24,
    color: COLORS.text.primary,
  },
  analysisText: {
    fontSize: 15,
    lineHeight: 22,
    color: COLORS.text.primary,
  },
  colorPalette: {
    flexDirection: 'row',
    marginTop: 8,
  },
  colorSwatch: {
    width: 40,
    height: 40,
    borderRadius: 20,
    marginRight: 12,
    borderWidth: 1,
    borderColor: COLORS.lightGray,
  },
  tagsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 8,
  },
  tag: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: COLORS.lightGray,
    borderRadius: 16,
    marginRight: 8,
    marginBottom: 8,
  },
  tagText: {
    fontSize: 14,
    color: COLORS.text.primary,
  },
  recommendationsText: {
    fontSize: 15,
    lineHeight: 22,
    color: COLORS.text.primary,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  loadingText: {
    fontSize: 16,
    color: COLORS.text.secondary,
    marginTop: 12,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  errorTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 8,
  },
  errorMessage: {
    fontSize: 16,
    color: COLORS.text.secondary,
    textAlign: 'center',
    marginBottom: 24,
  },
  retryButton: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: COLORS.primary,
    borderRadius: 8,
  },
  retryButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.white,
  },
});

export default OutfitDetailsScreen;