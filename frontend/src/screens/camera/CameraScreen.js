import React, { useState, useRef, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ActivityIndicator, Animated } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { useTranslation } from 'react-i18next';
import { COLORS } from '../../constants/colors';
import { SCREENS } from '../../constants/routes';
import { useTheme } from '../../utils/ThemeContext';

import { CameraIcon, FlipCameraIcon, TimerIcon, BackIcon, ImageIcon, ShieldIcon } from '../../utils/Icons';
import { useFocusEffect } from '@react-navigation/native';
import {
  ACCESSIBILITY_LABELS,
  ACCESSIBILITY_HINTS,
  ACCESSIBILITY_ROLES,
  announceForAccessibility
} from '../../utils/accessibility';

const TIMER_OPTIONS = [0, 3, 5, 10]; // 0 = off

const CameraScreen = ({ navigation }) => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState('front');
  const [isCapturing, setIsCapturing] = useState(false);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [timerOption, setTimerOption] = useState(0);      // selected seconds (0 = off)
  const [countdown, setCountdown] = useState(null);       // active countdown value
  const cameraRef = useRef(null);
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const countdownScaleAnim = useRef(new Animated.Value(1)).current;
  const countdownIntervalRef = useRef(null);

  useFocusEffect(
    React.useCallback(() => {
      let isActive = true;
      setIsCameraActive(false);
      const timer = setTimeout(() => {
        if (isActive) setIsCameraActive(true);
      }, 500);
      return () => {
        isActive = false;
        clearTimeout(timer);
        cancelCountdown();
        setIsCameraActive(false);
      };
    }, [])
  );

  useEffect(() => {
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 600,
      useNativeDriver: true,
    }).start();
  }, [fadeAnim]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', () => {
      cancelCountdown();
      setIsCameraActive(false);
    });
    return unsubscribe;
  }, [navigation]);

  const cancelCountdown = () => {
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    setCountdown(null);
    setIsCapturing(false);
  };

  const cycleTimer = () => {
    if (countdown !== null) return; // don't change while counting
    setTimerOption(prev => {
      const idx = TIMER_OPTIONS.indexOf(prev);
      return TIMER_OPTIONS[(idx + 1) % TIMER_OPTIONS.length];
    });
  };

  const animateCountdownPulse = () => {
    countdownScaleAnim.setValue(1.4);
    Animated.spring(countdownScaleAnim, {
      toValue: 1,
      friction: 4,
      useNativeDriver: true,
    }).start();
  };

  const takePicture = async () => {
    if (isCapturing || !cameraRef.current) return;

    if (timerOption === 0) {
      // No timer — capture immediately
      await capturePhoto();
      return;
    }

    // Start countdown
    setIsCapturing(true);
    setCountdown(timerOption);
    animateCountdownPulse();

    let remaining = timerOption;
    countdownIntervalRef.current = setInterval(async () => {
      remaining -= 1;
      if (remaining <= 0) {
        clearInterval(countdownIntervalRef.current);
        countdownIntervalRef.current = null;
        setCountdown(0);
        await capturePhoto();
      } else {
        setCountdown(remaining);
        animateCountdownPulse();
      }
    }, 1000);
  };

  const capturePhoto = async () => {
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.8 });
      setCountdown(null);
      setIsCapturing(false);
      navigation.navigate(SCREENS.PHOTO_PREVIEW, {
        photoUri: photo.uri,
        timestamp: new Date().toISOString(),
        source: 'camera',
      });
    } catch (error) {
      console.log('Error taking picture:', error);
      setCountdown(null);
      setIsCapturing(false);
      Alert.alert(t('common.error'), t('camera.permissions.takePictureFailed'));
    }
  };

  const pickImageFromGallery = async () => {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(t('common.error'), t('camera.permissions.galleryPermissionDenied'));
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: 'images',
        allowsEditing: false,
        quality: 0.8,
      });
      if (!result.canceled && result.assets && result.assets.length > 0) {
        navigation.navigate(SCREENS.PHOTO_PREVIEW, {
          photoUri: result.assets[0].uri,
          timestamp: new Date().toISOString(),
          source: 'gallery',
        });
      }
    } catch (error) {
      console.log('Error picking image:', error);
      Alert.alert(t('common.error'), t('camera.permissions.galleryPickFailed'));
    }
  };

  const toggleCameraFacing = () => {
    setFacing(current => current === 'back' ? 'front' : 'back');
  };

  if (!permission) {
    return (
      <Animated.View style={[styles.permissionContainer, { opacity: fadeAnim, backgroundColor: theme.background }]}>
        <View style={styles.permissionIconContainer}>
          <CameraIcon size={50} color={theme.primary} />
          <ActivityIndicator style={styles.permissionLoading} size="large" color={theme.primary} />
        </View>
        <Text style={styles.permissionTitle}>{t('camera.permissions.initializingTitle')}</Text>
        <Text style={styles.permissionText}>{t('camera.permissions.initializingText')}</Text>
        <TouchableOpacity style={styles.cancelButton} onPress={() => navigation.goBack()}>
          <Text style={styles.cancelButtonText}>{t('common.cancel')}</Text>
        </TouchableOpacity>
      </Animated.View>
    );
  }

  if (!permission.granted) {
    return (
      <Animated.View style={[styles.permissionContainer, { opacity: fadeAnim, backgroundColor: theme.background }]}>
        <View style={styles.permissionIconContainer}>
          <ShieldIcon size={50} color={theme.primary} />
        </View>
        <Text style={styles.permissionTitle}>{t('camera.permissions.accessRequiredTitle')}</Text>
        <Text style={styles.permissionText}>
          {t('camera.permissions.accessRequiredText')}
        </Text>
        <Text style={styles.permissionSubText}>
          {t('camera.permissions.privacyNote')}
        </Text>
        <TouchableOpacity style={[styles.permissionButton, { backgroundColor: theme.primary }]} onPress={requestPermission}>
          <Text style={styles.permissionButtonText}>{t('camera.permissions.allowButton')}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.cancelButton} onPress={() => navigation.goBack()}>
          <Text style={styles.cancelButtonText}>{t('common.cancel')}</Text>
        </TouchableOpacity>
      </Animated.View>
    );
  }

  return (
    <View style={styles.container}>
      {isCameraActive && (
        <CameraView
          ref={cameraRef}
          style={styles.camera}
          facing={facing}
          ratio="16:9"
          active={true}
        />
      )}

      {/* Countdown overlay */}
      {countdown !== null && (
        <View style={styles.countdownOverlay}>
          <Animated.Text
            style={[styles.countdownText, { transform: [{ scale: countdownScaleAnim }] }]}
          >
            {countdown === 0 ? '📸' : countdown}
          </Animated.Text>
          <TouchableOpacity style={styles.cancelCountdownBtn} onPress={cancelCountdown}>
            <Text style={styles.cancelCountdownText}>{t('common.cancel')}</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Timer selector — top left */}
      <TouchableOpacity
        style={styles.timerButton}
        onPress={cycleTimer}
        disabled={countdown !== null}
        accessibilityLabel={timerOption === 0 ? 'Timer off' : `Timer set to ${timerOption} seconds`}
        accessibilityHint="Tap to cycle through timer options: off, 3s, 5s, 10s"
        accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
      >
        {timerOption === 0 ? (
          <TimerIcon size={24} color={theme.white} />
        ) : (
          <Text style={[styles.timerButtonText, styles.timerButtonTextActive]}>{`${timerOption}s`}</Text>
        )}
      </TouchableOpacity>

      {/* Flip button — top right */}
      <TouchableOpacity
        style={styles.flipButton}
        onPress={toggleCameraFacing}
        disabled={countdown !== null}
        accessibilityLabel={`Switch to ${facing === 'back' ? 'front' : 'back'} camera`}
        accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
      >
        <FlipCameraIcon size={24} color={theme.white} />
      </TouchableOpacity>

      {/* Bottom controls */}
      <View style={styles.controlsContainer}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => { cancelCountdown(); navigation.goBack(); }}
          accessibilityLabel={ACCESSIBILITY_LABELS.BACK_BUTTON}
          accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
        >
          <BackIcon size={24} color={theme.white} />
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.captureButton, (isCapturing && countdown === null) && styles.disabledButton]}
          onPress={takePicture}
          disabled={isCapturing && countdown === null}
          accessibilityLabel={timerOption > 0 ? `Take photo with ${timerOption} second timer` : ACCESSIBILITY_LABELS.TAKE_PHOTO}
          accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
        >
          <View style={styles.captureButtonInner} />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.galleryButton}
          onPress={pickImageFromGallery}
          disabled={countdown !== null}
          accessibilityLabel={ACCESSIBILITY_LABELS.UPLOAD_PHOTO}
          accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
        >
          <ImageIcon size={24} color={theme.white} />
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
  camera: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  // ── Countdown overlay ──────────────────────────────────────────────
  countdownOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.35)',
    zIndex: 20,
  },
  countdownText: {
    fontSize: 120,
    fontWeight: '800',
    color: '#FFFFFF',
    textShadowColor: 'rgba(0,0,0,0.5)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 8,
  },
  cancelCountdownBtn: {
    marginTop: 32,
    paddingVertical: 10,
    paddingHorizontal: 28,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.6)',
    borderRadius: 8,
  },
  cancelCountdownText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 2.5,
  },
  // ── Timer button ───────────────────────────────────────────────────
  timerButton: {
    position: 'absolute',
    top: 70,
    left: 20,
    backgroundColor: 'rgba(0,0,0,0.5)',
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.25)',
    borderRadius: 12,
  },
  timerButtonText: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  timerButtonTextActive: {
    color: '#B87EA8',
  },
  // ── Flip button ────────────────────────────────────────────────────
  flipButton: {
    position: 'absolute',
    top: 70,
    right: 20,
    backgroundColor: 'rgba(0,0,0,0.5)',
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.25)',
    borderRadius: 12,
  },
  // ── Bottom controls ────────────────────────────────────────────────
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
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.8)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  captureButtonInner: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#FFFFFF',
  },
  disabledButton: {
    opacity: 0.5,
  },
  galleryButton: {
    padding: 10,
  },
  // ── Permission screens ─────────────────────────────────────────────
  permissionContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  permissionIconContainer: {
    width: 100,
    height: 100,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 30,
  },
  permissionLoading: {
    position: 'absolute',
    top: 0, left: 0, right: 0, bottom: 0,
  },
  permissionTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '300',
    letterSpacing: 3,
    textAlign: 'center',
    marginBottom: 16,
  },
  permissionText: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 12,
    lineHeight: 22,
  },
  permissionSubText: {
    color: 'rgba(255, 255, 255, 0.5)',
    fontSize: 11,
    letterSpacing: 0.3,
    textAlign: 'center',
    marginBottom: 30,
    lineHeight: 18,
  },
  permissionButton: {
    marginBottom: 12,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 12,
    width: '100%',
    alignItems: 'center',
  },
  permissionButtonText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 2.5,
    textAlign: 'center',
  },
  cancelButton: {
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.4)',
    backgroundColor: 'transparent',
    width: '100%',
    alignItems: 'center',
  },
  cancelButtonText: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 2.5,
    textAlign: 'center',
  },
});

export default CameraScreen;
