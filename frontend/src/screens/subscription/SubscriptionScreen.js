import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  Image
} from 'react-native';
import { COLORS } from '../../constants/colors';
import { BackIcon, CheckIcon } from '../../utils/Icons';

const SubscriptionScreen = ({ navigation }) => {
  const [selectedPlan, setSelectedPlan] = useState('monthly');

  const plans = {
    monthly: {
      price: '$4.99',
      period: 'month',
      discount: null,
      billingCycle: 'monthly'
    },
    yearly: {
      price: '$49.99',
      period: 'year',
      discount: '16%',
      billingCycle: 'annually'
    }
  };

  // Premium features
  const features = [
    {
      title: 'Unlimited outfit analyses',
      description: 'Analyze as many outfits as you want with no daily limits'
    },
    {
      title: 'Advanced color harmony',
      description: 'Get detailed color theory analysis for perfect matching'
    },
    {
      title: 'Personalized style recommendations',
      description: 'Receive recommendations tailored to your preferences'
    },
    {
      title: 'Seasonal trend reports',
      description: 'Stay ahead with exclusive trend forecasting'
    },
    {
      title: 'Ad-free experience',
      description: 'Enjoy the app without any advertisements'
    }
  ];

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity 
          style={styles.backButton}
          onPress={() => navigation.goBack()}
        >
          <BackIcon size={24} color={COLORS.white} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Premium Subscription</Text>
        <View style={{ width: 30 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.premiumBadge}>
          <Image 
            source={require('../../assets/images/premium-badge.png')} 
            style={styles.premiumIcon}
          />
          <Text style={styles.premiumTitle}>Fashion Insight Premium</Text>
        </View>

        <Text style={styles.tagline}>
          Unlock your full fashion potential
        </Text>

        {/* Plan Selection */}
        <View style={styles.planSelectionContainer}>
          <TouchableOpacity
            style={[
              styles.planOption,
              selectedPlan === 'monthly' && styles.selectedPlan
            ]}
            onPress={() => setSelectedPlan('monthly')}
          >
            <Text style={[
              styles.planTitle,
              selectedPlan === 'monthly' && styles.selectedPlanText
            ]}>
              Monthly
            </Text>
            <Text style={[
              styles.planPrice,
              selectedPlan === 'monthly' && styles.selectedPlanText
            ]}>
              {plans.monthly.price}/{plans.monthly.period}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.planOption,
              selectedPlan === 'yearly' && styles.selectedPlan
            ]}
            onPress={() => setSelectedPlan('yearly')}
          >
            <View style={styles.planTitleContainer}>
              <Text style={[
                styles.planTitle,
                selectedPlan === 'yearly' && styles.selectedPlanText
              ]}>
                Yearly
              </Text>
              {plans.yearly.discount && (
                <View style={styles.discountBadge}>
                  <Text style={styles.discountText}>Save {plans.yearly.discount}</Text>
                </View>
              )}
            </View>
            <Text style={[
              styles.planPrice,
              selectedPlan === 'yearly' && styles.selectedPlanText
            ]}>
              {plans.yearly.price}/{plans.yearly.period}
            </Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.billingInfo}>
          You'll be billed {plans[selectedPlan].billingCycle}. Cancel anytime.
        </Text>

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

        {/* Subscribe Button */}
        <TouchableOpacity style={styles.subscribeButton}>
          <Text style={styles.subscribeButtonText}>Subscribe Now</Text>
        </TouchableOpacity>

        {/* Terms and Conditions */}
        <Text style={styles.termsText}>
          By subscribing, you agree to our Terms of Service and Privacy Policy. 
          Your subscription will automatically renew unless canceled at least 24 hours 
          before the end of the current period.
        </Text>

        {/* Restore Purchases */}
        <TouchableOpacity style={styles.restoreButton}>
          <Text style={styles.restoreButtonText}>Restore Purchases</Text>
        </TouchableOpacity>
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
    marginBottom: 16,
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
  restoreButton: {
    paddingVertical: 8,
    marginBottom: 24,
  },
  restoreButtonText: {
    fontSize: 14,
    color: COLORS.primary,
    fontWeight: '500',
  },
});

export default SubscriptionScreen;