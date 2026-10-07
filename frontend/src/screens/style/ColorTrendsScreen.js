import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  Linking,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { fetchFashionCollection } from '../../services/unsplashService';
import { useTheme } from '../../utils/ThemeContext';
import { makeEditorialStyles } from '../../design-system/editorial';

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
    '#F8B195': 'Peach',
  };

  if (!dominantColor) return 'Unknown';

  const normalizedColor = dominantColor.replace('#', '').toUpperCase();

  for (const [hex, name] of Object.entries(colorMap)) {
    const cleanHex = hex.replace('#', '');
    if (cleanHex === normalizedColor) {
      return name;
    }
  }

  return dominantColor;
};

const ColorTrendsScreen = ({ route, navigation }) => {
  const { t } = useTranslation();
  const { theme, isDarkMode } = useTheme();
  const E = makeEditorialStyles(theme, isDarkMode);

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

      const response = await fetchFashionCollection(15);

      const colorMap = new Map();

      response.forEach(photo => {
        if (photo.color && !colorMap.has(photo.color)) {
          colorMap.set(photo.color, {
            id: photo.id,
            name: extractColorName(photo.color),
            color: photo.color.startsWith('#') ? photo.color : `#${photo.color}`,
            image: photo.urls.regular,
            unsplashLink: photo.links.html,
            photographer: photo.user.name,
          });
        }
      });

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
    if (item.unsplashLink) {
      Linking.openURL(item.unsplashLink);
    }
  };

  const hairlineBorderColor = isDarkMode ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)';

  const renderColorItem = ({ item }) => (
    <TouchableOpacity
      style={[styles.colorItem, { backgroundColor: item.color }]}
      onPress={() => handleColorPress(item)}
      activeOpacity={0.85}
    >
      <Text style={[E.sectionTitle, { color: theme.text.inverse }]}>{item.name.toUpperCase()}</Text>
      <Text style={[E.caption, { color: theme.text.secondary, marginTop: 4 }]}>
        Photo by {item.photographer}
      </Text>
    </TouchableOpacity>
  );

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
        <View style={[styles.header, { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: hairlineBorderColor, backgroundColor: theme.surface }]}>
          <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
            <Text style={[E.headerAction]}>{t('common.back').toUpperCase()}</Text>
          </TouchableOpacity>
          <Text style={E.headerTitle}>{t('home.colorTrends').toUpperCase()}</Text>
          <View style={styles.placeholderRight} />
        </View>
        <View style={E.center}>
          <ActivityIndicator size="large" color={theme.primary} />
          <Text style={[E.caption, { marginTop: 16 }]}>{t('common.loading').toUpperCase()}</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={[styles.header, { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: hairlineBorderColor, backgroundColor: theme.surface }]}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
          <Text style={E.headerAction}>{t('common.back').toUpperCase()}</Text>
        </TouchableOpacity>
        <Text style={E.headerTitle}>{t('home.colorTrends').toUpperCase()}</Text>
        <View style={styles.placeholderRight} />
      </View>

      <View style={styles.content}>
        {error ? (
          <View style={E.emptyWrap}>
            <Text style={E.emptySub}>{error}</Text>
            <TouchableOpacity
              onPress={loadColorTrends}
              style={[E.btnOutline, { marginTop: 20 }]}
            >
              <Text style={E.btnTextDark}>{t('common.retry').toUpperCase()}</Text>
            </TouchableOpacity>
          </View>
        ) : colorTrends.length === 0 ? (
          <View style={E.emptyWrap}>
            <Text style={E.emptyTitle}>{t('search.noResults').toUpperCase()}</Text>
          </View>
        ) : (
          <>
            <Text style={[E.heading, { marginBottom: 4 }]}>{t('home.colorTrends').toUpperCase()}</Text>
            <Text style={[E.bodySmall, { marginBottom: 20 }]}>{t('colorTrends.subtitle')}</Text>
            <FlatList
              data={colorTrends}
              renderItem={renderColorItem}
              keyExtractor={item => item.id}
              contentContainerStyle={styles.colorList}
            />
          </>
        )}
      </View>

      <View style={[styles.attributionFooter, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: hairlineBorderColor }]}>
        <Text style={E.caption}>{'Colors extracted from Unsplash photos'.toUpperCase()}</Text>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  backButton: {
    padding: 4,
  },
  placeholderRight: {
    width: 40,
  },
  content: {
    flex: 1,
    padding: 20,
  },
  colorList: {
    paddingBottom: 20,
  },
  colorItem: {
    height: 100,
    marginBottom: 2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  attributionFooter: {
    padding: 16,
    alignItems: 'center',
  },
});

export default ColorTrendsScreen;
