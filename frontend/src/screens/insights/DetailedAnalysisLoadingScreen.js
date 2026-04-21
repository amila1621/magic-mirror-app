import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, SafeAreaView } from 'react-native';
import { useTranslation } from 'react-i18next';
import * as FileSystem from 'expo-file-system';
import { COLORS } from '../../constants/colors';
import multiAIAnalysisApi from '../../api/multiAIAnalysisApi';
import { SCREENS } from '../../constants/routes';
import useWardrobeImageStore from '../../store/zustand/wardrobeImageStore';

const MESSAGES = [
  'Analyzing your outfit...',
  'Checking color theory...',
  'Comparing to 2026 trends...',
  'Writing your style story...',
  'Reviewing fit and proportion...',
  'Almost done...',
];

/**
 * DetailedAnalysisLoadingScreen
 * Shown while waiting for the Claude detailed analysis response (3–5s).
 * Automatically navigates to DetailedAnalysisScreen on success,
 * or passes the error back via navigation params.
 */
const DetailedAnalysisLoadingScreen = ({ navigation, route }) => {
  const { t } = useTranslation();
  const { imageUri, mmfashionContext, userContext } = route.params || {};
  const saveImages = useWardrobeImageStore(state => state.saveImages);
  const [msgIndex, setMsgIndex] = useState(0);
  const intervalRef = useRef(null);
  const didNavigate = useRef(false);

  useEffect(() => {
    // Rotate messages every 1.5s
    intervalRef.current = setInterval(() => {
      setMsgIndex(i => (i + 1) % MESSAGES.length);
    }, 1500);

    // Kick off the real API call
    runDetailedAnalysis();

    return () => clearInterval(intervalRef.current);
  }, []);

  const persistImageLocally = async (sourceUri, itemIds, ts) => {
    try {
      if (!sourceUri) return;
      const dir = `${FileSystem.documentDirectory}wardrobe/`;
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
      const dest = `${dir}${Date.now()}.jpg`;
      await FileSystem.copyAsync({ from: sourceUri, to: dest });
      saveImages(itemIds || [], dest, ts);
    } catch (e) {
      // Non-critical — wardrobe still shows color cards as fallback
    }
  };

  const runDetailedAnalysis = async () => {
    try {
      const res = await multiAIAnalysisApi.detailedAnalysis(
        imageUri,
        mmfashionContext,
        userContext || {}
      );
      if (didNavigate.current) return;
      didNavigate.current = true;
      clearInterval(intervalRef.current);

      const result = res?.data || res;
      const itemIds = result?.results?.wardrobe_item_ids || [];
      await persistImageLocally(imageUri, itemIds, Date.now());

      navigation.replace(SCREENS.DETAILED_ANALYSIS, {
        imageUri,
        mmfashionContext,
        result,
      });
    } catch (err) {
      if (didNavigate.current) return;
      didNavigate.current = true;
      clearInterval(intervalRef.current);

      navigation.replace(SCREENS.DETAILED_ANALYSIS, {
        imageUri,
        mmfashionContext,
        error: err,
      });
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ActivityIndicator size="large" color={COLORS.primary} style={styles.spinner} />
      <Text style={styles.message}>{MESSAGES[msgIndex]}</Text>
      <Text style={styles.subtext}>{t('analysis.detailed.loading')}</Text>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.background || '#FFFFFF', padding: 32 },
  spinner:   { marginBottom: 28 },
  message:   { fontSize: 18, fontWeight: '600', color: COLORS.text?.primary || '#333333', textAlign: 'center', marginBottom: 10 },
  subtext:   { fontSize: 13, color: COLORS.text?.secondary || '#757575' },
});

export default DetailedAnalysisLoadingScreen;
