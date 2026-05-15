import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image, ActivityIndicator, ScrollView, Alert } from 'react-native';
import * as FileSystem from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTranslation } from 'react-i18next';
import { COLORS } from '../../constants/colors';
import { SCREENS } from '../../constants/routes';
import { CheckIcon, SparkleIcon, MessageCircleIcon } from '../../utils/Icons';
import { CommonActions } from '@react-navigation/native';
import outfitApi from '../../api/outfitApi';
import useAuthStore from '../../store/zustand/authStore';
import useStreakStore from '../../store/zustand/streakStore';
import { AppHeader } from '../../components/common';
import { localPhotoStorage } from '../../services/localPhotoStorage';
import ErrorHandler from '../../utils/errorHandler';
import { showErrorAlert } from '../../utils/errorUtils';
import AIChatModal from '../../components/chat/AIChatModal';

const CAMERA_ROLL_PREF_KEY = 'camera_roll_save_preference'; // 'enabled' | 'declined'

const maybeSaveToCameraRoll = async (photoUri, t) => {
  try {
    const pref = await AsyncStorage.getItem(CAMERA_ROLL_PREF_KEY);

    if (pref === 'declined') return;

    if (pref === 'enabled') {
      const { status } = await MediaLibrary.requestPermissionsAsync();
      if (status === 'granted') {
        await MediaLibrary.saveToLibraryAsync(photoUri);
      }
      return;
    }

    // First time — ask the user
    return new Promise((resolve) => {
      Alert.alert(
        t('camera.saveToCameraRollTitle'),
        t('camera.saveToCameraRollBody'),
        [
          {
            text: t('camera.noThanks'),
            style: 'cancel',
            onPress: async () => {
              await AsyncStorage.setItem(CAMERA_ROLL_PREF_KEY, 'declined');
              resolve();
            },
          },
          {
            text: t('camera.yesSavePhotos'),
            onPress: async () => {
              await AsyncStorage.setItem(CAMERA_ROLL_PREF_KEY, 'enabled');
              const { status } = await MediaLibrary.requestPermissionsAsync();
              if (status === 'granted') {
                await MediaLibrary.saveToLibraryAsync(photoUri);
              }
              resolve();
            },
          },
        ],
      );
    });
  } catch (err) {
    // Non-critical — never block analysis flow
    console.warn('Camera roll save failed:', err);
  }
};

