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
import { useTheme } from '../../utils/ThemeContext';
import { makeEditorialStyles } from '../../design-system/editorial';
import { SCREENS } from '../../constants/routes';
import outfitApi from '../../api/outfitApi';
import { getCurrentBaseUrl } from '../../api/apiClient';
import { useAuthStore } from '../../store/zustand';
import imageCacheService from '../../services/imageCacheService';

import { AddIcon, LookbookIcon, DeleteIcon } from '../../utils/Icons';
import { AppHeader } from '../../components';

const LookbookScreen = () => {
  const { t } = useTranslation();
  const { theme, isDarkMode } = useTheme();
  const E = makeEditorialStyles(theme, isDarkMode);
  const navigation = useNavigation();
  const [outfits, setOutfits] = useState([]);
  const [loading, setLoading] = useState(true);
  const { updateUser } = useAuthStore();

  const hairlineColor = isDarkMode ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)';
  const cardBorderColor = isDarkMode ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)';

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
      <View style={[S.outfitCard, { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: hairlineColor }]}>
        <TouchableOpacity
          style={S.outfitContent}
          onPress={() => {
            // Navigate to outfit details screen with the outfit ID
            navigation.navigate(SCREENS.OUTFIT_DETAILS, {
              outfitId: item.id || item._id,
              // Pass extra data that might be useful
              outfit: item
            });
          }}
        >
          <View style={S.imageContainer}>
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
                style={[S.imagePlaceholder, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)' }]}
                onPress={() => handleRelinkPhoto(item, index)}
                activeOpacity={0.7}
              >
                <Text style={S.placeholderIcon}>📷</Text>
                <Text style={[E.caption, { textAlign: 'center' }]}>Photo unavailable</Text>
                <Text style={[E.caption, { color: theme.primary, marginTop: 2, textAlign: 'center' }]}>Tap to re-link</Text>
              </TouchableOpacity>
            )}
          </View>
          <View style={S.outfitInfo}>
            <Text style={E.label}>SAVED ON</Text>
            <Text style={[E.bodySmall, { marginTop: 4 }]}>{formattedDate}</Text>
          </View>
        </TouchableOpacity>

        {/* Delete Button */}
        <TouchableOpacity
          style={S.deleteButton}
          onPress={() => handleDeleteOutfit(item.id || item._id, index)}
        >
          <DeleteIcon size={20} color="#FF3B30" />
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <SafeAreaView style={[E.container, { backgroundColor: theme.surface }]}>
     <AppHeader
       title={t('outfit.lookbook')}
       onBackPress={() => navigation.goBack()}
     />

      {loading ? (
        <View style={E.center}>
          <ActivityIndicator size="large" color={theme.primary} />
          <Text style={[E.bodySmall, { marginTop: 12 }]}>{t('common.loading')}</Text>
        </View>
      ) : outfits.length === 0 ? (
        <View style={E.emptyWrap}>
          <Text style={E.emptyTitle}>{t('outfit.noOutfits').toUpperCase()}</Text>
          <TouchableOpacity
            style={[E.btnFilled, { marginTop: 16, paddingHorizontal: 28 }]}
            onPress={() => navigation.navigate('Main', { screen: SCREENS.CAMERA })}
          >
            <Text style={E.btnText}>CREATE YOUR FIRST LOOK</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={outfits}
          keyExtractor={(item) => item.id?.toString() || item._id?.toString() || Math.random().toString()}
          renderItem={({ item, index }) => renderOutfitItem({ item, index })}
          contentContainerStyle={S.listContainer}
          showsVerticalScrollIndicator={false}
        />
      )}
    </SafeAreaView>
  );
};

const S = StyleSheet.create({
  listContainer: {
    paddingBottom: 24,
  },
  outfitCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  outfitContent: {
    flex: 1,
    flexDirection: 'row',
    paddingVertical: 16,
  },
  deleteButton: {
    padding: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  imageContainer: {
    width: 90,
    height: 90,
    marginRight: 16,
  },
  imagePlaceholder: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 4,
  },
  placeholderIcon: {
    fontSize: 22,
    marginBottom: 3,
  },
  outfitInfo: {
    flex: 1,
    justifyContent: 'center',
  },
});

export default LookbookScreen;
