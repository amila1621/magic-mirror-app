import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  FlatList,
  Dimensions,
  SafeAreaView,
  StatusBar,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DeviceEventEmitter } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../utils/ThemeContext';
import { LIGHT_THEME, COLORS } from '../../constants/colors';
import { SCREENS } from '../../constants/routes';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

const PAGES = [
  {
    key: 'welcome',
    icon: 'shimmer',
    iconColor: LIGHT_THEME.gold,
    bg: LIGHT_THEME.deep,
    titleKey: 'onboarding.page1Title',
    subtitleKey: 'onboarding.page1Subtitle',
    steps: null,
  },
  {
    key: 'howItWorks',
    icon: 'magic-staff',
    iconColor: LIGHT_THEME.primary,
    bg: '#F9F5F7',
    titleKey: 'onboarding.page2Title',
    subtitleKey: null,
    steps: [
      { icon: 'camera-outline', labelKey: 'onboarding.page2Step1', color: LIGHT_THEME.accent },
      { icon: 'robot-outline', labelKey: 'onboarding.page2Step2', color: LIGHT_THEME.primary },
      { icon: 'chart-bar', labelKey: 'onboarding.page2Step3', color: LIGHT_THEME.gold },
    ],
  },
  {
    key: 'privacy',
    icon: 'shield-check',
    iconColor: '#52C97A',
    bg: '#163020',
    titleKey: 'onboarding.privacyTitle',
    subtitleKey: null,
    steps: [
      { icon: 'lock-outline', labelKey: 'onboarding.privacy1', color: '#52C97A' },
      { icon: 'hand-heart-outline', labelKey: 'onboarding.privacy2', color: '#52C97A' },
      { icon: 'delete-circle-outline', labelKey: 'onboarding.privacy3', color: '#52C97A' },
    ],
    privacyLink: true,
  },
  {
    key: 'firstLook',
    icon: 'camera-plus-outline',
    iconColor: '#fff',
    bg: LIGHT_THEME.accent,
    titleKey: 'onboarding.page3Title',
    subtitleKey: 'onboarding.page3Body',
    steps: null,
  },
];

