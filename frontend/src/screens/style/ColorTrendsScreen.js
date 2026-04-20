import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  Linking
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { COLORS } from '../../constants/colors';
import { fetchFashionCollection } from '../../services/unsplashService';

// Extract dominant colors from images
const extractColorName = (dominantColor) => {
  const colorMap = {
    '#FF7F50': 'Coral',
    '#98FB98': 'Mint',
    '#CCCCFF': 'Periwinkle',
    '#C54B8C': 'Mulberry',
    '#008080': 'Deep Teal',
    '#FF6B6B': 'Coral Red',
    '#4ECDC4': 'Turquoise',
    '#FFE66D': 'Sunny Yellow',
    '#FF85A2': 'Rose Pink',
    '#6B5B95': 'Majestic Purple',
    '#88B04B': 'Fresh Green',
    '#F7CAC9': 'Blush Pink',
    '#92A8D1': 'Serenity Blue',
    '#955251': 'Burgundy',
    '#B565A7': 'Orchid',
    '#009B77': 'Emerald',
    '#DD4124': 'Ruby Red',
    '#D65076': 'Magenta',
    '#45B8AC': 'Seafoam',
    '#EFC050': 'Golden',
    '#5B5EA6': 'Royal Blue',
    '#9B2335': 'Wine',
    '#DFCFBE': 'Champagne',
    '#55B4B0': 'Aqua',
    '#E15D44': 'Terracotta',
    '#C3447A': 'Fuchsia',
    '#98DDCA': 'Sea Green',
    '#D4A574': 'Camel',
    '#2B2D42': 'Navy',
    '#F8B195': 'Peach'
  };
  
  if (!dominantColor) return 'Unknown';
  
  // Normalize the color (remove # if present)
  const normalizedColor = dominantColor.replace('#', '').toUpperCase();
  
  // Find closest match
  for (const [hex, name] of Object.entries(colorMap)) {
    const cleanHex = hex.replace('#', '');
    if (cleanHex === normalizedColor) {
      return name;
    }
  }
  
  // Return hex if no name match
  return dominantColor;
};

const ColorTrendsScreen = ({ route, navigation }) => {
  const { t } = useTranslation();
  const { colorId } = route.params || {};
  const [loading, setLoading] = useState(true);
  const [colorTrends, setColorTrends] = useState([]);
  const [error, setError] = useState(null);

  useEffect(() => {
    loadColorTrends();
  }, []);

  const loadColorTrends = async () => {
    try {
      setLoading(true);
      setError(null);

      // Fetch fashion images from Unsplash
      const response = await fetchFashionCollection(15);
      
      // Extract unique dominant colors from the images
      const colorMap = new Map();
      
      response.forEach(photo => {
        if (photo.color && !colorMap.has(photo.color)) {
          colorMap.set(photo.color, {
            id: photo.id,
            name: extractColorName(photo.color),
            color: photo.color.startsWith('#') ? photo.color : `#${photo.color}`,
            image: photo.urls.regular,
            unsplashLink: photo.links.html,
            photographer: photo.user.name
          });
        }
      });

      // Convert to array and limit to 12 colors
      const uniqueColors = Array.from(colorMap.values()).slice(0, 12);
      
      if (uniqueColors.length === 0) {
        setError('No color trends available at the moment');
      }
      
      setColorTrends(uniqueColors);
    } catch (err) {
      console.error('Error loading color trends:', err);
      setError('Failed to load color trends. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleColorPress = (item) => {
    // Open the Unsplash link to show the image with this color
    if (item.unsplashLink) {
      Linking.openURL(item.unsplashLink);
    }
  };

  const renderColorItem = ({ item }) => (
    <TouchableOpacity
      style={[styles.colorItem, { backgroundColor: item.color }]}
      onPress={() => handleColorPress(item)}
    >
      <Text style={styles.colorName}>{item.name}</Text>
      <Text style={styles.photographerCredit}>Photo by {item.photographer}</Text>
    </TouchableOpacity>
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => navigation.goBack()}
          >
            <Text style={styles.backButtonText}>{t('common.back')}</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t('home.colorTrends')}</Text>
          <View style={styles.placeholderRight} />
        </View>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.loadingText}>{t('common.loading')}</Text>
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
          <Text style={styles.backButtonText}>{t('common.back')}</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('home.colorTrends')}</Text>
        <View style={styles.placeholderRight} />
      </View>

      <View style={styles.content}>
        {error ? (
          <View style={styles.errorContainer}>
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity onPress={loadColorTrends} style={styles.retryButton}>
              <Text style={styles.retryText}>{t('common.retry')}</Text>
            </TouchableOpacity>
          </View>
        ) : colorTrends.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyText}>{t('search.noResults')}</Text>
          </View>
        ) : (
          <>
            <Text style={styles.title}>{t('home.colorTrends')}</Text>
            <Text style={styles.subtitle}>{/* TODO: add translation key for color trends subtitle */}Tap a color to view inspiration photos</Text>
            <FlatList
              data={colorTrends}
              renderItem={renderColorItem}
              keyExtractor={item => item.id}
              contentContainerStyle={styles.colorList}
            />
          </>
        )}
      </View>

      <View style={styles.attributionFooter}>
        <Text style={styles.attributionText}>Colors extracted from Unsplash photos</Text>
      </View>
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
  },
  backButton: {
    padding: 8,
  },
  backButtonText: {
    fontSize: 16,
    color: COLORS.primary,
    fontWeight: '600',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.text.primary,
  },
  placeholderRight: {
    width: 40,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: COLORS.text.secondary,
  },
  content: {
    flex: 1,
    padding: 20,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    color: COLORS.text.secondary,
    marginBottom: 20,
  },
  colorList: {
    paddingBottom: 20,
  },
  colorItem: {
    height: 100,
    borderRadius: 12,
    marginBottom: 16,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  colorName: {
    fontSize: 20,
    fontWeight: 'bold',
    color: COLORS.white,
    textShadowColor: 'rgba(0, 0, 0, 0.3)',
    textShadowOffset: { width: 1, height: 1 },
    textShadowRadius: 2,
  },
  photographerCredit: {
    fontSize: 11,
    color: COLORS.white,
    opacity: 0.9,
    marginTop: 4,
    textShadowColor: 'rgba(0, 0, 0, 0.3)',
    textShadowOffset: { width: 1, height: 1 },
    textShadowRadius: 2,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  errorText: {
    fontSize: 16,
    color: COLORS.text.secondary,
    textAlign: 'center',
    marginBottom: 20,
  },
  retryButton: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    backgroundColor: COLORS.primary,
    borderRadius: 8,
  },
  retryText: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.white,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 16,
    color: COLORS.text.secondary,
    textAlign: 'center',
  },
  attributionFooter: {
    padding: 16,
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: COLORS.lightGray,
  },
  attributionText: {
    fontSize: 12,
    color: COLORS.text.secondary,
  },
});

export default ColorTrendsScreen;