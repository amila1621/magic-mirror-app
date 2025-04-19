// Camera Screen for Fashion Insight App
import React, { useState, useEffect } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  TouchableOpacity, 
  Alert,
  BackHandler
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSelector } from 'react-redux';
import { useIsFocused } from '@react-navigation/native';
import { NEUTRAL, PRIMARY } from '../../constants/colors';
import { TEXT_STYLE } from '../../constants/typography';
import useCamera from '../../hooks/useCamera';
import CameraView from '../../components/camera/CameraView';
import Button from '../../components/common/Button';

/**
 * Camera screen component
 * Allows users to capture photos of their outfits for analysis
 */
const CameraScreen = ({ navigation }) => {
  // Hooks
  const isFocused = useIsFocused();
  const { 
    hasPermission, 
    requestCameraPermission, 
    handleCaptureSuccess, 
    cameraMode, 
    changeCameraMode 
  } = useCamera();
  
  // Redux
  const { user } = useSelector(state => state.auth);
  const isPremium = user?.subscription?.tier === 'PREMIUM';
  const { usageStats } = user || {};
  const hasReachedLimit = usageStats?.hasReachedDailyLimit || false;
  
  // Handle camera permission request on mount
  useEffect(() => {
    requestCameraPermission();
  }, []);
  
  // Handle back button press
  useEffect(() => {
    const backHandler = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        if (isFocused) {
          handleClose();
          return true;
        }
        return false;
      }
    );
    
    return () => backHandler.remove();
  }, [isFocused]);
  
  // Show upgrade prompt for free users who have reached their limit
  useEffect(() => {
    if (isFocused && !isPremium && hasReachedLimit) {
      Alert.alert(
        'Daily Limit Reached',
        'You\'ve reached your free daily outfit analysis limit. Upgrade to Premium for unlimited analyses.',
        [
          { text: 'Maybe Later', style: 'cancel' },
          { 
            text: 'Upgrade', 
            onPress: () => {
              navigation.navigate('Profile', {
                screen: 'Subscription'
              });
            }
          }
        ]
      );
    }
  }, [isFocused, isPremium, hasReachedLimit]);
  
  // Handle photo capture
  const handleCapture = (photo) => {
    // Store the captured photo and navigate to confirmation screen
    handleCaptureSuccess(photo);
    navigation.navigate('PhotoConfirm', { photo });
  };
  
  // Handle camera close
  const handleClose = () => {
    navigation.goBack();
  };
  
  // Toggle between outfit and item modes
  const toggleCameraMode = () => {
    changeCameraMode(cameraMode === 'outfit' ? 'item' : 'outfit');
  };
  
  // Render camera permission request view
  const renderPermissionRequest = () => {
    return (
      <View style={styles.permissionContainer}>
        <Text style={styles.permissionTitle}>
          Camera Access Needed
        </Text>
        <Text style={styles.permissionText}>
          We need camera access to analyze your outfits. Please grant permission to continue.
        </Text>
        <Button
          text="Grant Permission"
          onPress={requestCameraPermission}
          style={styles.permissionButton}
        />
        <TouchableOpacity onPress={handleClose} style={styles.cancelButton}>
          <Text style={styles.cancelText}>Cancel</Text>
        </TouchableOpacity>
      </View>
    );
  };
  
  // Render camera limit reached view (for free users)
  const renderLimitReached = () => {
    return (
      <View style={styles.limitContainer}>
        <Text style={styles.limitTitle}>
          Daily Limit Reached
        </Text>
        <Text style={styles.limitText}>
          You've used all your free outfit analyses for today. Upgrade to Premium for unlimited analyses.
        </Text>
        <Button
          text="Upgrade to Premium"
          variant="premium"
          onPress={() => {
            navigation.navigate('Profile', {
              screen: 'Subscription'
            });
          }}
          style={styles.limitButton}
        />
        <TouchableOpacity onPress={handleClose} style={styles.cancelButton}>
          <Text style={styles.cancelText}>Maybe Later</Text>
        </TouchableOpacity>
      </View>
    );
  };
  
  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.container}>
        {/* Handle different states */}
        {!hasPermission ? (
          renderPermissionRequest()
        ) : !isPremium && hasReachedLimit ? (
          renderLimitReached()
        ) : (
          <CameraView
            onCapture={handleCapture}
            onClose={handleClose}
            mode={cameraMode}
          />
        )}
        
        {/* Mode toggle */}
        {hasPermission && !(hasReachedLimit && !isPremium) && (
          <TouchableOpacity 
            style={styles.modeToggle}
            onPress={toggleCameraMode}
          >
            <Text style={styles.modeToggleText}>
              {cameraMode === 'outfit' ? 'Outfit Mode' : 'Item Mode'}
            </Text>
          </TouchableOpacity>
        )}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: NEUTRAL.DARKEST,
  },
  container: {
    flex: 1,
  },
  permissionContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: NEUTRAL.LIGHTEST,
    padding: 24,
  },
  permissionTitle: {
    ...TEXT_STYLE.TITLE,
    color: NEUTRAL.DARKEST,
    marginBottom: 16,
    textAlign: 'center',
  },
  permissionText: {
    ...TEXT_STYLE.BODY,
    color: NEUTRAL.DARK,
    textAlign: 'center',
    marginBottom: 24,
  },
  permissionButton: {
    width: '80%',
    marginBottom: 16,
  },
  limitContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: NEUTRAL.LIGHTEST,
    padding: 24,
  },
  limitTitle: {
    ...TEXT_STYLE.TITLE,
    color: NEUTRAL.DARKEST,
    marginBottom: 16,
    textAlign: 'center',
  },
  limitText: {
    ...TEXT_STYLE.BODY,
    color: NEUTRAL.DARK,
    textAlign: 'center',
    marginBottom: 24,
  },
  limitButton: {
    width: '80%',
    marginBottom: 16,
  },
  cancelButton: {
    padding: 8,
  },
  cancelText: {
    ...TEXT_STYLE.BUTTON,
    color: NEUTRAL.DARK,
  },
  modeToggle: {
    position: 'absolute',
    top: 16,
    left: 16,
    backgroundColor: withOpacity(NEUTRAL.DARKEST, 0.7),
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  modeToggleText: {
    ...TEXT_STYLE.CAPTION,
    color: NEUTRAL.LIGHTEST,
  },
});

export default CameraScreen;