// Camera view component for Fashion Insight App
import React, { useRef, useState, useEffect } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  TouchableOpacity, 
  Alert,
  Platform 
} from 'react-native';
import { Camera } from 'expo-camera';
import { useIsFocused } from '@react-navigation/native';
import { NEUTRAL, PRIMARY, SEMANTIC, withOpacity } from '../../constants/colors';
import { TEXT_STYLE } from '../../constants/typography';
import { CAMERA_SETTINGS } from '../../constants/config';
import Button from '../common/Button';
import Loading from '../common/Loading';

/**
 * Camera view component for capturing outfit photos
 * 
 * @param {object} props - Component props
 * @param {function} props.onCapture - Function called with the captured image
 * @param {function} props.onClose - Function called when camera is closed
 * @param {string} props.mode - Camera mode: 'outfit' or 'item'
 */
const CameraView = ({
  onCapture,
  onClose,
  mode = 'outfit',
}) => {
  // Camera reference
  const cameraRef = useRef(null);
  
  // State
  const [hasPermission, setHasPermission] = useState(null);
  const [cameraType, setCameraType] = useState(Camera.Constants.Type.back);
  const [flashMode, setFlashMode] = useState(Camera.Constants.FlashMode.auto);
  const [isCapturing, setIsCapturing] = useState(false);
  
  // Screen focus detection (for camera activation/deactivation)
  const isFocused = useIsFocused();
  
  // Request camera permission on mount
  useEffect(() => {
    (async () => {
      const { status } = await Camera.requestCameraPermissionsAsync();
      setHasPermission(status === 'granted');
      
      if (status !== 'granted') {
        Alert.alert(
          'Camera Permission Required',
          'Please enable camera access in your device settings to analyze outfits.',
          [{ text: 'OK', onPress: onClose }]
        );
      }
    })();
  }, []);
  
  // Toggle between front and back camera
  const handleCameraFlip = () => {
    setCameraType(
      cameraType === Camera.Constants.Type.back
        ? Camera.Constants.Type.front
        : Camera.Constants.Type.back
    );
  };
  
  // Cycle through flash modes
  const handleFlashToggle = () => {
    const flashModes = [
      Camera.Constants.FlashMode.auto,
      Camera.Constants.FlashMode.on,
      Camera.Constants.FlashMode.off,
    ];
    
    const currentIndex = flashModes.indexOf(flashMode);
    const nextIndex = (currentIndex + 1) % flashModes.length;
    setFlashMode(flashModes[nextIndex]);
  };
  
  // Get flash mode icon/label
  const getFlashModeLabel = () => {
    switch (flashMode) {
      case Camera.Constants.FlashMode.on:
        return 'On';
      case Camera.Constants.FlashMode.off:
        return 'Off';
      default:
        return 'Auto';
    }
  };
  
  // Capture a photo
  const handleCapture = async () => {
    if (cameraRef.current && !isCapturing) {
      try {
        setIsCapturing(true);
        
        const photo = await cameraRef.current.takePictureAsync({
          quality: CAMERA_SETTINGS.IMAGE_QUALITY,
          skipProcessing: false,
          base64: false,
          exif: false,
        });
        
        // Pass the captured photo to parent component
        if (onCapture) {
          onCapture(photo);
        }
        
      } catch (error) {
        console.error('Error capturing photo:', error);
        Alert.alert('Error', 'Failed to capture photo. Please try again.');
      } finally {
        setIsCapturing(false);
      }
    }
  };
  
  // Render camera guide overlay based on mode
  const renderGuideOverlay = () => {
    return (
      <View style={styles.guideOverlay}>
        <View style={[
          styles.guideBox,
          mode === 'outfit' ? styles.outfitGuide : styles.itemGuide
        ]}>
          {mode === 'outfit' && (
            <Text style={styles.guideText}>
              Position your full outfit in the frame
            </Text>
          )}
          
          {mode === 'item' && (
            <Text style={styles.guideText}>
              Center the clothing item in the frame
            </Text>
          )}
        </View>
      </View>
    );
  };
  
  // Handle different permission states
  if (hasPermission === null) {
    return <Loading text="Accessing camera..." />;
  }
  
  if (hasPermission === false) {
    return (
      <View style={styles.permissionContainer}>
        <Text style={styles.permissionText}>
          Camera access is required to analyze your outfits.
        </Text>
        <Button
          text="Go Back"
          onPress={onClose}
          style={styles.permissionButton}
        />
      </View>
    );
  }
  
  return (
    <View style={styles.container}>
      {isFocused && (
        <Camera
          ref={cameraRef}
          style={styles.camera}
          type={cameraType}
          flashMode={flashMode}
          ratio={CAMERA_SETTINGS.ASPECT_RATIO}
          autoFocus={CAMERA_SETTINGS.AUTO_FOCUS ? Camera.Constants.AutoFocus.on : Camera.Constants.AutoFocus.off}
        >
          {/* Render the guide overlay */}
          {renderGuideOverlay()}
          
          {/* Camera controls */}
          <View style={styles.controlsContainer}>
            <View style={styles.topControls}>
              {/* Close button */}
              <TouchableOpacity
                style={styles.controlButton}
                onPress={onClose}
              >
                <Text style={styles.controlIcon}>✕</Text>
              </TouchableOpacity>
              
              {/* Flash toggle */}
              <TouchableOpacity
                style={styles.controlButton}
                onPress={handleFlashToggle}
              >
                <Text style={styles.controlIcon}>⚡</Text>
                <Text style={styles.controlLabel}>{getFlashModeLabel()}</Text>
              </TouchableOpacity>
            </View>
            
            <View style={styles.bottomControls}>
              {/* Camera flip button */}
              <TouchableOpacity
                style={styles.flipButton}
                onPress={handleCameraFlip}
              >
                <Text style={styles.flipIcon}>🔄</Text>
              </TouchableOpacity>
              
              {/* Capture button */}
              <TouchableOpacity
                style={styles.captureButton}
                onPress={handleCapture}
                disabled={isCapturing}
              >
                <View style={styles.captureButtonInner} />
              </TouchableOpacity>
              
              {/* Placeholder for symmetry */}
              <View style={styles.flipButton} />
            </View>
          </View>
        </Camera>
      )}
      
      {/* Loading overlay when capturing */}
      {isCapturing && (
        <Loading 
          overlay 
          transparent
          text="Capturing photo..."
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: NEUTRAL.DARKEST,
  },
  camera: {
    flex: 1,
    justifyContent: 'space-between',
  },
  guideOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
  },
  guideBox: {
    borderWidth: 2,
    borderColor: PRIMARY.MAIN,
    borderRadius: 12,
    backgroundColor: 'transparent',
    justifyContent: 'flex-end',
    alignItems: 'center',
    padding: 16,
  },
  outfitGuide: {
    width: '80%',
    height: '80%',
  },
  itemGuide: {
    width: '70%',
    height: '50%',
  },
  guideText: {
    ...TEXT_STYLE.BODY,
    color: NEUTRAL.LIGHTEST,
    backgroundColor: withOpacity(NEUTRAL.DARKEST, 0.7),
    padding: 8,
    borderRadius: 8,
    textAlign: 'center',
  },
  controlsContainer: {
    padding: 16,
    justifyContent: 'space-between',
    height: '100%',
  },
  topControls: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  bottomControls: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  controlButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: withOpacity(NEUTRAL.DARKEST, 0.6),
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlIcon: {
    color: NEUTRAL.LIGHTEST,
    fontSize: 16,
  },
  controlLabel: {
    ...TEXT_STYLE.CAPTION,
    color: NEUTRAL.LIGHTEST,
    fontSize: 10,
  },
  flipButton: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: withOpacity(NEUTRAL.DARKEST, 0.6),
    alignItems: 'center',
    justifyContent: 'center',
  },
  flipIcon: {
    color: NEUTRAL.LIGHTEST,
    fontSize: 18,
  },
  captureButton: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: withOpacity(NEUTRAL.LIGHTEST, 0.3),
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: NEUTRAL.LIGHTEST,
  },
  captureButtonInner: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: NEUTRAL.LIGHTEST,
  },
  permissionContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: NEUTRAL.LIGHTEST,
  },
  permissionText: {
    ...TEXT_STYLE.BODY,
    textAlign: 'center',
    marginBottom: 24,
    color: NEUTRAL.DARKER,
  },
  permissionButton: {
    width: 200,
  },
});

export default CameraView;