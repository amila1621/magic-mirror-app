import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  Image,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { AppHeader } from '../../components/common';
import { useTheme } from '../../utils/ThemeContext';
import { makeEditorialStyles } from '../../design-system/editorial';
import { SCREENS } from '../../constants/routes';
import useQuotaStore from '../../store/zustand/quotaStore';
import MultiAIAnalysisApi from '../../api/multiAIAnalysisApi';
import userApi from '../../api/userApi';
import Logger from '../../utils/logger';

// Route params: { garmentUri?, garmentSource: 'search'|'wardrobe'|'gallery', category?, garmentPhotoType?,
//                 segmentationFree? (true for coats and other bulky garments) }
// Privacy: the result exists only as a file in the app cache and is deleted when
// the user leaves this screen, unless they choose Save or Share.

const deleteQuietly = (uri) => {
  if (uri) FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
};

const pickFromLibrary = async () => {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: 'images', allowsEditing: false, quality: 0.9 });
  return !result.canceled && result.assets?.length ? result.assets[0].uri : null;
};

const takePhoto = async () => {
  const { status } = await ImagePicker.requestCameraPermissionsAsync();
  if (status !== 'granted') return null;
  const result = await ImagePicker.launchCameraAsync({ mediaTypes: 'images', quality: 0.9 });
  return !result.canceled && result.assets?.length ? result.assets[0].uri : null;
};

