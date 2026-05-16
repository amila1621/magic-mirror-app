import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, SafeAreaView, TouchableOpacity, Animated } from 'react-native';
import { useTranslation } from 'react-i18next';
import * as FileSystem from 'expo-file-system';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { COLORS } from '../../constants/colors';
import multiAIAnalysisApi from '../../api/multiAIAnalysisApi';
import { SCREENS } from '../../constants/routes';
import useWardrobeImageStore from '../../store/zustand/wardrobeImageStore';
import { sanitizeError } from '../../utils/errorUtils';
import ThinkIcon from '../../components/icons/ThinkIcon';
import fashionTipsApi from '../../api/fashionTipsApi';

const FALLBACK_MESSAGES = [
  'Analyzing your outfit...',
  'Checking color theory...',
  'Comparing to 2026 trends...',
  'Writing your style story...',
  'Reviewing fit and proportion...',
  'Almost done...',
];

const DetailedAnalysisLoadingScreen = ({ navigation, route }) => {
  const { t } = useTranslation();
  const { imageUri, mmfashionContext, userContext } = route.params || {};
  const saveImages = useWardrobeImageStore(state => state.saveImages);

  const [tips, setTips] = useState([]);
  const [tipsReady, setTipsReady] = useState(false);
  const [msgIndex, setMsgIndex] = useState(0);

  const pulseAnim = useRef(new Animated.Value(1)).current;
  const fadeAnim = useRef(new Animated.Value(1)).current;
  const analysisAbortRef = useRef(null);
  const didNavigate = useRef(false);

  const displayMessages = tips.length > 0 ? tips : FALLBACK_MESSAGES;

  // Fetch fashion tips from backend, fall back to hardcoded messages
  useEffect(() => {
    const tipsController = new AbortController();
    (async () => {
      try {
        const fetched = await fashionTipsApi.getRandomTips('loading', 6, {
          signal: tipsController.signal,
        });
        if (fetched.length > 0 && !tipsController.signal.aborted) {
          setTips(fetched);
        }
      } catch (_) {
        // Fall through to FALLBACK_MESSAGES
      } finally {
        if (!tipsController.signal.aborted) {
          setTipsReady(true);
        }
      }
    })();
    return () => tipsController.abort();
  }, []);

  // Gentle pulse on the cat icon
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.08, duration: 1400, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 1400, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulseAnim]);

  // Fade-out → change text → fade-in every 4s
  useEffect(() => {
    if (!tipsReady || displayMessages.length === 0) return;
    const interval = setInterval(() => {
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start(() => {
        setMsgIndex(i => (i + 1) % displayMessages.length);
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 300,
          useNativeDriver: true,
        }).start();
      });
    }, 4000);
    return () => clearInterval(interval);
  }, [tipsReady, displayMessages.length, fadeAnim]);

  // Reset message index when display messages change (tips loaded)
  useEffect(() => {
    setMsgIndex(0);
  }, [displayMessages]);

  // Kick off the analysis immediately — tips are just loading-screen entertainment
  useEffect(() => {
    const timer = setTimeout(() => runDetailedAnalysis(), 400);
    return () => clearTimeout(timer);
  }, []);

  const persistImageLocally = async (sourceUri, itemIds, ts) => {
    try {
      if (!sourceUri) return;
      const dir = `${FileSystem.documentDirectory}wardrobe/`;
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
      const dest = `${dir}${ts}.jpg`;
      await FileSystem.copyAsync({ from: sourceUri, to: dest });
      saveImages(itemIds || [], dest, ts);
    } catch (_) {
      // Non-critical — wardrobe still shows color cards as fallback
    }
  };

  const runDetailedAnalysis = async () => {
    const controller = new AbortController();
    analysisAbortRef.current = controller;

    try {
      const res = await multiAIAnalysisApi.detailedAnalysis(
        imageUri,
        mmfashionContext,
        userContext || {},
        { signal: controller.signal }
      );
      if (didNavigate.current) return;
      didNavigate.current = true;

      const result = res?.data || res;
      const itemIds = result?.results?.wardrobe_item_ids || [];
      await persistImageLocally(imageUri, itemIds, Date.now());

      navigation.replace(SCREENS.DETAILED_ANALYSIS, {
        imageUri,
        mmfashionContext,
        result,
      });
    } catch (err) {
      // Aborted by user — cancel handler already navigating
      if (err?.name === 'CanceledError' || err?.name === 'AbortError') return;
      if (didNavigate.current) return;
      didNavigate.current = true;

      navigation.replace(SCREENS.DETAILED_ANALYSIS, {
        imageUri,
        mmfashionContext,
        error: sanitizeError(err),
      });
    }
  };

  const handleCancel = () => {
    if (analysisAbortRef.current) {
      analysisAbortRef.current.abort();
    }
    if (navigation.canGoBack()) {
      navigation.goBack();
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        <Animated.View style={{ transform: [{ scale: pulseAnim }] }}>
          <ThinkIcon size={90} />
        </Animated.View>
        {tipsReady && (
          <Animated.Text style={[styles.message, { opacity: fadeAnim }]}>
            {displayMessages[msgIndex]}
          </Animated.Text>
        )}
        <Text style={styles.subtext}>{t('analysis.detailed.loading')}</Text>
      </View>

      <TouchableOpacity style={styles.cancelButton} onPress={handleCancel}>
        <MaterialCommunityIcons name="close" size={20} color={COLORS.text?.secondary || '#757575'} />
        <Text style={styles.cancelText}>{t('analysis.detailed.cancel')}</Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.background || '#FFFFFF',
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  message: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.text?.primary || '#333333',
    textAlign: 'center',
    marginTop: 28,
    marginBottom: 10,
  },
  subtext: {
    fontSize: 13,
    color: COLORS.text?.secondary || '#757575',
  },
  cancelButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: 24,
    marginBottom: 40,
    borderRadius: 12,
    backgroundColor: COLORS.surface || '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.border || '#F0E8F0',
  },
  cancelText: {
    fontSize: 15,
    fontWeight: '500',
    color: COLORS.text?.secondary || '#757575',
    marginLeft: 8,
  },
});

export default DetailedAnalysisLoadingScreen;
