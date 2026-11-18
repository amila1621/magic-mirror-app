import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  FlatList,
  StatusBar,
  ActivityIndicator,
  Dimensions,
  RefreshControl,
  Image,
  Animated,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Svg, { Circle } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LIGHT_THEME, COLORS } from '../constants/colors';
import { STYLE_ACCENT_BY_KEY } from '../constants/styleAccents';
import { SCREENS } from '../constants/routes';
import { useTheme } from '../utils/ThemeContext';
import { useAuthStore } from '../store/zustand';
import { useFocusEffect } from '@react-navigation/native';
import { CameraIcon } from '../utils/Icons';
import { fetchStyleInspiration } from '../services/unsplashService';
import outfitApi from '../api/outfitApi';
import apiClient from '../api/apiClient';
import OptimizedImage from '../components/OptimizedImage';
import OptimizedFlatList from '../components/OptimizedFlatList';
import { useMemoizedCallback, prefetchImages } from '../utils/memoization';
import { useAccessibility } from '../hooks/useAccessibility';
import Logger from '../utils/logger';
import StreakBadge from '../components/common/StreakBadge';
import MilestoneCelebration from '../components/common/MilestoneCelebration';
import { makeEditorialStyles } from '../design-system/editorial';
import WardrobeMissionCard from '../components/wardrobe/WardrobeMissionCard';
import { getLevelFromScore, getScoreTagline } from '../utils/styleLevel';
import { getTrendIcon, getTrendColor } from '../utils/trendUtils';
import { formatRelativeDay } from '../utils/dateFormatter';

// Style inspiration keys — titles are resolved via t() inside the component
const STYLE_INSPIRATION_KEYS = [
  { id: '1',  key: 'minimalist' },
  { id: '2',  key: 'bohemian' },
  { id: '3',  key: 'streetwear' },
  { id: '4',  key: 'classic' },
  { id: '5',  key: 'preppy' },
  { id: '6',  key: 'vintage' },
  { id: '7',  key: 'athleisure' },
  { id: '8',  key: 'casualChic' },
  { id: '9',  key: 'glam' },
  { id: '10', key: 'edgy' },
];

const LOCALE_STYLE_KEYS = {
  zh: [
    { id: '11', key: 'hanfu' },
    { id: '12', key: 'shanghaiChic' },
    { id: '13', key: 'chinaStreet' },
    { id: '14', key: 'guochao' },
  ],
  ja: [
    { id: '11', key: 'harajuku' },
    { id: '12', key: 'moriGirl' },
    { id: '13', key: 'shibuya' },
    { id: '14', key: 'wabisabi' },
  ],
  ko: [
    { id: '11', key: 'kStreet' },
    { id: '12', key: 'hanbokModern' },
    { id: '13', key: 'kpop' },
    { id: '14', key: 'seoulChic' },
  ],
  fr: [
    { id: '11', key: 'parisian' },
    { id: '12', key: 'hauteCouture' },
  ],
  es: [
    { id: '11', key: 'latinVibes' },
    { id: '12', key: 'iberianChic' },
  ],
  fi: [
    { id: '11', key: 'nordic' },
    { id: '12', key: 'scandinavian' },
  ],
};

const COLOR_TRENDS = [
  { id: '1', name: 'Mauve',    color: LIGHT_THEME.primary },
  { id: '2', name: 'Gold',     color: LIGHT_THEME.gold },
  { id: '3', name: 'Burgundy', color: LIGHT_THEME.accent },
  { id: '4', name: 'Plum',     color: LIGHT_THEME.deep },
  { id: '5', name: 'Ivory',    color: LIGHT_THEME.text.tertiary },
];

const STYLE_CATEGORY_KEYS = ['minimalist', 'bohemian', 'streetwear', 'classic', 'preppy',
                             'vintage', 'athleisure', 'casualChic', 'glam', 'edgy'];

// Palette for outfit cards when no photo is available
const OUTFIT_PALETTE = ['#B87EA8', '#7B2D42', '#3A2E4A', '#C9A870', '#9A6890', '#5A4E6A', '#C4607A'];


const OutfitThumbnailCard = React.memo(({ item, onPress }) => {
  const [imgError, setImgError] = useState(false);
  const { theme, isDarkMode } = useTheme();
  const accentColor = OUTFIT_PALETTE[Math.abs(parseInt(String(item.id)) || 0) % OUTFIT_PALETTE.length];
  const showPhoto = !!item.thumbnail_url && !imgError;

  return (
    <TouchableOpacity style={[thumbStyles.card, { backgroundColor: theme.surface }]} onPress={onPress} activeOpacity={0.85}>
      {/* Image / colour fill */}
      <View style={[thumbStyles.visual, { backgroundColor: accentColor }]}>
        {showPhoto && (
          <Image
            source={{ uri: item.thumbnail_url }}
            style={StyleSheet.absoluteFillObject}
            resizeMode="cover"
            onError={() => setImgError(true)}
          />
        )}
        {!showPhoto && (
          <View style={thumbStyles.noPhotoInner}>
            <Text style={thumbStyles.noPhotoEmoji}>👗</Text>
            <Text style={thumbStyles.noPhotoLabel} numberOfLines={2}>{item.style || item.title}</Text>
          </View>
        )}
        {/* Gradient-like bottom scrim */}
        <View style={thumbStyles.scrim} />
        {/* Score badge */}
        <View style={[thumbStyles.scoreBadge, { backgroundColor: isDarkMode ? 'rgba(28,20,40,0.92)' : 'rgba(255,255,255,0.92)' }]}>
          <Text style={[thumbStyles.scoreText, { color: theme.text.primary }]}>{item.matchScore}%</Text>
        </View>
        {/* Saved indicator */}
        {item.isSaved && <View style={thumbStyles.savedDot} />}
      </View>
      {/* Text row */}
      <View style={thumbStyles.textRow}>
        <Text style={[thumbStyles.cardTitle, { color: theme.text.primary }]} numberOfLines={1}>{item.title}</Text>
        {item.style && item.style !== item.title && (
          <Text style={[thumbStyles.cardStyle, { color: theme.text.secondary }]} numberOfLines={1}>{item.style}</Text>
        )}
      </View>
    </TouchableOpacity>
  );
});

const thumbStyles = StyleSheet.create({
  card: {
    width: 165,
    marginRight: 12,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.10)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  visual: {
    width: '100%',
    height: 190,
    justifyContent: 'center',
    alignItems: 'center',
  },
  noPhotoInner: {
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  noPhotoEmoji: {
    fontSize: 36,
    marginBottom: 8,
  },
  noPhotoLabel: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.3,
    color: '#fff',
    textAlign: 'center',
    opacity: 0.9,
    textTransform: 'uppercase',
  },
  scrim: {
    ...StyleSheet.absoluteFillObject,
    top: '55%',
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  scoreBadge: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  scoreText: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.3,
    color: COLORS.deep,
  },
  savedDot: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.primary,
  },
  textRow: {
    padding: 10,
  },
  cardTitle: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.3,
    color: '#1a1a1a',
    textTransform: 'uppercase',
  },
  cardStyle: {
    fontSize: 12,
    color: '#757575',
    marginTop: 2,
    letterSpacing: 0.3,
  },
});

const STYLE_FALLBACK_COLOR = '#B87EA8';

const StyleInspirationCard = React.memo(({ item, onPress }) => {
  const [imgError, setImgError] = useState(false);
  const accentColor = STYLE_ACCENT_BY_KEY[item.key] || STYLE_FALLBACK_COLOR;
  const showPhoto = !!item.image_url && !imgError;

  return (
    <TouchableOpacity style={inspStyles.card} onPress={onPress} activeOpacity={0.8}>
      <View style={[inspStyles.visual, { backgroundColor: accentColor }]}>
        {showPhoto && (
          <Image
            source={{ uri: item.image_url }}
            style={StyleSheet.absoluteFillObject}
            resizeMode="cover"
            onError={() => setImgError(true)}
          />
        )}
        {/* Bottom scrim always present so text is readable */}
        <View style={inspStyles.scrim} />
        <View style={inspStyles.labelRow}>
          <Text style={inspStyles.title} numberOfLines={2}>{item.title}</Text>
          {item.user && (
            <Text style={inspStyles.credit} numberOfLines={1}>Photo by {item.user}</Text>
          )}
        </View>
      </View>
    </TouchableOpacity>
  );
});