const VirtualTryOnScreen = ({ navigation, route }) => {
  const { t } = useTranslation();
  const { theme, isDarkMode } = useTheme();
  const E = makeEditorialStyles(theme, isDarkMode);
  const params = route.params || {};

  const isPremium = useQuotaStore((s) => s.subscriptionTier === 'premium');
  const tryOnQuota = useQuotaStore((s) => s.quotas?.virtual_tryon);

  const [consent, setConsent] = useState(null); // null = loading, false = needed, true = given
  const [savingConsent, setSavingConsent] = useState(false);
  const [personUri, setPersonUri] = useState(null);
  const [garmentUri, setGarmentUri] = useState(params.garmentUri || null);
  const [running, setRunning] = useState(false);
  const [resultUri, setResultUri] = useState(null);
  const [quotaRemaining, setQuotaRemaining] = useState(null);

  // Track temp files so they are cleaned up on exit
  const resultRef = useRef(null);
  useEffect(() => () => {
    deleteQuietly(resultRef.current);
    if (params.garmentSource === 'search') deleteQuietly(params.garmentUri);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let cancelled = false;
    userApi.getProfile()
      .then((res) => { if (!cancelled) setConsent(!!res.data?.privacy_settings?.tryon_consent); })
      .catch(() => { if (!cancelled) setConsent(false); });
    return () => { cancelled = true; };
  }, []);

  const acceptConsent = async () => {
    setSavingConsent(true);
    try {
      await userApi.acceptTryOnConsent();
      setConsent(true);
    } catch (e) {
      Alert.alert(t('common.error'), t('virtualTryOn.errors.generic'));
    } finally {
      setSavingConsent(false);
    }
  };

  const choosePhoto = (setter) => {
    Alert.alert(t('virtualTryOn.choosePhoto'), undefined, [
      { text: t('virtualTryOn.takePhoto'), onPress: async () => { const uri = await takePhoto(); if (uri) setter(uri); } },
      { text: t('virtualTryOn.fromGallery'), onPress: async () => { const uri = await pickFromLibrary(); if (uri) setter(uri); } },
      { text: t('common.cancel'), style: 'cancel' },
    ]);
  };

  const showError = (code) => {
    if (code === 'premium_required') {
      navigation.navigate(SCREENS.SUBSCRIPTION);
      return;
    }
    if (code === 'consent_required') {
      setConsent(false);
      return;
    }
    const known = ['quota_exceeded', 'tryon_bad_input', 'tryon_unavailable', 'tryon_timeout', 'network_error'];
    Alert.alert(t('virtualTryOn.title'), t(`virtualTryOn.errors.${known.includes(code) ? code : 'generic'}`));
  };

  const runTryOn = async () => {
    if (!personUri || !garmentUri) return;
    setRunning(true);
    try {
      const { resultImage, quotaRemaining: remaining } = await MultiAIAnalysisApi.virtualTryOn(personUri, garmentUri, {
        category: params.category,
        garmentPhotoType: params.garmentPhotoType,
        segmentationFree: params.segmentationFree === true,
      });
      if (!resultImage) throw Object.assign(new Error('empty result'), { code: 'tryon_failed' });
      const fileUri = `${FileSystem.cacheDirectory}tryon-${Date.now()}.jpg`;
      await FileSystem.writeAsStringAsync(fileUri, resultImage.split(',').pop(), {
        encoding: FileSystem.EncodingType.Base64,
      });
      deleteQuietly(resultRef.current);
      resultRef.current = fileUri;
      setResultUri(fileUri);
      setQuotaRemaining(remaining);
    } catch (e) {
      Logger.error('Try-on failed:', e.code);
      showError(e.code);
    } finally {
      setRunning(false);
    }
  };

  const saveResult = async () => {
    const { status } = await MediaLibrary.requestPermissionsAsync();
    if (status !== 'granted') return;
    await MediaLibrary.saveToLibraryAsync(resultUri);
    Alert.alert(t('virtualTryOn.saved'));
  };

  const shareResult = async () => {
    if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(resultUri, { mimeType: 'image/jpeg' });
  };

  const tryAnother = useCallback(() => {
    deleteQuietly(resultRef.current);
    resultRef.current = null;
    setResultUri(null);
  }, []);

  const header = (
    <AppHeader title={t('virtualTryOn.title')} onBackPress={() => navigation.goBack()} />
  );

  // ── Not Premium ──────────────────────────────────────────────
  if (!isPremium) {
    return (
      <View style={E.container}>
        {header}
        <View style={[E.center, styles.padded]}>
          <MaterialCommunityIcons name="hanger" size={48} color={theme.primary} />
          <Text style={[E.heading, styles.centerText]}>{t('virtualTryOn.premiumTitle')}</Text>
          <Text style={[E.body, styles.centerText]}>{t('virtualTryOn.premiumBody')}</Text>
          <TouchableOpacity style={[E.btnFilled, styles.fullBtn]} onPress={() => navigation.navigate(SCREENS.SUBSCRIPTION)}>
            <Text style={E.btnText}>{t('virtualTryOn.upgrade')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // ── Loading consent state ────────────────────────────────────
  if (consent === null) {
    return (
      <View style={E.container}>
        {header}
        <View style={E.center}><ActivityIndicator color={theme.primary} /></View>
      </View>
    );
  }

  // ── Consent ──────────────────────────────────────────────────
  if (!consent) {
    const points = t('virtualTryOn.consent.points', { returnObjects: true });
    return (
      <View style={E.container}>
        {header}
        <ScrollView contentContainerStyle={styles.padded}>
          <MaterialCommunityIcons name="shield-account-outline" size={40} color={theme.primary} />
          <Text style={[E.heading, styles.spaced]}>{t('virtualTryOn.consent.title')}</Text>
          <Text style={[E.body, styles.spaced]}>{t('virtualTryOn.consent.intro')}</Text>
          {Array.isArray(points) && points.map((point, i) => (
            <Text key={i} style={[E.body, styles.bullet]}>{'• '}{point}</Text>
          ))}
          <TouchableOpacity onPress={() => navigation.navigate(SCREENS.PRIVACY_POLICY)}>
            <Text style={[E.body, styles.link, { color: theme.primary }]}>{t('virtualTryOn.consent.policyLink')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[E.btnFilled, styles.fullBtn]} onPress={acceptConsent} disabled={savingConsent}>
            {savingConsent
              ? <ActivityIndicator color={theme.white} />
              : <Text style={E.btnText}>{t('virtualTryOn.consent.agree')}</Text>}
          </TouchableOpacity>
          <TouchableOpacity style={[E.btnGhost, styles.fullBtn]} onPress={() => navigation.goBack()}>
            <Text style={E.btnTextPrimary}>{t('virtualTryOn.consent.decline')}</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
    );
  }

  // ── Result ───────────────────────────────────────────────────
  if (resultUri) {
    return (
      <View style={E.container}>
        {header}
        <ScrollView contentContainerStyle={styles.padded}>
          <Image source={{ uri: resultUri }} style={styles.result} resizeMode="contain" />
          {quotaRemaining != null && (
            <Text style={[E.caption, styles.centerText]}>{t('virtualTryOn.remaining', { count: quotaRemaining })}</Text>
          )}
          <TouchableOpacity style={[E.btnFilled, styles.fullBtn]} onPress={saveResult}>
            <Text style={E.btnText}>{t('virtualTryOn.save')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[E.btnOutlinePrimary, styles.fullBtn]} onPress={shareResult}>
            <Text style={E.btnTextPrimary}>{t('virtualTryOn.share')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[E.btnGhost, styles.fullBtn]} onPress={tryAnother}>
            <Text style={E.btnTextPrimary}>{t('virtualTryOn.tryAnother')}</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
    );
  }

  // ── Pick photos ──────────────────────────────────────────────
  const slot = (label, hint, uri, onPress) => (
    <TouchableOpacity
      style={[styles.slot, { borderColor: theme.primary, backgroundColor: theme.surface }]}
      onPress={onPress}
      disabled={running}
    >
      {uri
        ? <Image source={{ uri }} style={styles.slotImage} resizeMode="cover" />
        : <MaterialCommunityIcons name="image-plus" size={32} color={theme.primary} />}
      <Text style={[E.label, styles.slotLabel]}>{label}</Text>
      {!uri && <Text style={[E.caption, styles.centerText]}>{hint}</Text>}
    </TouchableOpacity>
  );

  const remaining = tryOnQuota ? Math.max(0, tryOnQuota.limit - tryOnQuota.used) : null;

  return (
    <View style={E.container}>
      {header}
      <ScrollView contentContainerStyle={styles.padded}>
        <Text style={[E.body, styles.spaced]}>{t('virtualTryOn.intro')}</Text>
        <View style={styles.slots}>
          {slot(t('virtualTryOn.yourPhoto'), t('virtualTryOn.yourPhotoHint'), personUri, () => choosePhoto(setPersonUri))}
          {slot(t('virtualTryOn.garment'), t('virtualTryOn.garmentHint'), garmentUri, () => choosePhoto(setGarmentUri))}
        </View>
        <TouchableOpacity
          style={[E.btnFilled, styles.fullBtn, (!personUri || !garmentUri || running) && styles.disabled]}
          onPress={runTryOn}
          disabled={!personUri || !garmentUri || running}
        >
          {running
            ? <ActivityIndicator color={theme.white} />
            : <Text style={E.btnText}>{t('virtualTryOn.run')}</Text>}
        </TouchableOpacity>
        {running && <Text style={[E.caption, styles.centerText]}>{t('virtualTryOn.running')}</Text>}
        {!running && remaining != null && (
          <Text style={[E.caption, styles.centerText]}>{t('virtualTryOn.remaining', { count: remaining })}</Text>
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  padded: { padding: 20, paddingBottom: 48 },
  spaced: { marginTop: 12, marginBottom: 12 },
  centerText: { textAlign: 'center', marginTop: 8 },
  bullet: { marginBottom: 8, marginLeft: 4 },
  link: { marginTop: 8, marginBottom: 24, textDecorationLine: 'underline' },
  fullBtn: { marginTop: 12, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', minHeight: 52 },
  disabled: { opacity: 0.5 },
  slots: { flexDirection: 'row', gap: 12, marginVertical: 12 },
  slot: {
    flex: 1,
    aspectRatio: 3 / 4,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
    overflow: 'hidden',
  },
  slotImage: { ...StyleSheet.absoluteFillObject },
  slotLabel: { marginTop: 8, textAlign: 'center' },
  result: { width: '100%', aspectRatio: 2 / 3, borderRadius: 12, marginBottom: 8 },
});

export default VirtualTryOnScreen;
