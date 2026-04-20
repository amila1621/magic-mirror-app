import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, SafeAreaView } from 'react-native';
import { useTranslation } from 'react-i18next';
import { COLORS } from '../../constants/colors';
import multiAIAnalysisApi from '../../api/multiAIAnalysisApi';
import { SCREENS } from '../../constants/routes';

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

      navigation.replace(SCREENS.DETAILED_ANALYSIS, {
        imageUri,
        result: res?.data || res,
      });
    } catch (err) {
      if (didNavigate.current) return;
      didNavigate.current = true;
      clearInterval(intervalRef.current);

      navigation.replace(SCREENS.DETAILED_ANALYSIS, {
        imageUri,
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
