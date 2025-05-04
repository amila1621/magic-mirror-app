import React, { useState, useRef, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { COLORS } from '../../constants/colors';
import { SCREENS } from '../../constants/routes';
import { CameraIcon, BackIcon } from '../../utils/Icons';
import { useFocusEffect } from '@react-navigation/native';

const CameraScreen = ({ navigation }) => {
  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState('back');
  const [isCapturing, setIsCapturing] = useState(false);
  // Always initialize isCameraActive as false
  const [isCameraActive, setIsCameraActive] = useState(false);
  const cameraRef = useRef(null);

  // Use useFocusEffect for handling camera initialization
  useFocusEffect(
    React.useCallback(() => {
      let isActive = true;
      
      // Short delay to ensure component is fully mounted
      // This helps solve issues with immediate camera activation
      const timer = setTimeout(() => {
        if (isActive) {
          console.log('Activating camera...');
          setIsCameraActive(true);
        }
      }, 300);
      
      return () => {
        isActive = false;
        clearTimeout(timer);
        console.log('Deactivating camera...');
        setIsCameraActive(false);
      };
    }, [])
  );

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

  const toggleCameraFacing = () => {
    setFacing(current => current === 'back' ? 'front' : 'back');
  };

  if (!permission) {
    // Camera permissions are still loading
    return (
      <View style={styles.container}>
        <Text style={styles.permissionText}>Requesting camera permission...</Text>
      </View>
    );
  }
  
  if (!permission.granted) {
    // Camera permissions are not granted yet
    return (
      <View style={styles.container}>
        <Text style={styles.permissionText}>Camera access is required to use this feature</Text>
        <TouchableOpacity 
          style={styles.permissionButton} 
          onPress={requestPermission}
        >
          <Text style={styles.permissionButtonText}>Grant Permission</Text>
        </TouchableOpacity>
        <TouchableOpacity 
          style={[styles.permissionButton, styles.cancelButton]} 
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.cancelButtonText}>Cancel</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <CameraView 
        ref={cameraRef}
        style={styles.camera} 
        facing={facing}
        ratio="16:9"
        active={isCameraActive} // Use the state variable to control camera activation
      >
        <View style={styles.controlsContainer}>
          <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
            <BackIcon size={24} color={COLORS.white} />
          </TouchableOpacity>
          
          <TouchableOpacity 
            style={[styles.captureButton, isCapturing && styles.disabledButton]} 
            onPress={takePicture}
            disabled={isCapturing}
          >
            <View style={styles.captureButtonInner} />
          </TouchableOpacity>
          
          <TouchableOpacity style={styles.flipButton} onPress={toggleCameraFacing}>
            <CameraIcon size={24} color={COLORS.white} />
          </TouchableOpacity>
        </View>
      </CameraView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.black,
  },
  camera: {
    flex: 1,
  },
  permissionText: {
    color: COLORS.white,
    fontSize: 16,
    textAlign: 'center',
    marginTop: 50,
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
    padding: 10,
  },
  permissionButton: {
    marginTop: 20,
    padding: 10,
    backgroundColor: COLORS.primary,
    borderRadius: 5,
  },
  permissionButtonText: {
    color: COLORS.white,
    textAlign: 'center',
  },
  cancelButton: {
    marginTop: 10,
    backgroundColor: COLORS.secondary,
  },
  cancelButtonText: {
    color: COLORS.white,
    textAlign: 'center',
  },
});

export default CameraScreen;