const OnboardingScreen = ({ navigation }) => {
  const { t } = useTranslation();
  const { isDarkMode } = useTheme();
  const flatListRef = useRef(null);
  const [currentPage, setCurrentPage] = useState(0);

  const complete = async () => {
    await AsyncStorage.setItem('has_seen_onboarding', 'true');
    DeviceEventEmitter.emit('onboarding_complete');
  };

  const skip = async () => {
    await AsyncStorage.setItem('has_seen_onboarding', 'true');
    DeviceEventEmitter.emit('onboarding_complete');
  };

  const goNext = () => {
    if (currentPage < PAGES.length - 1) {
      flatListRef.current?.scrollToIndex({ index: currentPage + 1, animated: true });
    } else {
      complete();
    }
  };

  const onViewableItemsChanged = useRef(({ viewableItems }) => {
    if (viewableItems.length > 0) {
      setCurrentPage(viewableItems[0].index ?? 0);
    }
  }).current;

  const renderPage = ({ item, index }) => {
    const isDark = item.bg === LIGHT_THEME.deep || item.bg === LIGHT_THEME.accent || item.bg === '#163020';
    const textColor = isDark ? '#FFFFFF' : LIGHT_THEME.deep;
    const subColor = isDark ? 'rgba(255,255,255,0.70)' : COLORS.muted;
    const isLast = index === PAGES.length - 1;

    return (
      <View style={[styles.page, { width: SCREEN_WIDTH, backgroundColor: item.bg }]}>
        <View style={styles.pageInner}>
          {/* Icon */}
          <View style={[styles.iconCircle, { backgroundColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.06)' }]}>
            <MaterialCommunityIcons name={item.icon} size={36} color={item.iconColor} />
          </View>

          {/* Title */}
          <Text style={[styles.pageTitle, { color: textColor }]}>{t(item.titleKey)}</Text>

          {/* Subtitle or Steps */}
          {item.subtitleKey && (
            <Text style={[styles.pageSubtitle, { color: subColor }]}>{t(item.subtitleKey)}</Text>
          )}
          {item.steps && (
            <View style={styles.stepsContainer}>
              {item.steps.map((step, i) => (
                <View key={i} style={styles.stepRow}>
                  <View style={[styles.stepIconWrap, { backgroundColor: step.color + '20' }]}>
                    <MaterialCommunityIcons name={step.icon} size={20} color={step.color} />
                  </View>
                  <Text style={[styles.stepLabel, { color: textColor }]}>{t(step.labelKey)}</Text>
                </View>
              ))}
            </View>
          )}

          {/* Privacy policy link on privacy page */}
          {item.privacyLink && (
            <TouchableOpacity
              style={styles.privacyLinkRow}
              onPress={() => navigation.push(SCREENS.PRIVACY_POLICY)}
              activeOpacity={0.7}
            >
              <Text style={styles.privacyLinkText}>{t('onboarding.privacyLink')}</Text>
              <MaterialCommunityIcons name="chevron-right" size={16} color="rgba(255,255,255,0.45)" />
            </TouchableOpacity>
          )}

          {/* CTA button on last page */}
          {isLast && (
            <TouchableOpacity style={styles.lastCta} onPress={complete} activeOpacity={0.85}>
              <MaterialCommunityIcons name="camera-plus-outline" size={18} color={LIGHT_THEME.accent} style={{ marginRight: 8 }} />
              <Text style={styles.lastCtaText}>{t('onboarding.ctaButton')}</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  const currentPageData = PAGES[currentPage];
  const isDarkPage = currentPageData.bg === LIGHT_THEME.deep || currentPageData.bg === LIGHT_THEME.accent;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: currentPageData.bg }]}>
      <StatusBar
        barStyle={isDarkPage ? 'light-content' : 'dark-content'}
        backgroundColor={currentPageData.bg}
      />

      {/* Skip button */}
      <TouchableOpacity style={styles.skipBtn} onPress={skip} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
        <Text style={[styles.skipText, { color: isDarkPage ? 'rgba(255,255,255,0.6)' : COLORS.muted }]}>
          {t('onboarding.skip')}
        </Text>
      </TouchableOpacity>

      {/* Pages */}
      <FlatList
        ref={flatListRef}
        data={PAGES}
        renderItem={renderPage}
        keyExtractor={(item) => item.key}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={{ viewAreaCoveragePercentThreshold: 50 }}
        style={{ flex: 1 }}
      />

      {/* Bottom controls */}
      <View style={styles.bottomBar}>
        {/* Dot indicators */}
        <View style={styles.dotsRow}>
          {PAGES.map((_, i) => (
            <View
              key={i}
              style={[
                styles.dot,
                {
                  backgroundColor: i === currentPage
                    ? (isDarkPage ? '#FFFFFF' : LIGHT_THEME.accent)
                    : (isDarkPage ? 'rgba(255,255,255,0.30)' : COLORS.border),
                  width: i === currentPage ? 20 : 8,
                },
              ]}
            />
          ))}
        </View>

        {/* Next button (hidden on last page — CTA is inline) */}
        {currentPage < PAGES.length - 1 && (
          <TouchableOpacity style={[styles.nextBtn, { backgroundColor: isDarkPage ? 'rgba(255,255,255,0.15)' : LIGHT_THEME.accent }]} onPress={goNext} activeOpacity={0.85}>
            <MaterialCommunityIcons name="arrow-right" size={22} color={isDarkPage ? '#FFFFFF' : '#FFFFFF'} />
          </TouchableOpacity>
        )}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  skipBtn: {
    position: 'absolute',
    top: 54,
    right: 24,
    zIndex: 10,
  },
  skipText: {
    fontSize: 14,
    fontWeight: '500',
  },
  page: {
    flex: 1,
    justifyContent: 'center',
  },
  pageInner: {
    paddingHorizontal: 32,
    paddingTop: 80,
    paddingBottom: 40,
    flex: 1,
    justifyContent: 'center',
  },
  iconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 28,
  },
  pageTitle: {
    fontSize: 32,
    fontWeight: '300',
    lineHeight: 38,
    marginBottom: 16,
  },
  pageSubtitle: {
    fontSize: 16,
    lineHeight: 24,
    marginBottom: 32,
  },
  stepsContainer: {
    marginTop: 8,
    gap: 16,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  stepIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepLabel: {
    fontSize: 16,
    fontWeight: '500',
    flex: 1,
  },
  privacyLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 28,
    gap: 4,
  },
  privacyLinkText: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.50)',
    fontWeight: '500',
    textDecorationLine: 'underline',
  },
  lastCta: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingVertical: 16,
    paddingHorizontal: 24,
    marginTop: 32,
    alignSelf: 'flex-start',
  },
  lastCtaText: {
    color: LIGHT_THEME.accent,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 32,
    paddingBottom: 32,
    paddingTop: 16,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    height: 8,
    borderRadius: 4,
  },
  nextBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

export default OnboardingScreen;
