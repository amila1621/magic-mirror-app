// Subscription Screen for Fashion Insight App
import React, { useState } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  ScrollView, 
  TouchableOpacity,
  Alert
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDispatch, useSelector } from 'react-redux';
import { NEUTRAL, PRIMARY, SECONDARY } from '../../constants/colors';
import { TEXT_STYLE } from '../../constants/typography';
import { SUBSCRIPTION_PLANS } from '../../constants/config';
import { updateSubscription } from '../../store/slices/authSlice';
import { formatCurrency } from '../../utils/formatters';
import Button from '../../components/common/Button';
import Card from '../../components/common/Card';

/**
 * Subscription screen component
 * Displays subscription options and allows users to upgrade
 */
const SubscriptionScreen = ({ navigation }) => {
  // Redux
  const dispatch = useDispatch();
  const { user, isLoading } = useSelector(state => state.auth);
  
  // Check if user is premium
  const isPremium = user?.subscription?.tier === 'PREMIUM';
  
  // Navigate to payment screen for premium upgrade
  const handleUpgrade = () => {
    navigation.navigate('Payment');
  };
  
  // Handle subscription cancellation
  const handleCancelSubscription = () => {
    Alert.alert(
      'Cancel Subscription',
      'Are you sure you want to cancel your Premium subscription? You will lose access to premium features at the end of your current billing period.',
      [
        { text: 'Keep Premium', style: 'cancel' },
        { 
          text: 'Cancel Subscription', 
          style: 'destructive',
          onPress: () => {
            dispatch(updateSubscription({
              tier: 'FREE',
              status: 'canceled',
              expiresAt: user.subscription.expiresAt
            }));
            
            Alert.alert(
              'Subscription Canceled',
              'Your Premium subscription has been canceled. You will have access to Premium features until the end of your current billing period.'
            );
          }
        }
      ]
    );
  };
  
  // Render feature list for a plan
  const renderFeatures = (features) => {
    return features.map((feature, index) => (
      <View key={index} style={styles.featureItem}>
        <Text style={styles.featureIcon}>✓</Text>
        <Text style={styles.featureText}>{feature}</Text>
      </View>
    ));
  };
  
  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.title}>
            {isPremium ? 'Your Subscription' : 'Upgrade to Premium'}
          </Text>
          <Text style={styles.subtitle}>
            {isPremium 
              ? 'You are currently on the Premium plan'
              : 'Get unlimited analyses and exclusive features'}
          </Text>
        </View>
        
        {/* Free plan card */}
        <Card style={[
          styles.planCard, 
          isPremium ? styles.inactivePlanCard : styles.activePlanCard
        ]}>
          <View style={styles.planHeader}>
            <Text style={styles.planName}>{SUBSCRIPTION_PLANS.FREE.name}</Text>
            <Text style={styles.planPrice}>
              {formatCurrency(SUBSCRIPTION_PLANS.FREE.price)}
            </Text>
          </View>
          
          <View style={styles.planFeatures}>
            {renderFeatures(SUBSCRIPTION_PLANS.FREE.features)}
          </View>
          
          {isPremium && (
            <Button
              text="Downgrade to Free"
              variant="outline"
              onPress={handleCancelSubscription}
              style={styles.planButton}
            />
          )}
        </Card>
        
        {/* Premium plan card */}
        <Card style={[
          styles.planCard, 
          styles.premiumCard,
          isPremium ? styles.activePlanCard : null
        ]}>
          <View style={styles.planHeader}>
            <View style={styles.premiumNameContainer}>
              <Text style={styles.planName}>{SUBSCRIPTION_PLANS.PREMIUM.name}</Text>
              {isPremium && (
                <View style={styles.currentBadge}>
                  <Text style={styles.currentBadgeText}>CURRENT PLAN</Text>
                </View>
              )}
            </View>
            <View>
              <Text style={styles.planPrice}>
                {formatCurrency(SUBSCRIPTION_PLANS.PREMIUM.price)}
              </Text>
              <Text style={styles.planPeriod}>per month</Text>
            </View>
          </View>
          
          <View style={styles.planFeatures}>
            {renderFeatures(SUBSCRIPTION_PLANS.PREMIUM.features)}
          </View>
          
          {!isPremium ? (
            <Button
              text="Get Premium"
              variant="premium"
              onPress={handleUpgrade}
              style={styles.planButton}
            />
          ) : (
            <Button
              text="Manage Subscription"
              variant="outline"
              onPress={handleCancelSubscription}
              style={styles.planButton}
            />
          )}
        </Card>
        
        {/* Subscription details for premium users */}
        {isPremium && (
          <View style={styles.subscriptionDetails}>
            <Text style={styles.detailsTitle}>Subscription Details</Text>
            
            <View style={styles.detailItem}>
              <Text style={styles.detailLabel}>Status</Text>
              <Text style={styles.detailValue}>
                {user.subscription.status === 'active' ? 'Active' : 'Canceled'}
              </Text>
            </View>
            
            <View style={styles.detailItem}>
              <Text style={styles.detailLabel}>Billing Cycle</Text>
              <Text style={styles.detailValue}>Monthly</Text>
            </View>
            
            <View style={styles.detailItem}>
              <Text style={styles.detailLabel}>Next Billing Date</Text>
              <Text style={styles.detailValue}>
                {user.subscription.expiresAt ? new Date(user.subscription.expiresAt).toLocaleDateString() : 'N/A'}
              </Text>
            </View>
          </View>
        )}
        
        {/* Terms and conditions */}
        <View style={styles.termsContainer}>
          <Text style={styles.termsText}>
            By upgrading to Premium, you agree to our Terms of Service and Privacy Policy. Subscriptions will automatically renew unless canceled at least 24 hours before the end of the current period.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: NEUTRAL.LIGHTEST,
  },
  container: {
    flex: 1,
  },
  header: {
    padding: 16,
    paddingBottom: 24,
  },
  title: {
    ...TEXT_STYLE.TITLE,
    color: NEUTRAL.DARKEST,
    marginBottom: 8,
  },
  subtitle: {
    ...TEXT_STYLE.BODY,
    color: NEUTRAL.DARK,
  },
  planCard: {
    marginHorizontal: 16,
    marginBottom: 16,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  activePlanCard: {
    borderColor: PRIMARY.MAIN,
  },
  inactivePlanCard: {
    opacity: 0.8,
  },
  premiumCard: {
    backgroundColor: withOpacity(PRIMARY.LIGHT, 0.1),
  },
  planHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  premiumNameContainer: {
    flexDirection: 'column',
  },
  planName: {
    ...TEXT_STYLE.TITLE,
    fontSize: 20,
    color: NEUTRAL.DARKEST,
  },
  currentBadge: {
    backgroundColor: PRIMARY.MAIN,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    marginTop: 4,
    alignSelf: 'flex-start',
  },
  currentBadgeText: {
    ...TEXT_STYLE.CAPTION,
    color: PRIMARY.CONTRAST,
    fontWeight: 'bold',
    fontSize: 10,
  },
  planPrice: {
    ...TEXT_STYLE.TITLE,
    color: NEUTRAL.DARKEST,
  },
  planPeriod: {
    ...TEXT_STYLE.CAPTION,
    color: NEUTRAL.DARK,
    textAlign: 'right',
  },
  planFeatures: {
    marginBottom: 16,
  },
  featureItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  featureIcon: {
    ...TEXT_STYLE.BODY,
    color: PRIMARY.MAIN,
    marginRight: 8,
    fontWeight: 'bold',
  },
  featureText: {
    ...TEXT_STYLE.BODY,
    color: NEUTRAL.DARKER,
  },
  planButton: {
    alignSelf: 'flex-start',
  },
  subscriptionDetails: {
    margin: 16,
    padding: 16,
    backgroundColor: NEUTRAL.LIGHTER,
    borderRadius: 8,
  },
  detailsTitle: {
    ...TEXT_STYLE.SUBTITLE,
    fontSize: 16,
    color: NEUTRAL.DARKEST,
    marginBottom: 12,
  },
  detailItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  detailLabel: {
    ...TEXT_STYLE.BODY,
    color: NEUTRAL.DARK,
  },
  detailValue: {
    ...TEXT_STYLE.BODY_BOLD,
    color: NEUTRAL.DARKEST,
  },
  termsContainer: {
    padding: 16,
    marginBottom: 32,
  },
  termsText: {
    ...TEXT_STYLE.CAPTION,
    color: NEUTRAL.DARK,
    textAlign: 'center',
  },
});

export default SubscriptionScreen;