const inspStyles = StyleSheet.create({
  card: {
    width: '48%',
    height: 200,
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 12,
  },
  visual: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  scrim: {
    ...StyleSheet.absoluteFillObject,
    top: '40%',
    backgroundColor: 'rgba(0,0,0,0.42)',
  },
  labelRow: {
    padding: 12,
  },
  title: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.3,
    color: '#fff',
    textTransform: 'uppercase',
  },
  credit: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.65)',
    marginTop: 3,
    letterSpacing: 0.3,
  },
});

// ── Score Ring ────────────────────────────────────────────────────────────────
const RING_STROKE = 5;

const ScoreRing = React.memo(({ score, size = 108 }) => {
  const radius = (size - RING_STROKE * 2) / 2;
  const circumference = 2 * Math.PI * radius;
  const pct = Math.max(0, Math.min(10, score)) / 10;
  const offset = circumference * (1 - pct);
  const cx = size / 2;
  const cy = size / 2;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={cx} cy={cy} r={radius} stroke="rgba(28,20,40,0.08)" strokeWidth={RING_STROKE} fill="none" />
        <Circle
          cx={cx} cy={cy} r={radius}
          stroke={COLORS.gold} strokeWidth={RING_STROKE} fill="none"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          rotation={-90}
          origin={`${cx}, ${cy}`}
        />
      </Svg>
      <Text style={[ringStyles.num, size < 90 && { fontSize: 20, lineHeight: 24 }]}>{score}</Text>
      <Text style={[ringStyles.denom, size < 90 && { fontSize: 9 }]}>/10</Text>
    </View>
  );
});

const ringStyles = StyleSheet.create({
  num: {
    fontSize: 28,
    fontWeight: '600',
    color: COLORS.gold,
    letterSpacing: 0.3,
    lineHeight: 32,
  },
  denom: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.muted,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
});
// ─────────────────────────────────────────────────────────────────────────────

const bsStyles = StyleSheet.create({
  wrapper: {
    marginHorizontal: 20,
    marginBottom: 20,
  },
  // Premium banner — burgundy
  premiumBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    padding: 14,
    backgroundColor: COLORS.accent,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  // Privacy banner — ivory surface with hairline border
  privacyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    padding: 14,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.10)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  bannerIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.18)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  bannerBody: {
    flex: 1,
  },
  bannerEyebrow: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    color: COLORS.white,
    textTransform: 'uppercase',
    marginBottom: 2,
    opacity: 0.85,
  },
  premiumTitle: {
    fontSize: 16,
    fontWeight: '500',
    color: COLORS.white,
    letterSpacing: 0.3,
  },
  privacyTitle: {
    fontSize: 16,
    fontWeight: '500',
    color: COLORS.deep,
    letterSpacing: 0.3,
  },
  premiumCta: {
    backgroundColor: COLORS.white,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
    marginRight: 8,
  },
  premiumCtaText: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    color: COLORS.accent,
    textTransform: 'uppercase',
  },
  privacyCta: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginRight: 4,
  },
  privacyCtaText: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    color: COLORS.primary,
    textTransform: 'uppercase',
  },
  dismissBtn: {
    width: 28,
    height: 28,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

const PREMIUM_BANNER_KEY = 'premium_banner_dismissals';

const PRIVACY_BANNER_KEY = 'privacy_banner_dismissals';

const GetStartedBanner = React.memo(({ onPress, horizontalPadding }) => (
  <TouchableOpacity
    onPress={onPress}
    activeOpacity={0.88}
    style={[gsBannerStyles.card, { marginHorizontal: horizontalPadding }]}
  >
    <View style={gsBannerStyles.topRow}>
      <MaterialCommunityIcons name="shimmer" size={22} color={LIGHT_THEME.gold} />
      <Text style={gsBannerStyles.eyebrow}>WELCOME TO MAGIC MIRROR</Text>
    </View>
    <Text style={gsBannerStyles.title}>Discover your{'\n'}Style be Confident</Text>
    <Text style={gsBannerStyles.sub}>
      Take a photo of your outfit and get AI feedback in seconds — colour, fit, style score.
    </Text>
    <View style={gsBannerStyles.cta}>
      <MaterialCommunityIcons name="camera-plus-outline" size={16} color="#fff" style={{ marginRight: 8 }} />
      <Text style={gsBannerStyles.ctaText}>ANALYSE MY FIRST OUTFIT</Text>
    </View>
  </TouchableOpacity>
));

const gsBannerStyles = StyleSheet.create({
  card: {
    backgroundColor: LIGHT_THEME.deep,
    borderRadius: 16,
    padding: 24,
    marginVertical: 12,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
    gap: 8,
  },
  eyebrow: {
    color: LIGHT_THEME.gold,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  title: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '500',
    lineHeight: 34,
    marginBottom: 12,
  },
  sub: {
    color: 'rgba(255,255,255,0.65)',
    fontSize: 16,
    lineHeight: 24,
    marginBottom: 20,
  },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: LIGHT_THEME.accent,
    borderRadius: 10,
    paddingVertical: 13,
    paddingHorizontal: 20,
    alignSelf: 'flex-start',
  },
  ctaText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1,
  },
});

