import React, { useState } from 'react';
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
} from 'react-native';
import { useStripe } from '@stripe/stripe-react-native';
import { COLORS } from '../../constants/colors';
import { CheckIcon } from '../../utils/Icons';
import { AppHeader } from '../../components/common';
import useAuthStore from '../../store/zustand/authStore';
import subscriptionApi from '../../api/subscriptionApi';
import { PAYPAL_ME_URL } from '@env';
import { BETA_MODE } from '../../constants/betaConfig';

const SubscriptionScreen = ({ navigation }) => {
  const [selectedPlan, setSelectedPlan] = useState('yearly');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const { user, updateSubscription } = useAuthStore();
  const { initPaymentSheet, presentPaymentSheet } = useStripe();

  const isPremium = user?.is_premium === true;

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
      title: 'Unlimited outfit analyses',
      description: 'Analyze as many outfits as you want with no daily limits',
    },
    {
      title: 'Advanced color harmony',
      description: 'Get detailed color theory analysis for perfect matching',
    },
    {
      title: 'Personalized style recommendations',
      description: 'Receive recommendations tailored to your preferences',
    },
    {
      title: 'Seasonal trend reports',
      description: 'Stay ahead with exclusive trend forecasting',
    },
    {
      title: 'Ad-free experience',
      description: 'Enjoy the app without any advertisements',
    },
  ];

  const handleSubscribe = async () => {
    setLoading(true);
    setError(null);
    try {
      // 1. Get client_secret from backend
      const { client_secret } = await subscriptionApi.createPaymentIntent(selectedPlan);

      // 2. Initialize Payment Sheet
      const { error: initError } = await initPaymentSheet({
        paymentIntentClientSecret: client_secret,
        merchantDisplayName: 'Fashion Insight',
        style: 'alwaysLight',
      });
      if (initError) {
        setError(initError.message);
        setLoading(false);
        return;
      }

      // 3. Present Payment Sheet — Stripe handles card input securely
      const { error: payError } = await presentPaymentSheet();
      if (payError) {
        if (payError.code !== 'Canceled') {
          setError(payError.message);
        }
        setLoading(false);
        return;
      }

      // 4. Payment confirmed by Stripe — update local state immediately.
      // The webhook will sync is_premium on the backend asynchronously.
      updateSubscription('premium');
      navigation.goBack();
    } catch (err) {
      setError(err?.message || 'Payment failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleManageSubscription = async () => {
    try {
      const { url } = await subscriptionApi.getPortalUrl();
      await Linking.openURL(url);
    } catch (err) {
      setError('Could not open subscription management portal.');
    }
  };

  const handleFundUs = async () => {
    const url = PAYPAL_ME_URL || 'https://paypal.me';
    await Linking.openURL(url);
  };

  return (
    <SafeAreaView style={styles.container}>
      <AppHeader
        title="Premium Subscription"
        onBackPress={() => navigation.goBack()}
        backgroundColor={COLORS.primary}
      />

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.premiumBadge}>
          <Image
            source={require('../../assets/images/premium-badge.png')}
            style={styles.premiumIcon}
          />
          <Text style={styles.premiumTitle}>Fashion Insight Premium</Text>
        </View>

        <Text style={styles.tagline}>Unlock your full fashion potential</Text>

        {error ? (
          <Text style={styles.errorText}>{error}</Text>
        ) : null}

        {!isPremium && (
          <>
            {/* Plan Selection */}
            <View style={styles.planSelectionContainer}>
              <TouchableOpacity
                style={[
                  styles.planOption,
                  selectedPlan === 'monthly' && styles.selectedPlan,
                ]}
                onPress={() => setSelectedPlan('monthly')}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.planTitle,
                    selectedPlan === 'monthly' && styles.selectedPlanText,
                  ]}
                >
                  Monthly
                </Text>
                <Text
                  style={[
                    styles.planPrice,
                    selectedPlan === 'monthly' && styles.selectedPlanText,
                  ]}
                >
                  {plans.monthly.price}/{plans.monthly.period}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.planOption,
                  selectedPlan === 'yearly' && styles.selectedPlan,
                ]}
                onPress={() => setSelectedPlan('yearly')}
                activeOpacity={0.8}
              >
                <View style={styles.planTitleContainer}>
                  <Text
                    style={[
                      styles.planTitle,
                      selectedPlan === 'yearly' && styles.selectedPlanText,
                    ]}
                  >
                    Yearly
                  </Text>
                  {plans.yearly.discount ? (
                    <View style={styles.discountBadge}>
                      <Text style={styles.discountText}>
                        Save {plans.yearly.discount}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text
                  style={[
                    styles.planPrice,
                    selectedPlan === 'yearly' && styles.selectedPlanText,
                  ]}
                >
                  {plans.yearly.price}/{plans.yearly.period}
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.billingInfo}>
              You'll be billed {plans[selectedPlan].billingCycle}. Cancel anytime.
            </Text>
          </>
        )}

        {/* Features List */}
        <View style={styles.featuresContainer}>
          <Text style={styles.featuresTitle}>Premium Features</Text>

          {features.map((feature, index) => (
            <View key={index} style={styles.featureItem}>
              <View style={styles.featureIconContainer}>
                <CheckIcon size={16} color={COLORS.white} />
              </View>
              <View style={styles.featureTextContainer}>
                <Text style={styles.featureTitle}>{feature.title}</Text>
                <Text style={styles.featureDescription}>{feature.description}</Text>
              </View>
            </View>
          ))}
        </View>

        {isPremium ? (
          <>
            <Text style={styles.billingInfo}>
              You are subscribed to Fashion Insight Premium.
            </Text>
            <TouchableOpacity
              style={styles.subscribeButton}
              onPress={handleManageSubscription}
              activeOpacity={0.8}
            >
              <Text style={styles.subscribeButtonText}>Manage Subscription</Text>
            </TouchableOpacity>
          </>
        ) : BETA_MODE ? (
          <>
            <View style={styles.betaBanner}>
              <Text style={styles.betaTitle}>🚀 Beta Version</Text>
              <Text style={styles.betaText}>
                We're currently in beta and subscriptions are not yet active.
                If you love the app and want to support its development, consider funding us!
              </Text>
            </View>

            <TouchableOpacity
              style={styles.fundButton}
              onPress={handleFundUs}
              activeOpacity={0.8}
            >
              <Text style={styles.fundButtonText}>❤️ Fund Us on PayPal</Text>
            </TouchableOpacity>

            <Text style={styles.termsText}>
              You'll be notified when premium subscriptions launch. Thank you for being an early supporter!
            </Text>
          </>
        ) : (
          <>
            <TouchableOpacity
              style={[
                styles.subscribeButton,
                loading && styles.subscribeButtonDisabled,
              ]}
              onPress={handleSubscribe}
              disabled={loading}
              activeOpacity={0.8}
            >
              {loading ? (
                <ActivityIndicator size="small" color={COLORS.white} />
              ) : (
                <Text style={styles.subscribeButtonText}>Subscribe Now</Text>
              )}
            </TouchableOpacity>

            <Text style={styles.termsText}>
              By subscribing, you agree to our Terms of Service and Privacy Policy.
              Your subscription will automatically renew unless canceled at least 24 hours
              before the end of the current period.
            </Text>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.primary,
    paddingTop: 50,
    paddingBottom: 20,
    paddingHorizontal: 20,
  },
  backButton: {
    width: 30,
  },
  backButtonText: {
    fontSize: 24,
    color: COLORS.white,
    fontWeight: 'bold',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.white,
  },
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
  premiumTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: COLORS.text.primary,
  },
  tagline: {
    fontSize: 16,
    color: COLORS.text.secondary,
    marginBottom: 24,
    textAlign: 'center',
  },
  errorText: {
    color: COLORS.error || '#E53935',
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 16,
    paddingHorizontal: 8,
  },
  planSelectionContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    marginBottom: 8,
  },
  planOption: {
    flex: 1,
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 16,
    marginHorizontal: 6,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: COLORS.lightGray,
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  selectedPlan: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primary,
  },
  planTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  planTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.text.primary,
  },
  selectedPlanText: {
    color: COLORS.white,
  },
  planPrice: {
    fontSize: 20,
    fontWeight: 'bold',
    color: COLORS.text.primary,
  },
  discountBadge: {
    backgroundColor: '#FFD700',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    marginLeft: 8,
  },
  discountText: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#000',
  },
  billingInfo: {
    fontSize: 14,
    color: COLORS.text.secondary,
    marginBottom: 24,
    textAlign: 'center',
  },
  featuresContainer: {
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 16,
    width: '100%',
    marginBottom: 24,
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  featuresTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: 16,
  },
  featureItem: {
    flexDirection: 'row',
    marginBottom: 16,
    alignItems: 'flex-start',
  },
  featureIconContainer: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
    marginTop: 2,
  },
  featureIcon: {
    color: COLORS.white,
    fontWeight: 'bold',
  },
  featureTextContainer: {
    flex: 1,
  },
  featureTitle: {
    fontSize: 16,
    fontWeight: '500',
    color: COLORS.text.primary,
    marginBottom: 4,
  },
  featureDescription: {
    fontSize: 14,
    color: COLORS.text.secondary,
    lineHeight: 20,
  },
  subscribeButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 16,
    width: '100%',
    alignItems: 'center',
    marginBottom: 12,
  },
  subscribeButtonDisabled: {
    opacity: 0.6,
  },
  subscribeButtonText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: COLORS.white,
  },
  termsText: {
    fontSize: 12,
    color: COLORS.text.secondary,
    textAlign: 'center',
    marginHorizontal: 20,
    marginBottom: 16,
    lineHeight: 18,
  },
  betaBanner: {
    backgroundColor: '#FFF8E7',
    borderWidth: 1,
    borderColor: '#FFD700',
    borderRadius: 12,
    padding: 16,
    width: '100%',
    marginBottom: 20,
  },
  betaTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#333',
    marginBottom: 6,
  },
  betaText: {
    fontSize: 13,
    color: '#555',
    lineHeight: 20,
  },
  fundButton: {
    backgroundColor: '#009CDE',
    borderRadius: 12,
    paddingVertical: 16,
    width: '100%',
    alignItems: 'center',
    marginBottom: 12,
  },
  fundButtonText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: COLORS.white,
  },
});

export default SubscriptionScreen;
