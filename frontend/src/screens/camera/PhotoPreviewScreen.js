import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image, ActivityIndicator, ScrollView } from 'react-native';
import { COLORS } from '../../constants/colors';
import { SCREENS } from '../../constants/routes';
import { BackIcon, CheckIcon } from '../../utils/Icons';
import { CommonActions } from '@react-navigation/native';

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

  const handleAnalyzeOutfit = () => {
    setIsAnalyzing(true);
    
    // Simulate API call for outfit analysis
    setTimeout(() => {
      setIsAnalyzing(false);
      navigation.navigate(SCREENS.INSIGHTS, { 
        analysisResults: {
          colors: {
            primary: 'Navy Blue',
            secondary: ['White', 'Brown'],
            harmony: 0.87
          },
          style: 'Business Casual',
          suggestions: [
            'Try adding a light-colored accessory for contrast',
            'A wrist watch would complement this outfit nicely'
          ],
          occasion: occasion
        } 
      });
    }, 2000);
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