const SmartBanner = ({ isPremium, onNavigate }) => {
  const { theme } = useTheme();
  const [dismissCount, setDismissCount] = useState(null);
  const [privacyDismissed, setPrivacyDismissed] = useState(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    Promise.all([
      AsyncStorage.getItem(PREMIUM_BANNER_KEY).then(v => parseInt(v || '0', 10)),
      AsyncStorage.getItem(PRIVACY_BANNER_KEY).then(v => parseInt(v || '0', 10)),
    ])
      .then(([p, pv]) => { setDismissCount(p); setPrivacyDismissed(pv); })
      .catch(() => { setDismissCount(0); setPrivacyDismissed(0); });
  }, []);

  if (dismissed || dismissCount === null) return null;

  const handleDismissPremium = async () => {
    const next = dismissCount + 1;
    setDismissCount(next);
    await AsyncStorage.setItem(PREMIUM_BANNER_KEY, String(next));
  };

  const handleDismissPrivacy = async () => {
    const next = (privacyDismissed || 0) + 1;
    setDismissed(true);
    await AsyncStorage.setItem(PRIVACY_BANNER_KEY, String(next));
  };

  // Premium upgrade banner — only for non-premium users, up to 3 times
  if (!isPremium && dismissCount < 3) {
    return (
      <View style={bsStyles.wrapper}>
        <View style={bsStyles.premiumBanner}>
          <View style={bsStyles.bannerIconWrap}>
            <MaterialCommunityIcons name="crown-outline" size={22} color={COLORS.gold} />
          </View>
          <View style={bsStyles.bannerBody}>
            <Text style={bsStyles.bannerEyebrow}>Mirror Pro</Text>
            <Text style={bsStyles.premiumTitle}>Unlock unlimited analyses</Text>
          </View>
          <TouchableOpacity style={bsStyles.premiumCta} onPress={() => onNavigate(SCREENS.SUBSCRIPTION)}>
            <Text style={bsStyles.premiumCtaText}>Upgrade</Text>
          </TouchableOpacity>
          <TouchableOpacity style={bsStyles.dismissBtn} onPress={handleDismissPremium} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <MaterialCommunityIcons name="close" size={16} color={COLORS.white} />
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // Privacy banner — shown for everyone (premium + non-premium after 3 upgrade dismissals)
  // Has its own separate dismissal counter
  if ((privacyDismissed || 0) >= 5) return null; // hide after 5 dismissals
  return (
    <View style={bsStyles.wrapper}>
      <View style={[bsStyles.privacyBanner, { backgroundColor: theme.surface }]}>
        <View style={[bsStyles.bannerIconWrap, { backgroundColor: theme.primaryPale }]}>
          <MaterialCommunityIcons name="shield-lock-outline" size={22} color={theme.primary} />
        </View>
        <View style={bsStyles.bannerBody}>
          <Text style={[bsStyles.bannerEyebrow, { color: theme.primary }]}>Privacy</Text>
          <Text style={[bsStyles.privacyTitle, { color: theme.text.primary }]}>Your photos stay on your device</Text>
        </View>
        <TouchableOpacity style={bsStyles.privacyCta} onPress={() => onNavigate(SCREENS.PRIVACY_POLICY)}>
          <Text style={[bsStyles.privacyCtaText, { color: theme.primary }]}>Learn more</Text>
        </TouchableOpacity>
        <TouchableOpacity style={bsStyles.dismissBtn} onPress={handleDismissPrivacy} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <MaterialCommunityIcons name="close" size={16} color={theme.text.secondary} />
        </TouchableOpacity>
      </View>
    </View>
  );
};

const getGreetingKey = () => {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return 'home.greetingMorning';
  if (hour >= 12 && hour < 18) return 'home.greetingAfternoon';
  return 'home.greetingEvening';
};

const getGreetingLabel = () => {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return 'GOOD MORNING';
  if (hour >= 12 && hour < 18) return 'GOOD AFTERNOON';
  return 'GOOD EVENING';
};

const HomeScreen = ({ navigation }) => {
  const { t, i18n } = useTranslation();
  const [currentTip] = useState(() => {
    const tips = t('home.dailyTips', { returnObjects: true });
    return Array.isArray(tips) ? tips[Math.floor(Math.random() * tips.length)] : '';
  });

  const localeExtras = (LOCALE_STYLE_KEYS[i18n.language] || []).map(({ id, key }) => ({
    id,
    key,
    title: t(`home.styleCategories.${key}`),
    image_url: null,
  }));

  const STYLE_INSPIRATION = [
    ...STYLE_INSPIRATION_KEYS.map(({ id, key }) => ({
      id,
      key,
      title: t(`home.styleCategories.${key}`),
      image_url: null,
    })),
    ...localeExtras,
  ];

  const STYLE_CATEGORIES = STYLE_CATEGORY_KEYS.map(key => t(`home.styleCategories.${key}`));

  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const { user: profile, isLoggedIn } = useAuthStore();
  const token = useAuthStore((state) => state.token);
  const { theme, isDarkMode } = useTheme();
  const E = makeEditorialStyles(theme, isDarkMode);
  const { isReduceMotion } = useAccessibility();
  const insets = useSafeAreaInsets();
  
  // Debug: Check auth token state on mount
  useEffect(() => {
    const checkAuthState = async () => {
      Logger.log('\n🏠 === HOMESCREEN AUTH STATE CHECK ===');
      Logger.log('👤 isLoggedIn:', isLoggedIn);
      Logger.log('👤 user:', profile ? profile.email : 'null');
      Logger.auth(' Zustand token:', token ? `EXISTS (${token.substring(0, 20)}...)` : '❌ MISSING');
      
      try {
        const storedToken = await AsyncStorage.getItem('auth_token');
        const storedUser = await AsyncStorage.getItem('user_data');
        Logger.log('💾 AsyncStorage token:', storedToken ? `EXISTS (${storedToken.substring(0, 20)}...)` : '❌ MISSING');
        Logger.log('💾 AsyncStorage user:', storedUser ? 'EXISTS' : '❌ MISSING');
        
        if (isLoggedIn && !token && storedToken) {
          Logger.warn(' SYNC ISSUE: User logged in but token missing from Zustand!');
          Logger.warn(' This might cause 403 errors. Consider re-login.');
        }
      } catch (error) {
        Logger.error('❌ Error checking auth state:', error);
      }
      Logger.log('🏠 === END AUTH STATE CHECK ===\n');
    };
    
    checkAuthState();
  }, [isLoggedIn, profile, token]);
  
  // Get screen dimensions for responsive design
  const { width: screenWidth } = Dimensions.get('window');
  
  // Calculate responsive dimensions
  const getResponsiveDimensions = () => {
    const isTablet = screenWidth >= 768;
    const isLargePhone = screenWidth >= 414;
    
    return {
      // Action cards: smaller on phones, bigger on tablets
      actionCardWidth: isTablet ? '30%' : '32%',
      actionCardHeight: isTablet ? 160 : (isLargePhone ? 150 : 140),
      
      // Outfit cards: responsive width
      outfitCardWidth: isTablet ? 320 : (isLargePhone ? 300 : 280),
      outfitImageHeight: isTablet ? 200 : (isLargePhone ? 190 : 180),
      
      // Style cards: more responsive for different screens
      styleCardWidth: isTablet ? '48%' : '48%',
      styleImageHeight: isTablet ? 200 : (isLargePhone ? 180 : 160),
      
      // Typography scaling
      greetingFontSize: isTablet ? 28 : (isLargePhone ? 26 : 24),
      sectionTitleSize: isTablet ? 22 : (isLargePhone ? 21 : 20),
      quickActionTitleSize: isTablet ? 22 : (isLargePhone ? 21 : 20),
      
      // Spacing adjustments
      horizontalPadding: isTablet ? 32 : (isLargePhone ? 24 : 20),
      sectionSpacing: isTablet ? 32 : (isLargePhone ? 28 : 24)
    };
  };
  
  const responsiveDims = getResponsiveDimensions();
  const [styleInspirationData, setStyleInspirationData] = useState(STYLE_INSPIRATION.slice(0, 4)); // Initialize with fallback data
  const [styleInspirationPage, setStyleInspirationPage] = useState(1);
  const [loadingMoreStyles, setLoadingMoreStyles] = useState(true); // Start with loading true
  const [styleInspirationEndReached, setStyleInspirationEndReached] = useState(false);
  
  const [featuredOutfits, setFeaturedOutfits] = useState([]);
  const [savedOutfits, setSavedOutfits] = useState([]);
  const [loadingOutfits, setLoadingOutfits] = useState(true);
  const [loadingSaved, setLoadingSaved] = useState(true);
  const [outfitsError, setOutfitsError] = useState(null);
  const [savedOutfitsError, setSavedOutfitsError] = useState(null);
  const [styleScore, setStyleScore] = useState(null); // null = no score yet / loading
  const [styleDNA, setStyleDNA] = useState(undefined); // undefined = loading, null = no profile yet
  const ITEMS_PER_PAGE = 4;

  const fetchStyleScore = useCallback(async () => {
    try {
      const res = await apiClient.get('/user/style-score');
      setStyleScore(res.data || null);
    } catch {
      // fail silently — score card shows empty state
    }
  }, []);

  const fetchStyleDNA = useCallback(async () => {
    try {
      const res = await apiClient.get('/user/style-profile');
      setStyleDNA(res.data?.profile || null);
    } catch {
      setStyleDNA(null);
    }
  }, []);

  useEffect(() => {
    // Load initial data
    if (isLoggedIn) {
      fetchUserOutfits();
      fetchSavedOutfits();
      fetchStyleScore();
      fetchStyleDNA();
    } else {
      // Set empty state when not authenticated
      setFeaturedOutfits([]);
      setSavedOutfits([]);
      setLoadingOutfits(false);
      setLoadingSaved(false);
    }
    
    // Load style inspiration with immediate fallback if needed
    console.log('[HomeScreen] Starting to load style inspiration data...');
    loadStyleInspirationData(1).catch((err) => {
      console.error('[HomeScreen] Error in loadStyleInspirationData:', err);
      // Ensure we have at least some data to show
      if (STYLE_INSPIRATION.length > 0) {
        const fallbackData = STYLE_INSPIRATION.slice(0, ITEMS_PER_PAGE);
        console.log('[HomeScreen] Using fallback data, count:', fallbackData.length);
        setStyleInspirationData(fallbackData);
      }
    });
  }, [isLoggedIn]);

  // Fetch real user outfits from the API - using lookbook endpoint
  const fetchUserOutfits = async () => {
    try {
      setLoadingOutfits(true);
      setOutfitsError(null);
      
      // Use lookbook endpoint which returns recent outfits
      const response = await outfitApi.getLookbook();
      Logger.log('Featured Outfits from Lookbook API response:', response);
      
      // Process the lookbook API response - extract recent outfits
      let outfitsData = [];
      
      if (response && response.data) {
        // Lookbook returns {recent: [], favorites: []}
        if (response.data.recent && Array.isArray(response.data.recent)) {
          outfitsData = response.data.recent;
        }
        
        if (outfitsData.length > 0) {
          // Limit to 3 for featured section (already sorted by created_at desc)
          outfitsData = outfitsData.slice(0, 3);
          
          // Transform to match the UI format needed
          const formattedOutfits = outfitsData.map(outfit => {
            const imageUri = outfit.thumbnail_url || outfit.image_path || (outfit.image_url || '');
            return {
              id: outfit.id,
              title: outfit.title || 'My Outfit',
              description: outfit.analysis_summary || 'Outfit analysis',
              image: imageUri
                ? { uri: imageUri }
                : require('../assets/images/outfit-placeholder.png'),
              matchScore: outfit.match_score || Math.floor(Math.random() * 30) + 70,
              created_at: outfit.created_at
            };
          });
          
          setFeaturedOutfits(formattedOutfits);
        } else {
          // No outfits found
          setFeaturedOutfits([]);
        }
      } else {
        // Empty response
        setFeaturedOutfits([]);
      }
    } catch (error) {
      Logger.error('Error fetching featured outfits:', error);
      setOutfitsError('Failed to load your outfits.');
      setFeaturedOutfits([]);
    } finally {
      setLoadingOutfits(false);
    }
  };

  // Fetch saved outfits from the lookbook API
  const fetchSavedOutfits = async () => {
    Logger.log('Fetching saved outfits...');
    try {
      setLoadingSaved(true);
      setSavedOutfitsError(null);
      
      
      const response = await outfitApi.getLookbook();
      Logger.log('Lookbook API response:', response); // Debug logging
      
      // Process the API response - Handle different possible response structures
      if (response && response.data) {
        // getLookbook() returns { favorites: [...], recent: [...] }
        // favorites have is_favorite=true; recent is all outfits newest-first.
        // thumbnail_url is populated by getLookbook() from the device image cache.
        const favorites = response.data.favorites || [];
        const recent = response.data.recent || [];
        const favoriteIds = new Set(favorites.map(f => f.id));
        const recentFiltered = recent.filter(r => !favoriteIds.has(r.id));
        let savedData = [...favorites, ...recentFiltered];
        
        if (savedData && savedData.length > 0) {
          Logger.log('Processing saved outfits data:', savedData.length, 'items');
          
          // Sort by most recent first and limit to 3 for featured section
          savedData = savedData
            .sort((a, b) => new Date(b.created_at || Date.now()) - new Date(a.created_at || Date.now()))
            .slice(0, 3);
          
          // Transform to match the UI format needed
          const formattedSaved = savedData.map(outfit => {
            const insights = outfit.insights || {};
            const suggestionsList = Array.isArray(insights.suggestions) ? insights.suggestions : [];
            const firstSuggestion = suggestionsList[0];
            const descriptionText = typeof firstSuggestion === 'string'
              ? firstSuggestion
              : (firstSuggestion?.suggestion || firstSuggestion?.text || null);

            // insights.style may be an object {category, elements} — normalize to a string
            const styleLabel = typeof insights.style === 'string'
              ? insights.style
              : (insights.style?.category || null);

            return {
              id: outfit.id || `saved-${Math.random().toString(36).substr(2, 9)}`,
              title: styleLabel || outfit.title || 'Saved Outfit',
              style: styleLabel,
              description: descriptionText || outfit.analysis_summary || 'Saved for inspiration',
              thumbnail_url: outfit.thumbnail_url || null,
              matchScore: insights.overall_score
                ? Math.round(insights.overall_score * 10)
                : (outfit.match_score || Math.floor(Math.random() * 30) + 70),
              created_at: outfit.created_at || new Date().toISOString(),
              isSaved: true
            };
          });
          
          Logger.log('Setting saved outfits:', formattedSaved.length, 'items');
          setSavedOutfits(formattedSaved);
        } else {
          // No outfits found
          Logger.log('No saved outfits found in API response');
          setSavedOutfits([]);
        }
      } else {
        // Empty response
        Logger.log('Empty API response');
        setSavedOutfits([]);
      }
    } catch (error) {
      Logger.error('Error fetching saved outfits:', error);
      setSavedOutfitsError('Failed to load your saved outfits.');
      setSavedOutfits([]);
    } finally {
      setLoadingSaved(false);
    }
  };
  

  useEffect(() => {
    // Set loading to false when either both are done loading or after a timeout
    if (!loadingOutfits && !loadingSaved) {
      // Both done loading - immediately stop loading
      setIsLoading(false);
    } else {
      // Set a timeout to stop main loading after 3 seconds, even if other loading states are still active
      const timer = setTimeout(() => {
        setIsLoading(false);
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [loadingOutfits, loadingSaved]);

  // Function to load more style inspiration data when reaching end of list
  const loadMoreStylesOnScroll = () => {
    if (!loadingMoreStyles && !styleInspirationEndReached) {
      loadStyleInspirationData(styleInspirationPage + 1);
    }
  };

  // Pull-to-refresh function
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      // Reset page state
      setStyleInspirationPage(1);
      setStyleInspirationEndReached(false);
      
      // Refresh all data
      if (isLoggedIn) {
        await Promise.all([
          fetchSavedOutfits(),
          fetchStyleScore(),
          fetchStyleDNA(),
          loadStyleInspirationData(1, true),
        ]);
      } else {
        await loadStyleInspirationData(1, true); // Only refresh style inspiration when not authenticated
      }
    } catch (error) {
      Logger.error('Error refreshing data:', error);
    } finally {
      setRefreshing(false);
    }
  }, [isLoggedIn]);

  useEffect(() => {
    // Add scroll event listener to the main ScrollView
    const scrollViewRef = React.createRef();
    // We'll use a different approach instead of event listeners
  }, []);

  const loadStyleInspirationData = useMemoizedCallback(async (page, refresh = false) => {
    // Start loading state
    setLoadingMoreStyles(true);
    console.log('[loadStyleInspirationData] Called with page:', page, 'refresh:', refresh);
    
    try {
      // Match the StyleInspirationScreen approach for better results
      const gender = profile?.gender || 'male'; // Default to 'male' like StyleInspiration does
      const genderQuery = gender === 'female' ? 'women' : 'men';
      
      // Use the same query format as StyleInspiration which works
      const queryString = `${genderQuery} Fashion fashion`;
      
      console.log('[loadStyleInspirationData] Query string:', queryString);
      Logger.log("HomeScreen - Using query for style inspiration:", queryString);
      
      // Make the API call to Unsplash with gender-specific query
      console.log('[loadStyleInspirationData] Calling fetchStyleInspiration...');
      const response = await fetchStyleInspiration({
        query: queryString,
        page: page,
        perPage: ITEMS_PER_PAGE
      });
      
      console.log('[loadStyleInspirationData] API Response received:', response);
      Logger.log("HomeScreen - Unsplash API Response:", {
        resultsCount: response.results?.length,
        hasResults: !!response.results,
        firstResultUrl: response.results?.[0]?.urls?.regular
      });
      
      // Process the results into our app's format
      const newItems = response.results.map((item, index) => {
        const catIndex = (page - 1) * ITEMS_PER_PAGE + index % STYLE_CATEGORY_KEYS.length;
        const catKey = STYLE_CATEGORY_KEYS[catIndex % STYLE_CATEGORY_KEYS.length];
        return {
          id: item.id,
          key: catKey,
          title: STYLE_CATEGORIES[catIndex % STYLE_CATEGORIES.length],
          image_url: item.urls?.regular || null,
          user: item.user?.name || null,
          unsplashLink: item.links?.html || null,
        };
      });

      // Prefetch remote images for smoother scrolling
      const imageUrls = newItems.map(i => i.image_url).filter(Boolean);
      if (imageUrls.length > 0) prefetchImages(imageUrls, 3);
      
      // If no new items or we've reached the end of the data
      if (newItems.length === 0) {
        setStyleInspirationEndReached(true);
        setLoadingMoreStyles(false);
        return;
      }
      
      // Update state with new items
      if (page === 1 || refresh) {
        setStyleInspirationData(newItems);
      } else {
        setStyleInspirationData(prevData => [...prevData, ...newItems]);
      }
      
      setStyleInspirationPage(page);
      
    } catch (error) {
      console.error('[HomeScreen] FULL ERROR OBJECT:', error);
      console.error('[HomeScreen] Error message:', error.message);
      console.error('[HomeScreen] Error stack:', error.stack);
      console.error('[HomeScreen] Error response:', error.response);
      
      Logger.error('HomeScreen - Error fetching style inspiration:', {
        message: error.message,
        status: error.response?.status,
        errorData: error.response?.data
      });
      
      // Fallback to mock data in case of error
      Logger.log('HomeScreen - Using fallback mock data');
      const startIndex = (page - 1) * ITEMS_PER_PAGE;
      const endIndex = startIndex + ITEMS_PER_PAGE;
      const newItems = STYLE_INSPIRATION.slice(startIndex, endIndex);
      
      if (page === 1 || refresh) {
        setStyleInspirationData(newItems);
      } else {
        setStyleInspirationData(prevData => [...prevData, ...newItems]);
      }
      
      setStyleInspirationPage(page);
    } finally {
      setLoadingMoreStyles(false);
    }
  }, [profile?.gender, ITEMS_PER_PAGE]);

  const handleLoadMoreStyles = useCallback(() => {
    if (!loadingMoreStyles && !styleInspirationEndReached) {
      loadStyleInspirationData(styleInspirationPage + 1);
    }
  }, [loadingMoreStyles, styleInspirationEndReached, styleInspirationPage, loadStyleInspirationData]);

  // Enhanced outfit card renderer with optimization and memoization
  const renderOutfitCard = useMemoizedCallback(({ item }) => (
    <TouchableOpacity 
      style={[dynamicStyles.outfitCard, {
        width: responsiveDims.outfitCardWidth
      }]}
      onPress={() => navigation.navigate(SCREENS.OUTFIT_DETAILS, { outfitId: item.id })}
    >
      <OptimizedImage
        source={item.image}
        style={[styles.outfitImage, {
          height: responsiveDims.outfitImageHeight
        }]}
        resizeMode="cover"
        placeholder={require('../assets/images/placeholder-outfit.png')}
        showLoading={true}
      />
      {item.isSaved && (
        <View style={styles.savedBadge}>
          <Text style={styles.savedBadgeText}>Saved</Text>
        </View>
      )}
      <View style={styles.outfitDetails}>
        <Text style={dynamicStyles.outfitTitle} numberOfLines={1} ellipsizeMode="tail">
          {item.title}
        </Text>
        <Text style={dynamicStyles.outfitDescription} numberOfLines={2} ellipsizeMode="tail">
          {item.description}
        </Text>
        <View style={styles.matchScoreContainer}>
          <Text style={dynamicStyles.matchScoreText}>{item.matchScore}% Match</Text>
        </View>
      </View>
    </TouchableOpacity>
  ), [navigation]);

  const renderStyleCard = useCallback(({ item }) => {
    const isLocaleStyle = !!(LOCALE_STYLE_KEYS[i18n.language] || []).find(s => s.key === item.key);
    return (
      <StyleInspirationCard
        item={item}
        onPress={() => navigation.navigate(SCREENS.STYLE_INSPIRATION, {
          styleId: item.id,
          styleTitle: item.title,
          unsplashLink: item.unsplashLink,
          isLocaleStyle,
        })}
      />
    );
  }, [navigation, i18n.language]);

  const renderColorTrend = ({ item }) => (
    <TouchableOpacity 
      style={[styles.colorTrendPill, { backgroundColor: item.color }]}
      onPress={() => navigation.navigate(SCREENS.COLOR_TRENDS, { colorId: item.id })}
    >
      <Text style={styles.colorTrendText}>{item.name}</Text>
    </TouchableOpacity>
  );

  const renderStyleFooter = () => {
    if (!loadingMoreStyles) return null;
    
    return (
      <View style={styles.styleLoadingFooter}>
        <ActivityIndicator size="small" color={COLORS.primary} />
        <Text style={[styles.loadingMoreText, { color: theme.text.secondary }]}>{t('common.loading')}</Text>
      </View>
    );
  };

  // Dynamic styles based on current theme
  const dynamicStyles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    loadingContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: theme.background,
    },
    loadingText: {
      marginTop: 16,
      fontSize: 12,
      fontWeight: '600',
      letterSpacing: 0.3,
      color: theme.text.secondary,
      textTransform: 'uppercase',
    },
    greeting: {
      fontSize: 26,
      fontWeight: '500',
      color: theme.text.primary,
      marginBottom: 4,
      letterSpacing: 0.3,
    },
    subGreeting: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.text.secondary,
      letterSpacing: 0.3,
      textTransform: 'uppercase',
    },
    avatar: {
      height: 44,
      width: 44,
      borderRadius: 22,
      backgroundColor: theme.white,
      borderColor: isDarkMode ? 'rgba(255,255,255,0.20)' : 'rgba(0,0,0,0.10)',
      borderWidth: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    avatarImage: {
      height: 44,
      width: 44,
      borderRadius: 22,
    },
    avatarText: {
      fontSize: 18,
      fontWeight: '500',
      color: theme.white,
    },
    quickActionsTitle: {
      fontSize: 12,
      fontWeight: '600',
      letterSpacing: 0.3,
      color: theme.text.primary,
      marginBottom: 16,
      textTransform: 'uppercase',
    },
    actionCard: {
      width: '32%',
      backgroundColor: theme.surface,
      borderRadius: 12,
      padding: 16,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: isDarkMode ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)',
      height: 140,
      justifyContent: 'center',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.08,
      shadowRadius: 6,
      elevation: 2,
    },
    primaryActionCard: {
      backgroundColor: COLORS.accent,
      position: 'relative',
      borderRadius: 12,
    },
    actionCardText: {
      fontSize: 12,
      fontWeight: '600',
      letterSpacing: 0.3,
      color: theme.text.primary,
      textAlign: 'center',
      textTransform: 'uppercase',
    },
    primaryActionText: {
      color: theme.white,
      fontSize: 12,
      fontWeight: '600',
      letterSpacing: 0.3,
      textTransform: 'uppercase',
    },
    sectionTitle: {
      fontSize: 12,
      fontWeight: '600',
      letterSpacing: 0.3,
      color: theme.text.primary,
      textTransform: 'uppercase',
    },
    seeAllText: {
      fontSize: 12,
      fontWeight: '600',
      letterSpacing: 0.3,
      color: theme.primary,
      marginRight: 4,
      textTransform: 'uppercase',
    },
    outfitCard: {
      width: 280,
      borderRadius: 12,
      backgroundColor: theme.surface,
      marginRight: 16,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: isDarkMode ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.08,
      shadowRadius: 6,
      elevation: 2,
    },
    outfitTitle: {
      fontSize: 12,
      fontWeight: '600',
      letterSpacing: 0.3,
      color: theme.text.primary,
      marginBottom: 4,
      textTransform: 'uppercase',
    },
    outfitDescription: {
      fontSize: 12,
      color: theme.text.secondary,
      marginBottom: 8,
      lineHeight: 17,
    },
    matchScoreText: {
      fontSize: 12,
      fontWeight: '600',
      letterSpacing: 0.3,
      color: theme.deepTeal,
      textTransform: 'uppercase',
    },
    emptyListText: {
      fontSize: 12,
      fontWeight: '600',
      letterSpacing: 0.3,
      textAlign: 'center',
      color: theme.text.secondary,
      marginBottom: 16,
      textTransform: 'uppercase',
    },
    emptyListButton: {
      backgroundColor: theme.primary,
      paddingHorizontal: 20,
      paddingVertical: 10,
      borderRadius: 8,
    },
    emptyListButtonText: {
      fontSize: 12,
      fontWeight: '600',
      letterSpacing: 0.3,
      color: theme.white,
      textTransform: 'uppercase',
    },
    endOfListText: {
      textAlign: 'center',
      color: theme.text.secondary,
      marginVertical: 16,
      fontSize: 12,
      fontWeight: '600',
      letterSpacing: 0.3,
      textTransform: 'uppercase',
    },
  });

  if (isLoading) {
    return (
      <View style={dynamicStyles.loadingContainer}>
        <ActivityIndicator size="large" color={theme.primary} />
        <Text style={dynamicStyles.loadingText}>{t('common.loading')}</Text>
      </View>
    );
  }

  const firstName = profile?.name || 'You';
  const isPremium = !!profile?.is_premium;
  const isNewUser = (profile?.total_analyses_count ?? 0) === 0 && savedOutfits.length === 0;
  const todayStr = formatRelativeDay(new Date(), i18n.language);

  return (
    <SafeAreaView style={dynamicStyles.container} edges={['bottom', 'left', 'right']}>
      <StatusBar barStyle={isDarkMode ? "light-content" : "dark-content"} backgroundColor={theme.background} />

      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[theme.primary]}
            tintColor={theme.primary}
          />
        }
        onScroll={({ nativeEvent }) => {
          const { layoutMeasurement, contentOffset, contentSize } = nativeEvent;
          if (layoutMeasurement.height + contentOffset.y >= contentSize.height - 20) {
            loadMoreStylesOnScroll();
          }
        }}
        scrollEventThrottle={isReduceMotion ? 100 : 400}
      >
        {/* ── Header ── */}
        <View style={[styles.header, { paddingHorizontal: responsiveDims.horizontalPadding, paddingTop: insets.top + 16 }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.headerEyebrow, { color: theme.text.secondary }]}>{getGreetingLabel()}</Text>
            <Text style={[styles.headerName, { color: theme.text.primary }]}>{firstName} </Text>
            <Text style={[styles.headerDate, { color: theme.text.secondary }]}>{todayStr}</Text>
          </View>
          <TouchableOpacity
            style={styles.bellBtn}
            onPress={() => navigation.navigate(SCREENS.PROFILE)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <MaterialCommunityIcons name="bell-outline" size={24} color={theme.text.primary} />
          </TouchableOpacity>
        </View>

        {/* ── New User Banner OR Streak/Mission/DNA ── */}
        {isNewUser ? (
          <GetStartedBanner
            onPress={() => navigation.navigate(SCREENS.CAMERA)}
            horizontalPadding={responsiveDims.horizontalPadding}
          />
        ) : (
          <>
            <StreakBadge />
            <MilestoneCelebration />
            {/* ── Mission (60%) + Score Ring (40%) row ── */}
            <View style={[styles.insightRow, { marginHorizontal: responsiveDims.horizontalPadding }]}>
              <View style={{ flex: 6 }}>
                <WardrobeMissionCard
                  onNavigateToWardrobe={() => navigation.navigate(SCREENS.WARDROBE)}
                  onNavigateToCamera={() => navigation.navigate(SCREENS.CAMERA)}
                  horizontalPadding={0}
                />
              </View>
              <View style={[styles.insightScoreCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Text style={styles.insightScoreEyebrow}>YOUR Score </Text>
                <ScoreRing score={styleScore?.score ?? 0} size={86} />
                {/* <Text style={styles.insightScoreLabel}>
                  {styleDNA
                    ? 'STYLE DNA'
                    : styleScore?.score != null
                      ? 'SCORE'
                      : `0/5 LOOKS`}
                </Text> */}
                <Text style={[styles.insightScoreSentence, { color: theme.text.secondary }]}>
                  {getScoreTagline(styleScore?.score ?? null, styleScore?.trend_direction)}
                </Text>
                {styleScore?.trend_direction && styleScore.trend_direction !== 'stable' && (
                  <View style={[styles.insightTrendPill, {
                    backgroundColor: styleScore.trend_direction === 'up'
                      ? 'rgba(90,158,122,0.15)'
                      : 'rgba(192,57,43,0.12)',
                  }]}>
                    <MaterialCommunityIcons
                      name={getTrendIcon(styleScore.trend_direction)}
                      size={12}
                      color={getTrendColor(styleScore.trend_direction, COLORS)}
                    />
                  </View>
                )}
              </View>
            </View>
          </>
        )}

        {/* ── Analyse CTA — hidden for new users (GetStartedBanner has the CTA) ── */}
        {!isNewUser && (
          <TouchableOpacity
            style={[styles.analyzeCtaCard, { marginHorizontal: responsiveDims.horizontalPadding }]}
            onPress={() => navigation.navigate(SCREENS.CAMERA)}
            activeOpacity={0.88}
          >
            <View style={styles.analyzeCtaIcon}>
              <MaterialCommunityIcons name="camera-plus-outline" size={24} color={COLORS.white} />
            </View>
            <View style={styles.analyzeCtaBody}>
              <Text style={styles.analyzeCtaTitle}>{t('home.analyzeOutfit')}</Text>
              <Text style={styles.analyzeCtaSub}>Get instant feedback on your look</Text>
            </View>
            <MaterialCommunityIcons name="chevron-right" size={22} color="rgba(255,255,255,0.7)" />
          </TouchableOpacity>
        )}

        {/* ── Virtual Try-On CTA (Premium; the screen handles upgrade and consent) ── */}
        {!isNewUser && (
          <TouchableOpacity
            style={[styles.analyzeCtaCard, styles.tryOnCtaCard, { marginHorizontal: responsiveDims.horizontalPadding }]}
            onPress={() => navigation.navigate(SCREENS.VIRTUAL_TRYON, { garmentSource: 'gallery' })}
            activeOpacity={0.88}
          >
            <View style={styles.analyzeCtaIcon}>
              <MaterialCommunityIcons name="hanger" size={24} color={COLORS.white} />
            </View>
            <View style={styles.analyzeCtaBody}>
              <Text style={styles.analyzeCtaTitle}>{t('virtualTryOn.title')}</Text>
              <Text style={styles.analyzeCtaSub}>{t('virtualTryOn.homeSubtitle')}</Text>
            </View>
            <MaterialCommunityIcons name="chevron-right" size={22} color="rgba(255,255,255,0.7)" />
          </TouchableOpacity>
        )}

       
        
        
        {/* ── Recent Looks ── */}
        <View style={[styles.section, { marginBottom: 20 }]}>
          <View style={[styles.sectionHeader, { paddingHorizontal: responsiveDims.horizontalPadding }]}>
            <Text style={[styles.sectionTitle, { color: theme.text.primary }]}>{t('home.recentOutfits')}</Text>
            <TouchableOpacity
              style={styles.seeAllButton}
              onPress={() => navigation.navigate(SCREENS.LOOKBOOK, { filter: 'saved' })}
            >
              <Text style={[styles.seeAllText, { color: theme.primary }]}>View all →</Text>
            </TouchableOpacity>
          </View>

          {loadingSaved ? (
            <View style={styles.loadingOutfitsContainer}>
              {[1, 2, 3].map((i) => (
                <View key={`sk-${i}`} style={[thumbStyles.card, { marginLeft: i === 1 ? responsiveDims.horizontalPadding : 0 }]}>
                  <View style={[thumbStyles.visual, { backgroundColor: COLORS.lightGray }]} />
                  <View style={{ padding: 10 }}>
                    <View style={{ height: 12, backgroundColor: COLORS.lightGray, borderRadius: 4, marginBottom: 6 }} />
                    <View style={{ height: 10, backgroundColor: COLORS.primaryPale, borderRadius: 4, width: '60%' }} />
                  </View>
                </View>
              ))}
            </View>
          ) : (
            <FlatList
              data={savedOutfits}
              keyExtractor={(item) => `saved-${item.id}`}
              renderItem={({ item }) => (
                <OutfitThumbnailCard
                  item={item}
                  onPress={() => navigation.navigate(SCREENS.OUTFIT_DETAILS, { outfitId: item.id })}
                />
              )}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: responsiveDims.horizontalPadding, paddingVertical: 4 }}
              ListEmptyComponent={
                <TouchableOpacity
                  style={[styles.recentEmptyCard, { backgroundColor: theme.surface }]}
                  onPress={() => navigation.navigate(SCREENS.CAMERA)}
                  activeOpacity={0.85}
                >
                  <MaterialCommunityIcons name="camera-outline" size={28} color={COLORS.muted} />
                  <Text style={[styles.recentEmptyText, { color: theme.text.secondary }]}>Your looks appear here</Text>
                </TouchableOpacity>
              }
            />
          )}
        </View>

        {/* ── Smart Banner ── */}
        <SmartBanner isPremium={isPremium} onNavigate={(screen) => navigation.navigate(screen)} />
        
        {/* ── Style Inspiration ── */}
        <View style={[styles.section, { marginBottom: 20 }]}>
          <View style={[styles.sectionHeader, { paddingHorizontal: responsiveDims.horizontalPadding }]}>
            <Text style={[styles.sectionTitle, { color: theme.text.primary }]}>{t('home.styleInspiration')}</Text>
            <TouchableOpacity
              style={styles.seeAllButton}
              onPress={() => navigation.navigate(SCREENS.STYLE_INSPIRATION, { styleTitle: 'Fashion' })}
            >
              <Text style={[styles.seeAllText, { color: theme.primary }]}>{t('home.exploreStyles')} →</Text>
            </TouchableOpacity>
          </View>
          
          
          {styleInspirationData.length > 0 ? (
            <FlatList
              data={styleInspirationData}
              renderItem={renderStyleCard}
              keyExtractor={(item, index) => `${item.id}-${index}`}
              numColumns={2}
              columnWrapperStyle={[styles.styleGridRow, { paddingHorizontal: responsiveDims.horizontalPadding }]}
              contentContainerStyle={styles.styleListVertical}
              showsVerticalScrollIndicator={false}
              scrollEnabled={false}
              onEndReached={handleLoadMoreStyles}
              onEndReachedThreshold={0.5}
              ListEmptyComponent={() => (
                <View style={styles.emptyListContainer}>
                  <Text style={dynamicStyles.emptyListText}>{t('home.noOutfitsYet')}</Text>
                </View>
              )}
              ListFooterComponent={() => (
                <View>
                  {loadingMoreStyles && (
                    <View style={styles.styleLoadingFooter}>
                      <ActivityIndicator size="small" color={theme.primary} />
                      <Text style={[styles.loadingText, { color: theme.text.secondary }]}>{t('common.loading')}</Text>
                    </View>
                  )}

                  {styleInspirationEndReached && styleInspirationData.length > 0 && (
                    <Text style={dynamicStyles.endOfListText}>{t('home.styleInspiration')}</Text>
                  )}
                </View>
              )}
              renderScrollComponent={(props) => <View {...props} />}
            />
          ) : (
            <View style={styles.emptyListContainer}>
              <Text style={dynamicStyles.emptyListText}>{t('home.noOutfitsYet')}</Text>
            </View>
          )}
        </View>
        
        <View style={{ height: 88 }} />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: LIGHT_THEME.background,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: LIGHT_THEME.background,
  },
  loadingText: {
    marginTop: 16,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    color: LIGHT_THEME.text.secondary,
    textTransform: 'uppercase',
  },
  // ── v5 Header ──
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 20,
  },
  headerEyebrow: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    color: COLORS.muted,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  headerName: {
    fontSize: 28,
    fontWeight: '500',
    color: COLORS.deep,
    letterSpacing: 0.3,
  },
  headerStar: {
    color: COLORS.primary,
    fontSize: 20,
  },
  headerDate: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.muted,
    marginTop: 4,
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  bellBtn: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  // ── Score / DNA Cards ──
  scoreSection: {
    marginBottom: 20,
  },
  // Score-only card
  scoreCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.08)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.07,
    shadowRadius: 8,
    elevation: 2,
  },
  scoreTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  scoreEyebrow: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: COLORS.gold,
    textTransform: 'uppercase',
  },
  scoreTrendPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  scoreTrendText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  scoreBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
  },
  scoreMetaRight: {
    flex: 1,
  },
  scoreSamplesNum: {
    fontSize: 40,
    fontWeight: '500',
    color: COLORS.deep,
    letterSpacing: 0.3,
    lineHeight: 44,
  },
  scoreSamplesLbl: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    color: 'rgba(154,138,168,0.8)',
    textTransform: 'uppercase',
    marginBottom: 12,
  },
  scoreConfBadge: {
    backgroundColor: COLORS.primaryPale,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 5,
    alignSelf: 'flex-start',
  },
  scoreConfText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: COLORS.primary,
    textTransform: 'uppercase',
  },
  // Empty state card
  scoreEmptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.08)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.07,
    shadowRadius: 8,
    elevation: 2,
  },
  scoreEmptyTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  scoreEmptyTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: COLORS.gold,
    textTransform: 'uppercase',
  },
  scoreEmptyBody: {
    fontSize: 20,
    fontWeight: '500',
    color: COLORS.deep,
    lineHeight: 28,
    marginBottom: 20,
  },
  scoreDotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  scoreDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: COLORS.border,
  },
  scoreDotFilled: {
    backgroundColor: COLORS.gold,
  },
  scoreDotsCount: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: COLORS.muted,
    textTransform: 'uppercase',
    marginLeft: 4,
  },
  scoreEmptyCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.accent,
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 16,
    marginTop: 20,
    alignSelf: 'flex-start',
  },
  scoreEmptyCtaText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    color: COLORS.white,
    textTransform: 'uppercase',
  },
  // ── Mission + Score row ──
  insightRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
    marginBottom: 20,
  },
  insightScoreCard: {
    flex: 4,
    borderRadius: 14,
    marginVertical: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    overflow: 'hidden',
    shadowColor: '#1C1428',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingBottom: 14,
  },
  insightScoreEyebrow: {
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 2.5,
    color: 'rgba(201,168,112,0.75)',
    textTransform: 'uppercase',
    marginTop: 14,
  },
  insightScoreLabel: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.8,
    color: COLORS.deep,
    textTransform: 'uppercase',
    textAlign: 'center',
    paddingHorizontal: 8,
    opacity: 0.7,
  },
  insightScoreSentence: {
    fontSize: 9,
    fontWeight: '500',
    color: COLORS.muted,
    textAlign: 'center',
    paddingHorizontal: 10,
    lineHeight: 13,
  },
  insightTrendPill: {
    borderRadius: 20,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginTop: 2,
  },
  // ── Analyze CTA ──
  analyzeCtaCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.accent,
    borderRadius: 12,
    padding: 18,
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  analyzeCtaIcon: {
    width: 48,
    height: 48,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.18)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  analyzeCtaBody: {
    flex: 1,
  },
  tryOnCtaCard: {
    backgroundColor: COLORS.primary,
  },
  analyzeCtaTitle: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    color: COLORS.white,
    textTransform: 'uppercase',
    marginBottom: 3,
  },
  analyzeCtaSub: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.75)',
  },
  // ── Recent Looks empty state ──
  recentEmptyCard: {
    width: 165,
    height: 200,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(0,0,0,0.15)',
    backgroundColor: COLORS.surface,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  recentEmptyText: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    color: COLORS.muted,
    textAlign: 'center',
    paddingHorizontal: 10,
    textTransform: 'uppercase',
  },
  greeting: {
    fontSize: 24,
    fontWeight: '500',
    color: LIGHT_THEME.text.primary,
    marginBottom: 4,
    letterSpacing: 0.3,
  },
  subGreeting: {
    fontSize: 12,
    fontWeight: '600',
    color: LIGHT_THEME.text.secondary,
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  profileButton: {
    height: 44,
    width: 44,
    borderRadius: 22,
    overflow: 'hidden',
  },
  avatar: {
    height: 44,
    width: 44,
    borderRadius: 22,
    backgroundColor: LIGHT_THEME.primary,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.10)',
  },
  avatarText: {
    fontSize: 18,
    fontWeight: '500',
    color: LIGHT_THEME.white,
  },
  avatarEmoji: {
    fontSize: 26,
  },
  premiumBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: LIGHT_THEME.deepTeal,
    marginHorizontal: 20,
    marginVertical: 16,
    borderRadius: 12,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  premiumContent: {
    flex: 1,
    marginRight: 16,
  },
  premiumTitle: {
    fontSize: 16,
    fontWeight: '500',
    color: LIGHT_THEME.white,
    marginBottom: 4,
    letterSpacing: 0.3,
  },
  premiumDescription: {
    fontSize: 14,
    color: LIGHT_THEME.white,
    opacity: 0.8,
  },
  premiumButton: {
    backgroundColor: LIGHT_THEME.white,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  premiumButtonText: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    color: LIGHT_THEME.deepTeal,
    textTransform: 'uppercase',
  },
  quickActionsSection: {
    marginHorizontal: 20,
    marginBottom: 28,
  },
  quickActionsTitle: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    color: LIGHT_THEME.text.primary,
    marginBottom: 16,
    textTransform: 'uppercase',
  },
  quickActionsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  actionCard: {
    width: '32%',
    backgroundColor: LIGHT_THEME.white,
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.08)',
    height: 140,
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  primaryActionCard: {
    backgroundColor: COLORS.accent,
    position: 'relative',
    borderRadius: 12,
  },
  actionIconContainer: {
    height: 56,
    width: 56,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  primaryAction: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderColor: 'rgba(255, 255, 255, 0.4)',
    borderWidth: 1,
  },
  secondaryAction: {
    backgroundColor: COLORS.goldPale,
    borderColor: COLORS.gold + '40',
    borderWidth: 1,
  },
  tertiaryAction: {
    backgroundColor: COLORS.primaryPale,
    borderColor: COLORS.primary + '30',
    borderWidth: 1,
  },
  actionCardText: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    color: LIGHT_THEME.text.primary,
    textAlign: 'center',
    textTransform: 'uppercase',
  },
  primaryActionText: {
    color: LIGHT_THEME.white,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  actionArrow: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    width: 24,
    height: 24,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  section: {
    marginBottom: 24,
  },
  lastSection: {
    marginBottom: 32,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    color: COLORS.deep,
    textTransform: 'uppercase',
  },
  seeAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  seeAllText: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    color: COLORS.primary,
    marginRight: 4,
    textTransform: 'uppercase',
  },
  outfitList: {
    paddingLeft: 20,
    paddingRight: 4,
  },
  styleList: {
    paddingLeft: 20,
    paddingRight: 4,
  },
  styleListVertical: {
    paddingHorizontal: 20,
  },
  colorTrendsList: {
    paddingLeft: 20,
    paddingRight: 4,
  },
  outfitCard: {
    width: 280,
    borderRadius: 12,
    backgroundColor: LIGHT_THEME.white,
    marginRight: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.08)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  outfitImage: {
    width: '100%',
    height: 180,
    backgroundColor: LIGHT_THEME.secondary,
  },
  savedBadge: {
    position: 'absolute',
    top: 10,
    right: 10,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
  },
  savedBadgeText: {
    color: LIGHT_THEME.white,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  outfitDetails: {
    padding: 12,
  },
  outfitTitle: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    color: LIGHT_THEME.text.primary,
    marginBottom: 4,
    textTransform: 'uppercase',
  },
  outfitDescription: {
    fontSize: 12,
    color: LIGHT_THEME.text.secondary,
    marginBottom: 8,
    lineHeight: 17,
  },
  matchScoreContainer: {
    backgroundColor: COLORS.goldPale,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 20,
  },
  matchScoreText: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    color: COLORS.deep,
    textTransform: 'uppercase',
  },
  styleCard: {
    width: 160,
    height: 200,
    borderRadius: 12,
    overflow: 'hidden',
    marginRight: 16,
    position: 'relative',
  },
  styleCardVertical: {
    width: '48%',
    height: 200,
    borderRadius: 12,
    overflow: 'hidden',
    margin: 4,
    position: 'relative',
    marginBottom: 8,
  },
  styleImage: {
    width: '100%',
    height: '100%',
    backgroundColor: LIGHT_THEME.secondary,
  },
  styleImageVertical: {
    width: '100%',
    height: '100%',
    backgroundColor: LIGHT_THEME.secondary,
  },
  styleGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: 16,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  styleGradientVertical: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: 16,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  styleTitle: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    color: LIGHT_THEME.white,
    textTransform: 'uppercase',
  },
  styleTitleVertical: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    color: LIGHT_THEME.white,
    textTransform: 'uppercase',
  },
  styleUserText: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.75)',
    marginTop: 3,
    letterSpacing: 0.3,
  },
  colorTrendPill: {
    height: 40,
    paddingHorizontal: 20,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  colorTrendText: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    color: LIGHT_THEME.white,
    textTransform: 'uppercase',
  },
  emptyListContainer: {
    width: 280,
    height: 180,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: LIGHT_THEME.secondary,
    borderRadius: 12,
    paddingHorizontal: 20,
  },
  emptyListText: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    textAlign: 'center',
    color: LIGHT_THEME.text.secondary,
    marginBottom: 16,
    textTransform: 'uppercase',
  },
  emptyListButton: {
    backgroundColor: LIGHT_THEME.primary,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  emptyListButtonText: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    color: LIGHT_THEME.white,
    textTransform: 'uppercase',
  },
  styleLoadingFooter: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 16,
    width: '100%',
  },
  loadingOutfitsContainer: {
    flexDirection: 'row',
    paddingLeft: 20,
    paddingRight: 4,
  },
  skeletonOutfitCard: {
    width: 280,
    borderRadius: 12,
    backgroundColor: LIGHT_THEME.white,
    marginRight: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.08)',
  },
  skeletonImage: {
    width: '100%',
    height: 180,
    backgroundColor: '#EBEBEB',
  },
  skeletonDetails: {
    padding: 12,
  },
  skeletonTitle: {
    width: '70%',
    height: 20,
    backgroundColor: '#EBEBEB',
    borderRadius: 4,
    marginBottom: 8,
  },
  skeletonDescription: {
    width: '100%',
    height: 16,
    backgroundColor: '#EBEBEB',
    borderRadius: 4,
    marginBottom: 12,
  },
  skeletonScore: {
    width: '40%',
    height: 24,
    backgroundColor: '#EBEBEB',
    borderRadius: 4,
  },
  styleGridContainer: {
    paddingHorizontal: 12,
  },
  styleGridRow: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  endOfListText: {
    textAlign: 'center',
    color: LIGHT_THEME.text.secondary,
    marginVertical: 16,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  // ── Style DNA hero card ──
  dnaHeroCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.08)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.07,
    shadowRadius: 8,
    elevation: 2,
  },
  dnaHeroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  dnaHeroIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: COLORS.goldPale,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dnaHeroEyebrow: {
    flex: 1,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: COLORS.gold,
    textTransform: 'uppercase',
  },
  dnaHeroArchetype: {
    fontSize: 24,
    fontWeight: '500',
    color: COLORS.deep,
    letterSpacing: 0.3,
    lineHeight: 30,
    marginBottom: 10,
  },
  dnaHeroScoreBadge: {
    alignItems: 'center',
    backgroundColor: COLORS.goldPale,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: 'rgba(201,168,112,0.35)',
  },
  dnaHeroScoreNum: {
    fontSize: 20,
    fontWeight: '600',
    color: COLORS.deep,
    letterSpacing: 0.3,
  },
  dnaHeroScoreLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginTop: 1,
  },
  dnaHeroSense: {
    fontSize: 14,
    color: COLORS.muted,
    lineHeight: 22,
  },
  dnaHeroChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  dnaHeroChip: {
    backgroundColor: 'rgba(184,126,168,0.15)',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  dnaHeroChipText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: COLORS.primary,
    textTransform: 'uppercase',
  },
});


export default HomeScreen;