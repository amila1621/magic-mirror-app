import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  Image,
  ActivityIndicator,
  Linking,
  Alert,
  Platform,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import Purchases from 'react-native-purchases';
import { CheckIcon } from '../../utils/Icons';
import { AppHeader } from '../../components/common';
import useAuthStore from '../../store/zustand/authStore';
import authApi from '../../api/authApi';
import Logger from '../../utils/logger';
import { useTheme } from '../../utils/ThemeContext';
import { makeEditorialStyles } from '../../design-system/editorial';

const SubscriptionScreen = ({ navigation }) => {
  const { t } = useTranslation();
  const { theme, isDarkMode } = useTheme();
  const E = makeEditorialStyles(theme, isDarkMode);

  const [selectedPlan, setSelectedPlan] = useState('yearly');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const [offerings, setOfferings] = useState(null);
  const [offeringsLoading, setOfferingsLoading] = useState(true);

  // Refresh premium status from backend on mount
  useEffect(() => {
    authApi.fetchMe().catch(() => {});
  }, []);

  const { user, updateSubscription } = useAuthStore();

  const isPremium = user?.is_premium === true;

  useEffect(() => {
    const loadOfferings = async () => {
      try {
        const result = await Purchases.getOfferings();
        if (result.current) {
          setOfferings(result.current);
        }
      } catch (e) {
        Logger.error('Failed to load RevenueCat offerings:', e);
      } finally {
        setOfferingsLoading(false);
      }
    };
    loadOfferings();
  }, []);

  const plans = {
    monthly: {
      price: '$4.99',
      period: 'month',
      discount: null,
      billingCycle: 'monthly',
    },
    yearly: {
      price: '$49.99',
      period: 'year',
      discount: '16%',
      billingCycle: 'annually',
    },
  };

  const features = [
    {
      title: t('subscription.features.unlimitedQuickScore'),
      description: t('subscription.features.unlimitedQuickScoreDesc'),
    },
    {
      title: t('subscription.features.unlimitedDetailed'),
      description: t('subscription.features.unlimitedDetailedDesc'),
    },
    {
      title: t('subscription.features.talkToMirror'),
      description: t('subscription.features.talkToMirrorDesc'),
    },
    {
      title: t('subscription.features.personalized'),
      description: t('subscription.features.personalizedDesc'),
    },
    {
      title: t('subscription.features.adFree'),
      description: t('subscription.features.adFreeDesc'),
    },
  ];

  const handleSubscribe = async () => {
    try {
      setLoading(true);

      // Pick the package matching the selected plan
      const pkg = offerings?.availablePackages?.find(p =>
        selectedPlan === 'monthly'
          ? p.packageType === 'MONTHLY'
          : p.packageType === 'ANNUAL'
      );

      if (!pkg) {
        Alert.alert(t('subscription.errors.notAvailable'), t('subscription.errors.notAvailable'));
        return;
      }

      await Purchases.purchasePackage(pkg);

      // Purchase succeeded — update local state and navigate back immediately.
      updateSubscription('premium');
      navigation.goBack();
    } catch (e) {
      if (!e.userCancelled) {
        Logger.error('Purchase failed:', e);
        Alert.alert(t('subscription.errors.purchaseFailed'), e.message || t('common.retry'));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleManageSubscription = async () => {
    try {
      if (Platform.OS === 'ios') {
        await Linking.openURL('https://apps.apple.com/account/subscriptions');
      } else {
        await Linking.openURL('https://play.google.com/store/account/subscriptions');
      }
    } catch (e) {
      Logger.error('Failed to open subscription management:', e);
    }
  };

  const hairlineBorder = {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: isDarkMode ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.10)',
  };

  const selectedPlanStyle = {
    backgroundColor: theme.primary,
    borderColor: theme.primary,
    borderWidth: StyleSheet.hairlineWidth,
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
      <AppHeader
        title={t('subscription.title')}
        onBackPress={() => navigation.goBack()}
        backgroundColor={theme.primary}
      />

      <ScrollView contentContainerStyle={styles.content}>
        {/* Premium badge row */}
        <View style={styles.premiumBadge}>
          <Image
            source={require('../../assets/images/premium-badge.png')}
            style={styles.premiumIcon}
          />
          <Text style={[E.heading, { textAlign: 'center', marginLeft: 8 }]}>
            {t('subscription.title').toUpperCase()}
          </Text>
        </View>

        <Text style={[E.bodySmall, { textAlign: 'center', marginBottom: 24 }]}>
          {t('subscription.upgradeToPremium')}
        </Text>

        {error ? (
          <Text style={[E.inputErrorText, { textAlign: 'center', marginBottom: 16 }]}>{error}</Text>
        ) : null}

        {!isPremium && (
          <>
            {/* Plan Selection — square panels */}
            <View style={styles.planSelectionContainer}>
              <TouchableOpacity
                style={[
                  styles.planOption,
                  hairlineBorder,
                  { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.03)' : '#FAFAFA' },
                  selectedPlan === 'monthly' && selectedPlanStyle,
                ]}
                onPress={() => setSelectedPlan('monthly')}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    E.sectionTitle,
                    { marginBottom: 8 },
                    selectedPlan === 'monthly' && { color: theme.white },
                  ]}
                >
                  {t('subscription.monthly').toUpperCase()}
                </Text>
                <Text
                  style={[
                    E.displayNum,
                    { fontSize: 20 },
                    selectedPlan === 'monthly' && { color: theme.white },
                  ]}
                >
                  {plans.monthly.price}
                  <Text style={[E.caption, selectedPlan === 'monthly' && { color: theme.white }]}>
                    {t('subscription.perMonth')}
                  </Text>
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.planOption,
                  hairlineBorder,
                  { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.03)' : '#FAFAFA' },
                  selectedPlan === 'yearly' && selectedPlanStyle,
                ]}
                onPress={() => setSelectedPlan('yearly')}
                activeOpacity={0.8}
              >
                <View style={styles.planTitleContainer}>
                  <Text
                    style={[
                      E.sectionTitle,
                      { marginBottom: 8 },
                      selectedPlan === 'yearly' && { color: theme.white },
                    ]}
                  >
                    {t('subscription.yearly').toUpperCase()}
                  </Text>
                  {plans.yearly.discount ? (
                    <View style={[styles.discountBadge, { backgroundColor: theme.primary + '22', borderWidth: StyleSheet.hairlineWidth, borderColor: theme.primary }]}>
                      <Text style={[E.label, { color: selectedPlan === 'yearly' ? theme.white : theme.primary }]}>
                        {t('subscription.discount', { percent: plans.yearly.discount })}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text
                  style={[
                    E.displayNum,
                    { fontSize: 20 },
                    selectedPlan === 'yearly' && { color: theme.white },
                  ]}
                >
                  {plans.yearly.price}
                  <Text style={[E.caption, selectedPlan === 'yearly' && { color: theme.white }]}>
                    {t('subscription.perYear')}
                  </Text>
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={[E.caption, { textAlign: 'center', marginBottom: 24, marginTop: 8 }]}>
              {t('subscription.billingCycle', { cycle: plans[selectedPlan].billingCycle })}
            </Text>
          </>
        )}

        {/* Features List — square panel with hairline border */}
        <View style={[styles.featuresContainer, hairlineBorder, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.03)' : '#FAFAFA' }]}>
          <Text style={[E.sectionTitle, { marginBottom: 16 }]}>
            {t('subscription.upgradeToPremium').toUpperCase()}
          </Text>

          {features.map((feature, index) => (
            <View key={index} style={styles.featureItem}>
              <View style={[styles.featureIconContainer, { backgroundColor: theme.primary }]}>
                <CheckIcon size={12} color={theme.white} />
              </View>
              <View style={styles.featureTextContainer}>
                <Text style={[E.body, { fontWeight: '500', marginBottom: 2 }]}>{feature.title}</Text>
                <Text style={E.bodySmall}>{feature.description}</Text>
              </View>
            </View>
          ))}
        </View>

        {isPremium ? (
          <>
            <Text style={[E.bodySmall, { textAlign: 'center', marginBottom: 16 }]}>
              {t('subscription.alreadyPremium')}
            </Text>
            <TouchableOpacity
              style={[E.btnFilled, E.btnFullWidth, { marginBottom: 12 }]}
              onPress={handleManageSubscription}
              activeOpacity={0.8}
            >
              <Text style={[E.btnText, { textTransform: 'uppercase' }]}>
                {t('subscription.manageSubscription')}
              </Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <TouchableOpacity
              style={[
                E.btnFilled,
                E.btnFullWidth,
                { marginBottom: 12 },
                loading && { opacity: 0.6 },
              ]}
              onPress={handleSubscribe}
              disabled={loading}
              activeOpacity={0.8}
            >
              {loading ? (
                <ActivityIndicator size="small" color={theme.white} />
              ) : (
                <Text style={[E.btnText, { textTransform: 'uppercase' }]}>
                  {t('subscription.subscribeButton')}
                </Text>
              )}
            </TouchableOpacity>

            <Text style={[E.caption, { textAlign: 'center', marginHorizontal: 20, marginBottom: 16, lineHeight: 18 }]}>
              {t('subscription.termsDisclaimer', {
                terms: t('legal.termsOfService'),
                privacy: t('legal.privacyPolicy'),
              })}
            </Text>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  content: {
    padding: 20,
    alignItems: 'center',
  },
  premiumBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  premiumIcon: {
    width: 28,
    height: 28,
    marginRight: 8,
  },
  planSelectionContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    marginBottom: 8,
    gap: 8,
  },
  planOption: {
    flex: 1,
    padding: 16,
    alignItems: 'center',
  },
  planTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 0,
    gap: 6,
  },
  discountBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    marginLeft: 4,
  },
  featuresContainer: {
    padding: 16,
    width: '100%',
    marginBottom: 24,
  },
  featureItem: {
    flexDirection: 'row',
    marginBottom: 14,
    alignItems: 'flex-start',
  },
  featureIconContainer: {
    width: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
    marginTop: 2,
  },
  featureTextContainer: {
    flex: 1,
  },
});

export default SubscriptionScreen;
