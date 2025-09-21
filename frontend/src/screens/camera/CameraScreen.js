import React, { useState, useRef, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ActivityIndicator, Animated } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { COLORS } from '../../constants/colors';
import { SCREENS } from '../../constants/routes';

import { CameraIcon, BackIcon, ImageIcon, ShieldIcon } from '../../utils/Icons';
import { useFocusEffect } from '@react-navigation/native';
import { 
  ACCESSIBILITY_LABELS, 
  ACCESSIBILITY_HINTS, 
  ACCESSIBILITY_ROLES,
  announceForAccessibility
} from '../../utils/accessibility';



const CameraScreen = ({ navigation }) => {
  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState('front');
  const [isCapturing, setIsCapturing] = useState(false);
  // Always initialize isCameraActive as false
  const [isCameraActive, setIsCameraActive] = useState(false);
  const cameraRef = useRef(null);
  const fadeAnim = useRef(new Animated.Value(0)).current;

  // Use useFocusEffect for handling camera initialization
  useFocusEffect(
    React.useCallback(() => {
      let isActive = true;
      
      console.log('Camera screen focused - resetting camera state');
      
      // Reset camera state first
      setIsCameraActive(false);
      
      // Short delay to ensure component is fully mounted and then reactivate
      const timer = setTimeout(() => {
        if (isActive) {
          console.log('Activating camera...');
          setIsCameraActive(true);
        }
      }, 500); // Increased delay slightly for better reliability
      
      return () => {
        isActive = false;
        clearTimeout(timer);
        console.log('Camera screen unfocused - deactivating camera...');
        setIsCameraActive(false);
      };
    }, []) // Empty dependency array is correct for useFocusEffect
  );

  // Fade in animation effect for permission screens
  useEffect(() => {
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 600,
      useNativeDriver: true,
    }).start();
  }, [fadeAnim]);

  // Additionally monitor navigation state to properly handle unmounting
  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', () => {
      setIsCameraActive(false);
    });

    return unsubscribe;
  }, [navigation]);

  const takePicture = async () => {
    if (isCapturing || !cameraRef.current) return;
    
    setIsCapturing(true);
    
    try {
      // Take an actual picture with the camera
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.8,
      });
      
      // Navigate to preview screen with actual photo data
      navigation.navigate(SCREENS.PHOTO_PREVIEW, {
        photoUri: photo.uri,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      console.log('Error taking picture:', error);
      Alert.alert('Error', 'Failed to take picture');
    } finally {
      setIsCapturing(false);
    }
  };
  
  const pickImageFromGallery = async () => {
    try {
      // Request permission if needed
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Required', 'Please allow access to your photo library to select images');
        return;
      }
      
      // Launch image picker - using MediaTypeOptions for proper media type selection
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: false,
        quality: 0.8,
      });
      
      if (!result.canceled && result.assets && result.assets.length > 0) {
        // Navigate to preview screen with selected image
        navigation.navigate(SCREENS.PHOTO_PREVIEW, {
          photoUri: result.assets[0].uri,
          timestamp: new Date().toISOString()
        });
      }
    } catch (error) {
      console.log('Error picking image:', error);
      Alert.alert('Error', 'Failed to select image from gallery');
    }
  };

  const toggleCameraFacing = () => {
    setFacing(current => current === 'back' ? 'front' : 'back');
  };

  if (!permission) {
    // Camera permissions are still loading
    return (
      <Animated.View 
        style={[styles.permissionContainer, { opacity: fadeAnim }]}
      >
        <View style={styles.permissionIconContainer}>
          <CameraIcon size={50} color={COLORS.primary} />
          <ActivityIndicator 
            style={styles.permissionLoading} 
            size="large" 
            color={COLORS.primary}
            accessibilityLabel={ACCESSIBILITY_LABELS.LOADING}
          />
        </View>
        <Text style={styles.permissionTitle}>Initializing Camera</Text>
        <Text style={styles.permissionText}>
          Please wait while we prepare the camera...
        </Text>
        <TouchableOpacity 
          style={styles.cancelButton} 
          onPress={() => navigation.goBack()}
          accessibilityLabel="Cancel"
          accessibilityHint="Tap to go back"
          accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
        >
          <Text style={styles.cancelButtonText}>Cancel</Text>
        </TouchableOpacity>
      </Animated.View>
    );
  }
  
  if (!permission.granted) {
    // Camera permissions are not granted yet
    return (
      <Animated.View 
        style={[styles.permissionContainer, { opacity: fadeAnim }]}
      >
        <View style={styles.permissionIconContainer}>
          <ShieldIcon size={50} color={COLORS.primary} />
        </View>
        <Text style={styles.permissionTitle}>Camera Access Required</Text>
        <Text style={styles.permissionText}>
          Fashion Insight needs access to your camera to analyze your outfits and provide style recommendations.
        </Text>
        <Text style={styles.permissionSubText}>
          Your photos remain private and will only be used for outfit analysis.
        </Text>
        <TouchableOpacity 
          style={styles.permissionButton} 
          onPress={requestPermission}
          accessibilityLabel="Allow camera access"
          accessibilityHint="Tap to grant camera permissions for outfit analysis"
          accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
        >
          <Text style={styles.permissionButtonText}>Allow Camera Access</Text>
        </TouchableOpacity>
        <TouchableOpacity 
          style={styles.cancelButton} 
          onPress={() => navigation.goBack()}
          accessibilityLabel="Not now"
          accessibilityHint="Tap to go back without granting camera access"
          accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
        >
          <Text style={styles.cancelButtonText}>Not Now</Text>
        </TouchableOpacity>
      </Animated.View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Camera view without any children */}
      {isCameraActive && (
        <CameraView 
          ref={cameraRef}
          style={styles.camera} 
          facing={facing}
          ratio="16:9"
          active={true}
          accessibilityLabel="Camera viewfinder"
          accessibilityHint="Camera preview for taking outfit photos"
          accessibilityRole={ACCESSIBILITY_ROLES.IMAGE}
        />
      )}

      {/* Controls as siblings to the CameraView, not children */}
      <View style={styles.controlsContainer}>
        <TouchableOpacity 
          style={styles.backButton} 
          onPress={() => navigation.goBack()}
          accessibilityLabel={ACCESSIBILITY_LABELS.BACK_BUTTON}
          accessibilityHint={ACCESSIBILITY_HINTS.BACK_HINT}
          accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
        >
          <BackIcon size={24} color={COLORS.white} />
        </TouchableOpacity>
        
        <TouchableOpacity 
          style={[styles.captureButton, isCapturing && styles.disabledButton]} 
          onPress={takePicture}
          disabled={isCapturing}
          accessibilityLabel={ACCESSIBILITY_LABELS.TAKE_PHOTO}
          accessibilityHint={ACCESSIBILITY_HINTS.TAKE_PHOTO_HINT}
          accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
          accessibilityState={{
            disabled: isCapturing,
            busy: isCapturing
          }}
        >
          <View style={styles.captureButtonInner} />
        </TouchableOpacity>
        
        <TouchableOpacity 
          style={styles.galleryButton} 
          onPress={pickImageFromGallery}
          accessibilityLabel={ACCESSIBILITY_LABELS.UPLOAD_PHOTO}
          accessibilityHint={ACCESSIBILITY_HINTS.UPLOAD_PHOTO_HINT}
          accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
        >
          <ImageIcon size={24} color={COLORS.white} />
        </TouchableOpacity>
      </View>
      
      <TouchableOpacity 
        style={styles.flipButton} 
        onPress={toggleCameraFacing}
        accessibilityLabel={`Switch to ${facing === 'back' ? 'front' : 'back'} camera`}
        accessibilityHint="Tap to flip camera between front and back"
        accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
      >
        <CameraIcon size={24} color={COLORS.white} />
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.black,
  },
  camera: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  permissionContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.black,
    paddingHorizontal: 24,
  },
  permissionIconContainer: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 30,
  },
  permissionLoading: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  permissionTitle: {
    color: COLORS.white,
    fontSize: 22,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 16,
  },
  permissionText: {
    color: COLORS.white,
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 12,
    lineHeight: 24,
  },
  permissionSubText: {
    color: 'rgba(255, 255, 255, 0.7)',
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 30,
    lineHeight: 20,
  },
  controlsContainer: {
    height: 100,
    backgroundColor: 'rgba(0,0,0,0.6)',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 30,
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  backButton: {
    padding: 10,
  },
  captureButton: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  captureButtonInner: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: COLORS.white,
  },
  disabledButton: {
    opacity: 0.5,
  },
  flipButton: {
    position: 'absolute',
    top: 50,
    right: 20,
    backgroundColor: 'rgba(0,0,0,0.4)',
    width: 45,
    height: 45,
    borderRadius: 23,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
  galleryButton: {
    padding: 10,
  },
  permissionButton: {
    marginBottom: 16,
    paddingVertical: 14,
    paddingHorizontal: 20,
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    width: '100%',
    alignItems: 'center',
  },
  permissionButtonText: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  cancelButton: {
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.3)',
    borderRadius: 12,
    backgroundColor: 'transparent',
    width: '100%',
    alignItems: 'center',
  },
  cancelButtonText: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: '500',
    textAlign: 'center',
  },
});

export default CameraScreen;