const PhotoPreviewScreen = ({ route, navigation }) => {
  const { t } = useTranslation();
  const { photoUri, timestamp, source = 'camera' } = route.params || {};
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [occasion, setOccasion] = useState('casual');
  const [analysisProgress, setAnalysisProgress] = useState(0);
  const [savedPhotoId, setSavedPhotoId] = useState(null);
  const [chatModalVisible, setChatModalVisible] = useState(false);
  const [photoBase64, setPhotoBase64] = useState(null);
  
  // Add animation progress effect when analyzing
  React.useEffect(() => {
    let interval;
    if (isAnalyzing) {
      // Simulate progress from 0 to 90% (we'll jump to 100% when actually complete)
      interval = setInterval(() => {
        setAnalysisProgress(prev => {
          // Slow down as we get closer to 90%
          const increment = Math.max(0.5, (90 - prev) / 10);
          const newProgress = Math.min(90, prev + increment);
          return newProgress;
        });
      }, 300);
    } else {
      // Reset progress when not analyzing
      setAnalysisProgress(0);
    }
    
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isAnalyzing]);

  // Handle going back to camera with proper reset
  const handleRetakePhoto = () => {
    // Use CommonActions.reset to completely reset the navigation state
    // This ensures the camera screen is fully reinitialized
    navigation.dispatch(
      CommonActions.reset({
        index: 0,
        routes: [{ name: 'CameraCapture' }]
      })
    );
  };

  const handleAnalyzeOutfit = async () => {
    if (!photoUri) {
      Alert.alert(t('common.error'), t('camera.errors.noPhoto'));
      return;
    }

    // Check if user is authenticated
    const token = useAuthStore.getState().token;
    if (!token) {
      Alert.alert(
        t('camera.errors.authRequired'),
        t('camera.errors.loginToAnalyze'),
        [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('camera.errors.logIn'), onPress: () => navigation.navigate(SCREENS.LOGIN) }
        ]
      );
      return;
    }
    
    setIsAnalyzing(true);
    
    try {
      // Clear any cached data to ensure fresh analysis
      await outfitApi.clearCache();
      console.log('Cache cleared, starting fresh analysis...');
      // First, save photo locally for privacy
      const saveResult = await localPhotoStorage.savePhotoLocally(photoUri, {
        occasion,
        timestamp,
      });
      
      if (!saveResult.success) {
        throw new Error('Failed to save photo locally: ' + saveResult.error);
      }

      setSavedPhotoId(saveResult.photoId);

      // Offer to save to camera roll (camera source only — gallery photos are already there)
      if (source === 'camera') {
        await maybeSaveToCameraRoll(photoUri, t);
      }
      
      // Convert photo to base64 for analysis (privacy: only analysis data sent)
      const base64Result = await localPhotoStorage.convertToBase64(saveResult.photoId);
      
      if (!base64Result.success) {
        throw new Error('Failed to process photo: ' + base64Result.error);
      }
      
      // Try new base64 method first, fall back to old method if not available
      let response;
      try {
        console.log('Attempting base64 analysis with server...');
        response = await outfitApi.analyzeOutfitBase64(base64Result.base64, occasion);
        console.log('Base64 analysis response:', response);
      } catch (error) {
        console.log('Base64 method failed, falling back to file upload:', error);
        // Fall back to old file upload method
        console.log('Attempting file upload analysis with server...');
        response = await outfitApi.analyzeOutfit(photoUri, occasion);
        console.log('File upload analysis response:', response);
      }
      
      // Check if the analysis was successful
      // Handle both response formats: response.success OR response.data.success
      const isSuccess = response && (response.success || response.data?.success);
      if (isSuccess) {
        // Extract the analysis results - handle both response formats
        const analysisData = response.data || response;

        const streakData = analysisData?.streak;
        if (streakData) {
          useStreakStore.getState().setStreakData(streakData);
        }

        // Complete progress animation when done
        setAnalysisProgress(100);
        
        // Add a slight delay so user can see the 100% completed state
        await new Promise(resolve => setTimeout(resolve, 500));
        
        // Navigate to the insights screen with the results
        // Pass the complete analysis data to match OutfitDetailsScreen format
        navigation.navigate(SCREENS.INSIGHTS, { 
          screen: 'OutfitAnalysis',
          params: {
            analysisResults: {
            id: analysisData?.outfit_id || analysisData?.id || Math.random().toString(),
            localPhotoId: saveResult.photoId, // Use local photo ID instead of URL
            image_url: saveResult.localPath, // Use local path for display
            created_at: analysisData?.created_at || new Date().toISOString(),
            is_favorite: analysisData?.is_favorite || false,
            insights: analysisData?.insights || {
              colors: {
                primary: 'Unknown',
                secondary: [],
                harmony: 0
              },
              style: {
                category: 'Unknown'
              }
            },
            // Enhanced insights data - pass the nested structure from insights
            overall_appeal: analysisData?.insights?.overall_appeal || analysisData?.overall_appeal,
            body_flattering: analysisData?.insights?.body_flattering || analysisData?.body_flattering,
            occasion_appropriateness: analysisData?.insights?.occasion_appropriateness || analysisData?.occasion_appropriateness,
            style_personality: analysisData?.insights?.style_personality || analysisData?.style_personality,
            // Flattened data for backward compatibility
            colors: analysisData?.colors || analysisData?.insights?.colors || {
              primary: 'Unknown',
              secondary: [],
              harmony_rating: 0
            },
            style: analysisData?.style || analysisData?.insights?.style || {
              category: analysisData?.insights?.style?.category || analysisData?.insights?.style_personality?.style_category || 'Unknown'
            },
            suggestions: analysisData?.suggestions || [],
            tags: analysisData?.tags || [],
            occasion: occasion,
            // Keep backward compatibility with the simplified format
            _simplified: {
              colors: analysisData?.insights?.colors || {
                primary: 'Unknown',
                secondary: [],
                harmony: 0
              },
              style: analysisData?.insights?.style?.category || 'Unknown',
              suggestions: Array.isArray(analysisData?.suggestions) 
                ? analysisData.suggestions.map(sugg => typeof sugg === 'object' ? sugg.suggestion || sugg.text || String(sugg) : sugg)
                : [],
              occasion: occasion
            }
          }
        }
        });
      } else {
        // Handle analysis failure
        Alert.alert(
          t('camera.errors.analysisFailed'),
          response?.message || t('camera.errors.analysisFailedBody')
        );
      }
    } catch (error) {
      console.error('Error analyzing outfit:', error);

      // Use the enhanced error handler with retry functionality
      showErrorAlert(error, {
        title: t('camera.errors.analysisFailed'),
        defaultMessage: t('camera.errors.analysisFailedBody'),
        onRetry: () => {
          // Retry callback - re-run the analysis
          handleAnalyzeOutfit();
        }
      });
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleQuickScore = () => {
    if (!photoUri) return;
    const token = useAuthStore.getState().token;
    if (!token) {
      Alert.alert(t('camera.errors.authRequired'), t('camera.errors.loginToQuickScore'), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('camera.errors.logIn'), onPress: () => navigation.navigate(SCREENS.LOGIN) }
      ]);
      return;
    }
    navigation.navigate(SCREENS.INSIGHTS, {
      screen: SCREENS.QUICK_SCORE,
      params: { imageUri: photoUri },
    });
  };

  const occasionOptions = [
    { id: 'casual', label: t('camera.preview.casual') },
    { id: 'business', label: t('camera.preview.business') },
    { id: 'formal', label: t('camera.preview.formal') },
    { id: 'athletic', label: t('camera.preview.athletic') },
  ];

  return (
    <View style={styles.container}>
      <AppHeader
        title={t('camera.preview.title')}
        onBackPress={handleRetakePhoto}
      />
      
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.imageContainer}>
          {photoUri ? (
            <Image 
              source={{ uri: photoUri }} 
              style={styles.photoImage}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.imagePlaceholder}>
              <Text style={styles.imagePlaceholderText}>{t('camera.preview.noPhotoAvailable')}</Text>
            </View>
          )}
          {/* <Text style={styles.timestampText}>
            {new Date(timestamp).toLocaleString()}
          </Text> */}
        </View>
        
        <View style={styles.occasionSection}>
          <Text style={styles.sectionTitle}>{t('camera.preview.occasionTitle')}</Text>
          <Text style={styles.sectionSubtitle}>
            {t('camera.preview.occasionSubtitle')}
          </Text>
          
          <View style={styles.occasionOptions}>
            {occasionOptions.map(option => (
              <TouchableOpacity
                key={option.id}
                style={[
                  styles.occasionButton,
                  occasion === option.id && styles.selectedOccasion
                ]}
                onPress={() => setOccasion(option.id)}
              >
                <Text style={[
                  styles.occasionButtonText,
                  occasion === option.id && styles.selectedOccasionText
                ]}>
                  {option.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
        
        <TouchableOpacity
          style={styles.quickScoreButton}
          onPress={handleQuickScore}
          disabled={isAnalyzing}
        >
          <SparkleIcon size={20} color={COLORS.white} style={{ marginRight: 8 }} />
          <Text style={styles.quickScoreButtonText}>{t('camera.preview.quickScoreButton')}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.talkToMirrorButton}
          onPress={async () => {
            const token = useAuthStore.getState().token;
            if (!token) {
              Alert.alert(t('camera.errors.authRequired'), t('camera.errors.loginToChat'), [
                { text: t('common.cancel'), style: 'cancel' },
                { text: t('camera.errors.logIn'), onPress: () => navigation.navigate(SCREENS.LOGIN) }
              ]);
              return;
            }
            try {
              const base64 = await FileSystem.readAsStringAsync(photoUri, {
                encoding: FileSystem.EncodingType.Base64,
              });
              setPhotoBase64(base64);
              setChatModalVisible(true);
            } catch (e) {
              Alert.alert(t('common.error'), t('camera.errors.chatLoadFailed'));
            }
          }}
          disabled={isAnalyzing}
        >
          <MessageCircleIcon size={20} color={COLORS.white} style={{ marginRight: 8 }} />
          <Text style={styles.talkToMirrorButtonText}>{t('camera.preview.talkToMirrorButton')}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.retakeButton}
          onPress={handleRetakePhoto}
        >
          <Text style={styles.retakeButtonText}>{t('camera.preview.retakeButton')}</Text>
        </TouchableOpacity>
      </ScrollView>
      
      {/* Full-screen loading overlay */}
      {isAnalyzing && (
        <View style={styles.loadingOverlay}>
          <View style={styles.loadingCard}>
            <ActivityIndicator size="large" color={COLORS.primary} />
            <Text style={styles.loadingText}>{t('camera.preview.analyzing')}</Text>
            <Text style={styles.loadingSubText}>{t('camera.preview.analyzingSubtext')}</Text>

            {/* Progress bar */}
            <View style={styles.progressBarContainer}>
              <View style={[styles.progressBar, { width: `${analysisProgress}%` }]} />
            </View>
            <Text style={styles.progressText}>{Math.round(analysisProgress)}{t('camera.preview.progressComplete')}</Text>
          </View>
        </View>
      )}

      {/* Mirror chat modal — photo preview mode (no outfit_id) */}
      <AIChatModal
        visible={chatModalVisible}
        onClose={() => setChatModalVisible(false)}
        photoBase64={photoBase64}
        photoUri={photoUri}
        onAnalyse={handleQuickScore}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: 20,
  },
  imageContainer: {
    marginBottom: 24,
    borderRadius: 1,
    overflow: '',
    // boxShadow: '0px 2px 4px rgba(0, 0, 0, 0.1)',
    elevation: 3,
  },
  imagePlaceholder: {
    height: 400,
    backgroundColor: '#333',
    justifyContent: 'center',
    alignItems: 'center',
  },
  imagePlaceholderText: {
    color: COLORS.white,
    fontSize: 20,
    fontWeight: 'bold',
  },
  timestampText: {
    color: COLORS.white,
    fontSize: 14,
    marginTop: 8,
  },
  occasionSection: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: 8,
  },
  sectionSubtitle: {
    fontSize: 14,
    color: COLORS.text.secondary,
    marginBottom: 16,
  },
  occasionOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -4,
  },
  occasionButton: {
    backgroundColor: COLORS.white,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.lightGray,
    margin: 4,
  },
  selectedOccasion: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  occasionButtonText: {
    fontSize: 14,
    color: COLORS.text.primary,
    fontWeight: '500',
  },
  selectedOccasionText: {
    color: COLORS.white,
  },
  analyzeButton: {
    height: 54,
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    // boxShadow: '0px 2px 4px rgba(0, 0, 0, 0.1)',
    elevation: 2,
    marginBottom: 16,
  },
  disabledButton: {
    backgroundColor: COLORS.gray,
    shadowOpacity: 0,
    elevation: 0,
  },
  analyzeButtonText: {
    fontSize: 16,
    color: COLORS.white,
    fontWeight: 'bold',
  },
  quickScoreButton: {
    height: 54,
    backgroundColor: COLORS.deepTeal || '#2A9D8F',
    borderRadius: 12,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  quickScoreButtonText: {
    fontSize: 16,
    color: COLORS.white,
    fontWeight: '600',
  },
  talkToMirrorButton: {
    height: 54,
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  talkToMirrorButtonText: {
    fontSize: 16,
    color: COLORS.white,
    fontWeight: '600',
  },
  retakeButton: {
    height: 54,
    backgroundColor: COLORS.white,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.lightGray,
  },
  retakeButtonText: {
    fontSize: 16,
    color: COLORS.text.primary,
    fontWeight: '500',
  },
  photoImage: {
    width: '100%',
    height: 400,
    backgroundColor: '#eee',
  },
  // Loading overlay styles
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    zIndex: 1000,
  },
  loadingCard: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 24,
    width: '85%',
    alignItems: 'center',
    elevation: 5,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 8,
  },
  loadingText: {
    marginTop: 16,
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    textAlign: 'center',
  },
  loadingSubText: {
    marginTop: 8,
    fontSize: 14,
    color: COLORS.text.secondary,
    textAlign: 'center',
    marginBottom: 24,
  },
  progressBarContainer: {
    height: 8,
    width: '100%',
    backgroundColor: COLORS.lightGray,
    borderRadius: 4,
    overflow: 'hidden',
    marginBottom: 8,
  },
  progressBar: {
    height: '100%',
    backgroundColor: COLORS.primary,
  },
  progressText: {
    fontSize: 14,
    color: COLORS.text.secondary,
    marginTop: 4,
  },
});

export default PhotoPreviewScreen;