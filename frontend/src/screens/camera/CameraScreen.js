import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { COLORS } from '../../constants/colors';
import { SCREENS } from '../../constants/routes';
import { BackIcon, CameraIcon, FlipCameraIcon } from '../../utils/MaterialIcons';

// This is a placeholder camera screen - in a real app, you'd import the Camera component from expo-camera
const CameraScreen = ({ navigation }) => {
  // For a mock app, we'll simulate taking a photo
  const [hasPermission, setHasPermission] = useState(null);
  const [type, setType] = useState('back');
  const [isCapturing, setIsCapturing] = useState(false);

  useEffect(() => {
    // Simulate getting camera permissions
    const getPermission = async () => {
      // In a real app, you would request actual camera permissions here
      setHasPermission(true);
    };
    
    getPermission();
  }, []);

  const takePicture = async () => {
    if (isCapturing) return;
    
    setIsCapturing(true);
    
    try {
      // Simulate taking a picture
      setTimeout(() => {
        // Navigate to preview screen with mock photo data
        navigation.navigate(SCREENS.PHOTO_PREVIEW, {
          photoUri: 'https://example.com/mock-photo.jpg', // This would be the actual photo URI in a real app
          timestamp: new Date().toISOString()
        });
        setIsCapturing(false);
      }, 1000);
    } catch (error) {
      console.log('Error taking picture:', error);
      Alert.alert('Error', 'Failed to take picture');
      setIsCapturing(false);
    }
  };

  const toggleCameraType = () => {
    setType(current => (current === 'back' ? 'front' : 'back'));
  };

  if (hasPermission === null) {
    return <View style={styles.container}><Text>Requesting camera permission...</Text></View>;
  }
  
  if (hasPermission === false) {
    return <View style={styles.container}><Text>No access to camera</Text></View>;
  }

  return (
    <View style={styles.container}>
      <View style={styles.cameraContainer}>
        {/* This would be a real Camera component in a production app */}
        <View style={styles.cameraMock}>
          <Text style={styles.cameraText}>CAMERA PREVIEW</Text>
          <Text style={styles.cameraSubtext}>Camera: {type === 'back' ? 'Rear' : 'Front'}</Text>
        </View>
      </View>
      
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
        
        <TouchableOpacity style={styles.flipButton} onPress={toggleCameraType}>
          <CameraIcon size={24} color={COLORS.white} />
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.black,
  },
  cameraContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cameraMock: {
    width: '100%',
    height: '100%',
    backgroundColor: '#333',
    justifyContent: 'center',
    alignItems: 'center',
  },
  cameraText: {
    color: COLORS.white,
    fontSize: 22,
    fontWeight: 'bold',
  },
  cameraSubtext: {
    color: COLORS.white,
    fontSize: 16,
    marginTop: 10,
  },
  controlsContainer: {
    height: 100,
    backgroundColor: COLORS.black,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 30,
  },
  backButton: {
    padding: 10,
  },
  backButtonText: {
    color: COLORS.white,
    fontSize: 16,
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
  flipButtonText: {
    color: COLORS.white,
    fontSize: 16,
  },
});

export default CameraScreen;