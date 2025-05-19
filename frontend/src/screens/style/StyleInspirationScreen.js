import React, { useEffect, useState } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  SafeAreaView, 
  TouchableOpacity, 
  FlatList, 
  Image, 
  Linking, 
  ActivityIndicator 
} from 'react-native';
import { COLORS } from '../../constants/colors';
import { BackIcon } from '../../utils/Icons';
import { fetchStyleInspiration } from '../../services/unsplashService';
import { useAuthStore } from '../../store/zustand';

const StyleInspirationScreen = ({ route, navigation }) => {
  // Extract the styleId and styleTitle from navigation params
  const { styleId, styleTitle, unsplashLink } = route.params || {};
  const [loading, setLoading] = useState(true);
  const [styleImages, setStyleImages] = useState([]);
  // Get user gender from auth store
  const { user } = useAuthStore();

  useEffect(() => {
    console.log("StyleInspiration - Component mounted with styleTitle:", styleTitle);
    loadStyleImages();
  }, [styleTitle]);

  const loadStyleImages = async () => {
    try {
      setLoading(true);
      console.log("StyleInspiration - Loading images for style:", styleTitle);
      
      // Get user gender to personalize results
      const gender = user?.gender || '';
      // Build a gender-specific query if user has specified gender
      let genderQuery = '';
      if (gender === 'male') {
        genderQuery = 'men';
      } else if (gender === 'female') {
        genderQuery = 'women';
      }
      
      // Combine style with gender for the query - using specific query construction to ensure 
      // gender filtering works properly
      let queryString = '';
      if (genderQuery && styleTitle) {
        // Format that ensures both gender and style are required in results
        queryString = `${genderQuery} ${styleTitle} fashion`;
      } else if (genderQuery) {
        queryString = `${genderQuery} fashion style`;
      } else if (styleTitle) {
        queryString = `${styleTitle} fashion style`;
      } else {
        queryString = 'fashion style';
      }
      
      console.log("StyleInspiration - Using query:", queryString);
      
      const response = await fetchStyleInspiration({
        query: queryString,
        page: 1,
        perPage: 12
      });
      
      console.log("StyleInspiration - API response:", JSON.stringify(response).substring(0, 200) + "...");
      console.log("StyleInspiration - Results count:", response.results ? response.results.length : 0);
      
      if (!response.results || response.results.length === 0) {
        console.warn("StyleInspiration - No results received from API");
        setStyleImages([]);
      } else {
        const processedImages = response.results.map(item => ({
          id: item.id,
          image: { uri: item.urls.regular },
          user: item.user.name,
          unsplashLink: item.links.html
        }));
        console.log("StyleInspiration - Processed images:", processedImages.length);
        setStyleImages(processedImages);
      }
    } catch (error) {
      console.error('Error loading style images:', error);
      // Set some placeholder data or error state
      setStyleImages([]);
    } finally {
      setLoading(false);
    }
  };

  const handleImagePress = (unsplashLink) => {
    // Open the Unsplash link in the browser to comply with API attribution requirements
    Linking.openURL(unsplashLink);
  };

  const renderImageItem = ({ item }) => (
    <TouchableOpacity 
      style={styles.imageCard} 
      onPress={() => handleImagePress(item.unsplashLink)}
    >
      <Image source={item.image} style={styles.styleImage} resizeMode="cover" />
      <View style={styles.imageOverlay}>
        <Text style={styles.photoCredit}>Photo by {item.user}</Text>
      </View>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={[styles.header, { marginTop: 40 }]}>
        <TouchableOpacity 
          style={styles.backButton}
          onPress={() => navigation.goBack()}
        >
          <BackIcon size={24} color={COLORS.text.primary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{styleTitle || 'Style Inspiration'}</Text>
        <View style={styles.placeholderRight} />
      </View>

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.loadingText}>Loading inspiration...</Text>
        </View>
      ) : (
        <FlatList
          data={styleImages}
          keyExtractor={(item) => item.id}
          renderItem={renderImageItem}
          numColumns={2}
          contentContainerStyle={styles.imageGrid}
          ListEmptyComponent={
            <Text style={styles.emptyText}>No inspiration found for this style.</Text>
          }
        />
      )}
      
      <View style={styles.attributionFooter}>
        <Text style={styles.attributionText}>Images provided by Unsplash</Text>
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
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#EFEFEF',
  },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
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
  imageGrid: {
    padding: 8,
  },
  imageCard: {
    flex: 1,
    height: 200,
    margin: 8,
    borderRadius: 12,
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
  photoCredit: {
    color: COLORS.white,
    fontSize: 12,
  },
  emptyText: {
    textAlign: 'center',
    marginTop: 40,
    fontSize: 16,
    color: COLORS.text.secondary,
  },
  attributionFooter: {
    padding: 16,
    alignItems: 'center',
  },
  attributionText: {
    fontSize: 12,
    color: COLORS.text.secondary,
  }
});

export default StyleInspirationScreen;