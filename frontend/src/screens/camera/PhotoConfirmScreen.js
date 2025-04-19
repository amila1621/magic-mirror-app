// Photo Confirmation Screen for Fashion Insight App
import React, { useState, useEffect } from 'react';
import { 
  StyleSheet, 
  View, 
  Alert,
  BackHandler,
  ActivityIndicator
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDispatch, useSelector } from 'react-redux';
import { useIsFocused } from '@react-navigation/native';
import { NEUTRAL, PRIMARY } from '../../constants/colors';
import { TEXT_STYLE } from '../../constants/typography';
import { analyzeOutfit, clearError } from '../../store/slices/outfitSlice';
import PhotoPreview from '../../components/camera/PhotoPreview';

/**
 * Photo confirmation screen component
 * Allows users to review their photo and add context before analysis
 */
const PhotoConfirmScreen = ({ navigation, route }) => {
  // Get photo from route params
  const { photo } = route.params || {};
  
  // Hooks
  const isFocused = useIsFocused();
  const dispatch = useDispatch();
  
  // Redux state
  const { isLoading, error, currentAnalysis } = useSelector(state => state.outfit);
  
  // Handle back button press
  useEffect(() => {
    const backHandler = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        if (isFocused) {
          handleRetake();
          return true;
        }
        return false;
      }
    );
    
    return () => backHandler.remove();
  }, [isFocused]);
  
  // Clear any existing errors on mount
  useEffect(() => {
    dispatch(clearError());
  }, [dispatch]);
  
  // Navigate to results when analysis is complete
  useEffect(() => {
    if (currentAnalysis && !isLoading) {
      navigation.reset({
        index: 0,
        routes: [
          { name: 'Insights', 
            params: { 
              screen: 'InsightDetails', 
              params: { outfitId: currentAnalysis.id } 
            } 
          }
        ],
      });
    }
  }, [currentAnalysis, isLoading]);
  
  // Handle API errors
  useEffect(() => {
    if (error) {
      Alert.alert(
        'Analysis Error',
        error,
        [{ text: 'OK' }]
      );
    }
  }, [error]);
  
  // Handle photo confirmation and submission for analysis
  const handleConfirm = (processedPhoto, metadata) => {
    // Submit the photo for analysis
    dispatch(analyzeOutfit({
      imageUri: processedPhoto.uri,
      options: {
        ...metadata,
        width: processedPhoto.width,
        height: processedPhoto.height,
      }
    }));
  };
  
  // Go back to camera to retake photo
  const handleRetake = () => {
    navigation.goBack();
  };
  
  // Cancel and go back to home
  const handleCancel = () => {
    navigation.navigate('Home');
  };
  
  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.container}>
        {photo ? (
          <PhotoPreview
            photo={photo}
            onConfirm={handleConfirm}
            onRetake={handleRetake}
            onCancel={handleCancel}
            processing={isLoading}
          />
        ) : (
          <View style={styles.errorContainer}>
            <ActivityIndicator size="large" color={PRIMARY.MAIN} />
          </View>
        )}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: NEUTRAL.LIGHTEST,
  },
  container: {
    flex: 1,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

export default PhotoConfirmScreen;