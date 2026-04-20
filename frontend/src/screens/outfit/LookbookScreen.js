import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Image,
  TouchableOpacity,
  SafeAreaView,
  ActivityIndicator,
  Alert
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import { COLORS } from '../../constants/colors';
import { SCREENS } from '../../constants/routes';
import outfitApi from '../../api/outfitApi';
import { getCurrentBaseUrl } from '../../api/apiClient';
import { useAuthStore } from '../../store/zustand';
import imageCacheService from '../../services/imageCacheService';

import { AddIcon, LookbookIcon, DeleteIcon } from '../../utils/Icons';
import { AppHeader } from '../../components';

const LookbookScreen = () => {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const [outfits, setOutfits] = useState([]);
  const [loading, setLoading] = useState(true);
  const { updateUser } = useAuthStore();

  // Fetch lookbook data every time the screen comes into focus
  useFocusEffect(
    useCallback(() => {
      const fetchLookbook = async () => {
        setLoading(true);
        try {
          const response = await outfitApi.getLookbook();
          console.log('Lookbook API response:', response);
          
          // Handle Python backend lookbook format: {recent: [], favorites: [], total_outfits: N, total_favorites: N}
          let lookbookData = [];
          
          if (response.data) {
            // Combine recent and favorites arrays
            const recent = response.data.recent || [];
            const favorites = response.data.favorites || [];
            
            // Favorites first, then recent (removing duplicates)
            const favoriteIds = new Set(favorites.map(f => f.id));
            const recentFiltered = recent.filter(r => !favoriteIds.has(r.id));
            
            lookbookData = [...favorites, ...recentFiltered];
            console.log('Parsed lookbook data:', lookbookData.length, 'items');
          } else {
            console.log('Unexpected response format:', response);
          }
          
          setOutfits(lookbookData);

          // Update the saved outfits count in the global state
          if (lookbookData) {
            updateUser({
              savedOutfitsCount: lookbookData.length
            });
          }
        } catch (error) {
          console.error('Error fetching lookbook:', error);
        } finally {
          setLoading(false);
        }
      };

      fetchLookbook();
    }, [updateUser])
  );

  const handleDeleteOutfit = (outfitId, outfitIndex) => {
    Alert.alert(
      t('outfit.deleteConfirm'),
      t('outfit.deleteConfirm'),
      [
        {
          text: t('common.cancel'),
          style: 'cancel',
        },
        {
          text: t('common.ok'),
          style: 'destructive',
          onPress: async () => {
            try {
              setLoading(true);
              await outfitApi.deleteOutfit(outfitId);

              // Remove the outfit from local state
              const updatedOutfits = outfits.filter((_, index) => index !== outfitIndex);
              setOutfits(updatedOutfits);

              // Update the saved outfits count in global state
              updateUser({
                savedOutfitsCount: updatedOutfits.length
              });

              Alert.alert('Success', 'Outfit deleted successfully!');
            } catch (error) {
              console.error('Error deleting outfit:', error);
              Alert.alert(t('common.error'), 'Failed to delete outfit. Please try again.');
            } finally {
              setLoading(false);
            }
          },
        },
      ]
    );
  };

  const handleRelinkPhoto = async (item, index) => {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Required', 'Please allow access to your photo library to re-link this outfit photo.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: 'images',
        allowsEditing: false,
        quality: 0.8,
      });

      if (!result.canceled && result.assets?.[0]?.uri) {
        const newUri = result.assets[0].uri;
        await imageCacheService.storeOutfitImageRef(item.id, newUri);

        // Update state immediately so the image shows without a full reload
        setOutfits(prev =>
          prev.map((o, i) =>
            i === index ? { ...o, thumbnail_url: newUri, has_local_image: true } : o
          )
        );
      }
    } catch (err) {
      Alert.alert(t('common.error'), 'Could not re-link the photo. Please try again.');
    }
  };

  const renderOutfitItem = ({ item, index }) => {
    // Get the date from various possible fields
    const date = item.created_at || item.updated_at || item.date || 'Recently';
    // Format the date string to show date and time
    let formattedDate;
    if (typeof date === 'string') {
      try {
        const dateObj = new Date(date);
        formattedDate = dateObj.toLocaleDateString() + ' at ' + dateObj.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});
      } catch (e) {
        formattedDate = date;
      }
    } else {
      formattedDate = date instanceof Date ? 
        date.toLocaleDateString() + ' at ' + date.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}) : 
        'Saved outfit';
    }
    
    return (
      <View style={styles.outfitCard}>
        <TouchableOpacity 
          style={styles.outfitContent}
          onPress={() => {
            // Navigate to outfit details screen with the outfit ID
            navigation.navigate(SCREENS.OUTFIT_DETAILS, { 
              outfitId: item.id || item._id,
              // Pass extra data that might be useful
              outfit: item 
            });
          }}
        >
          <View style={styles.imageContainer}>
            {(item.thumbnail_url || item.image_url) ? (
              <Image
                source={{ uri: item.thumbnail_url || (
                  item.image_url?.startsWith('http')
                    ? item.image_url
                    : `${getCurrentBaseUrl().replace('/api/v1', '')}${item.image_url}`
                )}}
                style={{ width: '100%', height: '100%' }}
                resizeMode="cover"
              />
            ) : (
              <TouchableOpacity
                style={styles.imagePlaceholder}
                onPress={() => handleRelinkPhoto(item, index)}
                activeOpacity={0.7}
              >
                <Text style={styles.placeholderIcon}>📷</Text>
                <Text style={styles.placeholderText}>Photo unavailable</Text>
                <Text style={styles.relinkText}>Tap to re-link</Text>
              </TouchableOpacity>
            )}
          </View>
          <View style={styles.outfitInfo}>
            <Text style={styles.outfitDate}>Saved on: {formattedDate}</Text>
          </View>
        </TouchableOpacity>
        
        {/* Delete Button */}
        <TouchableOpacity 
          style={styles.deleteButton}
          onPress={() => handleDeleteOutfit(item.id || item._id, index)}
        >
          <DeleteIcon size={20} color={COLORS.error} />
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
     <AppHeader
       title={t('outfit.lookbook')}
       onBackPress={() => navigation.goBack()}
     />

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.loadingText}>{t('common.loading')}</Text>
        </View>
      ) : outfits.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyText}>{t('outfit.noOutfits')}</Text>
          <TouchableOpacity 
            style={styles.createButton}
            onPress={() => navigation.navigate('Main', { screen: SCREENS.CAMERA })}
          >
            <Text style={styles.createButtonText}>Create Your First Look</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={outfits}
          keyExtractor={(item) => item.id?.toString() || item._id?.toString() || Math.random().toString()}
          renderItem={({ item, index }) => renderOutfitItem({ item, index })}
          contentContainerStyle={styles.listContainer}
          showsVerticalScrollIndicator={false}
        />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.white,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.lightGray,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: COLORS.text.primary,
  },
  addButton: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
  },
  buttonIcon: {
    marginRight: 4,
  },
  addButtonText: {
    color: COLORS.white,
    fontWeight: '600',
  },
  listContainer: {
    padding: 16,
  },
  outfitCard: {
    flexDirection: 'row',
    backgroundColor: COLORS.white,
    borderRadius: 12,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
    overflow: 'hidden',
    alignItems: 'center',
  },
  outfitContent: {
    flex: 1,
    flexDirection: 'row',
  },
  deleteButton: {
    padding: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  imageContainer: {
    width: 120,
    height: 120,
  },
  imagePlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: COLORS.lightGray,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 4,
  },
  placeholderIcon: {
    fontSize: 22,
    marginBottom: 3,
  },
  placeholderText: {
    fontSize: 11,
    color: COLORS.text.secondary,
    textAlign: 'center',
  },
  relinkText: {
    fontSize: 10,
    color: COLORS.primary,
    marginTop: 2,
    textAlign: 'center',
  },
  outfitInfo: {
    flex: 1,
    padding: 16,
    justifyContent: 'center',
  },
  outfitTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: 4,
  },
  outfitDate: {
    fontSize: 16,
    color: COLORS.text.primary,
  },
  tagsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  tag: {
    backgroundColor: COLORS.lightGray,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 16,
    marginRight: 6,
    marginBottom: 6,
  },
  tagText: {
    fontSize: 12,
    color: COLORS.text.secondary,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 12,
    fontSize: 16,
    color: COLORS.text.secondary,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  emptyText: {
    fontSize: 18,
    color: COLORS.text.secondary,
    textAlign: 'center',
    marginBottom: 24,
  },
  createButton: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 24,
  },
  createButtonText: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: '600',
  },
});

export default LookbookScreen;