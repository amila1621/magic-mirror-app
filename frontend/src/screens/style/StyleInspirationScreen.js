import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  Image,
  Linking,
  ActivityIndicator,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { fetchStyleInspiration } from '../../services/unsplashService';
import { useAuthStore } from '../../store/zustand';
import { AppHeader } from '../../components/common';
import { useTheme } from '../../utils/ThemeContext';
import { makeEditorialStyles } from '../../design-system/editorial';

const LOCALE_QUERY_MODIFIERS = {
  zh: 'Chinese',
  ja: 'Japanese',
  ko: 'Korean',
  fr: 'French',
  es: 'Latin',
  fi: 'Scandinavian',
  si: null,
  en: null,
};

const StyleInspirationScreen = ({ route, navigation }) => {
  const { t, i18n } = useTranslation();
  const { theme, isDarkMode } = useTheme();
  const E = makeEditorialStyles(theme, isDarkMode);

  const { styleId, styleTitle, unsplashLink, isLocaleStyle } = route.params || {};
  const [loading, setLoading] = useState(true);
  const [styleImages, setStyleImages] = useState([]);
  const { user } = useAuthStore();

  useEffect(() => {
    console.log('StyleInspiration - Component mounted with styleTitle:', styleTitle);
    loadStyleImages();
  }, [styleTitle]);

  const loadStyleImages = async () => {
    try {
      setLoading(true);
      console.log('StyleInspiration - Loading images for style:', styleTitle);

      const gender = user?.gender || '';
      let genderQuery = '';
      if (gender === 'male') {
        genderQuery = 'men';
      } else if (gender === 'female') {
        genderQuery = 'women';
      }

      const localeModifier = (!isLocaleStyle && LOCALE_QUERY_MODIFIERS[i18n.language]) || null;

      let queryString = '';
      if (genderQuery && styleTitle) {
        queryString = localeModifier
          ? `${genderQuery} ${localeModifier} ${styleTitle} fashion`
          : `${genderQuery} ${styleTitle} fashion`;
      } else if (genderQuery) {
        queryString = localeModifier
          ? `${genderQuery} ${localeModifier} fashion style`
          : `${genderQuery} fashion style`;
      } else if (styleTitle) {
        queryString = localeModifier
          ? `${localeModifier} ${styleTitle} fashion style`
          : `${styleTitle} fashion style`;
      } else {
        queryString = localeModifier ? `${localeModifier} fashion style` : 'fashion style';
      }

      console.log('StyleInspiration - Using query:', queryString);

      const response = await fetchStyleInspiration({
        query: queryString,
        page: 1,
        perPage: 12,
      });

      console.log('StyleInspiration - API response:', JSON.stringify(response).substring(0, 200) + '...');
      console.log('StyleInspiration - Results count:', response.results ? response.results.length : 0);

      if (!response.results || response.results.length === 0) {
        console.warn('StyleInspiration - No results received from API');
        setStyleImages([]);
      } else {
        const processedImages = response.results.map(item => ({
          id: item.id,
          image: { uri: item.urls.regular },
          user: item.user.name,
          unsplashLink: item.links.html,
        }));
        console.log('StyleInspiration - Processed images:', processedImages.length);
        setStyleImages(processedImages);
      }
    } catch (error) {
      console.error('Error loading style images:', error);
      setStyleImages([]);
    } finally {
      setLoading(false);
    }
  };

  const handleImagePress = (link) => {
    Linking.openURL(link);
  };

  const hairlineBorderColor = isDarkMode ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)';

  const renderImageItem = ({ item }) => (
    <TouchableOpacity
      style={styles.imageCard}
      onPress={() => handleImagePress(item.unsplashLink)}
      activeOpacity={0.9}
    >
      <Image source={item.image} style={styles.styleImage} resizeMode="cover" />
      <View style={styles.imageOverlay}>
        <Text style={[E.caption, { color: 'rgba(255,255,255,0.90)' }]}>
          {'Photo by '.toUpperCase() + item.user}
        </Text>
      </View>
    </TouchableOpacity>
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <AppHeader
        title={styleTitle || t('home.styleInspiration')}
        onBackPress={() => navigation.goBack()}
        backgroundColor={theme.background}
        titleColor={theme.text.primary}
        backButtonColor={theme.text.primary}
        safeAreaStyle={{ backgroundColor: theme.background }}
      />

      {loading ? (
        <View style={E.center}>
          <ActivityIndicator size="large" color={theme.primary} />
          <Text style={[E.caption, { marginTop: 16 }]}>{t('common.loading').toUpperCase()}</Text>
        </View>
      ) : (
        <FlatList
          data={styleImages}
          keyExtractor={(item) => item.id}
          renderItem={renderImageItem}
          numColumns={2}
          contentContainerStyle={styles.imageGrid}
          ListEmptyComponent={
            <View style={E.emptyWrap}>
              <Text style={E.emptyTitle}>{t('search.noResults').toUpperCase()}</Text>
            </View>
          }
        />
      )}

      <View style={[styles.attributionFooter, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: hairlineBorderColor }]}>
        <Text style={E.caption}>{'Images provided by Unsplash'.toUpperCase()}</Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  imageGrid: {
    padding: 4,
  },
  imageCard: {
    flex: 1,
    height: 200,
    margin: 4,
    overflow: 'hidden',
    position: 'relative',
  },
  styleImage: {
    width: '100%',
    height: '100%',
  },
  imageOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(0,0,0,0.4)',
    padding: 8,
  },
  attributionFooter: {
    padding: 16,
    alignItems: 'center',
  },
});

export default StyleInspirationScreen;
