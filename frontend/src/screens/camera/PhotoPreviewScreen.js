import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image, ActivityIndicator, ScrollView, Alert } from 'react-native';
import { COLORS } from '../../constants/colors';
import { SCREENS } from '../../constants/routes';
import { BackIcon, CheckIcon } from '../../utils/Icons';
import { CommonActions } from '@react-navigation/native';
import outfitApi from '../../api/outfitApi';
import useAuthStore from '../../store/zustand/authStore';

const PhotoPreviewScreen = ({ route, navigation }) => {
  const { photoUri, timestamp } = route.params || {};
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [occasion, setOccasion] = useState('casual');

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
      Alert.alert('Error', 'No photo available to analyze');
      return;
    }
    
    // Check if user is authenticated
    const token = useAuthStore.getState().token;
    if (!token) {
      Alert.alert(
        'Authentication Required', 
        'Please log in to analyze outfits.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Log In', onPress: () => navigation.navigate(SCREENS.LOGIN) }
        ]
      );
      return;
    }
    
    setIsAnalyzing(true);
    
    try {
      // Call the outfitApi to send the image for analysis
      const response = await outfitApi.analyzeOutfit(photoUri, occasion);
      
      // Check if the analysis was successful
      if (response && response.success) {
        // Extract the analysis results
        const analysisData = response.data;
        
        // Navigate to the insights screen with the results
        navigation.navigate(SCREENS.INSIGHTS, { 
          analysisResults: {
            id: analysisData.id,
            image_url: analysisData.image_url,
            colors: analysisData.insights?.colors || {
              primary: 'Unknown',
              secondary: [],
              harmony: 0
            },
            style: analysisData.insights?.style?.category || 'Unknown',
            suggestions: Array.isArray(analysisData.suggestions) 
              ? analysisData.suggestions.map(sugg => typeof sugg === 'object' ? sugg.text || String(sugg) : sugg)
              : [],
            occasion: occasion
          }
        });
      } else {
        // Handle analysis failure
        Alert.alert(
          'Analysis Failed', 
          response?.message || 'Could not analyze the outfit. Please make sure your image contains visible clothing items and try again.'
        );
      }
    } catch (error) {
      console.error('Error analyzing outfit:', error);
      
      // Check for specific error types
      if (error?.status === 403) {
        // Get the specific error message from the response
        const errorMessage = error?.responseData?.message || 'You do not have permission to analyze outfits. Please check your subscription status.';
        
        Alert.alert(
          'Daily Limit Reached',
          errorMessage,
          [
            { text: 'OK' },
            { text: 'Upgrade', onPress: () => navigation.navigate(SCREENS.SUBSCRIPTION) }
          ]
        );
      } else if (error?.status === 401) {
        Alert.alert(
          'Session Expired',
          'Your session has expired. Please log in again.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Log In', onPress: () => {
              // Clear authentication and navigate to login
              useAuthStore.getState().logout();
              navigation.navigate(SCREENS.LOGIN);
            }}
          ]
        );
      } else {
        Alert.alert(
          'Error',
          'Failed to analyze the outfit. Please check your connection and try again.'
        );
      }
    } finally {
      setIsAnalyzing(false);
    }
  };

  const occasionOptions = [
    { id: 'casual', label: 'Casual' },
    { id: 'business', label: 'Business' },
    { id: 'formal', label: 'Formal' },
    { id: 'athletic', label: 'Athletic' }
  ];

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity 
          style={styles.backButton}
          onPress={handleRetakePhoto}
        >
          <BackIcon size={24} color={COLORS.white} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Preview</Text>
        <View style={{ width: 30 }} />
      </View>
      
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
              <Text style={styles.imagePlaceholderText}>No Photo Available</Text>
            </View>
          )}
          <Text style={styles.timestampText}>
            {new Date(timestamp).toLocaleString()}
          </Text>
        </View>
        
        <View style={styles.occasionSection}>
          <Text style={styles.sectionTitle}>Occasion</Text>
          <Text style={styles.sectionSubtitle}>
            Select the occasion for more accurate analysis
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
          style={[styles.analyzeButton, isAnalyzing && styles.disabledButton]}
          onPress={handleAnalyzeOutfit}
          disabled={isAnalyzing}
        >
          {isAnalyzing ? (
            <ActivityIndicator color={COLORS.white} size="small" />
          ) : (
            <Text style={styles.analyzeButtonText}>Analyze Outfit</Text>
          )}
        </TouchableOpacity>
        
        <TouchableOpacity
          style={styles.retakeButton}
          onPress={handleRetakePhoto}
        >
          <Text style={styles.retakeButtonText}>Retake Photo</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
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
    backgroundColor: COLORS.primary,
    paddingTop: 60,
    paddingBottom: 20,
    paddingHorizontal: 20,
  },
  backButton: {
    width: 30,
  },
  backButtonText: {
    fontSize: 24,
    color: COLORS.white,
    fontWeight: 'bold',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.white,
  },
  content: {
    padding: 20,
  },
  imageContainer: {
    marginBottom: 24,
    borderRadius: 16,
    overflow: 'hidden',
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
});

export default PhotoPreviewScreen;