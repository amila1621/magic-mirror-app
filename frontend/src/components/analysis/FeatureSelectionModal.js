import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Dimensions
} from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { COLORS } from '../../constants/colors';
import Logger from '../../utils/logger';
import MultiAIAnalysisApi from '../../api/multiAIAnalysisApi';

const { width, height } = Dimensions.get('window');

const FEATURE_TYPES = {
  QUICK_SCORE: {
    id: 'quick_score',
    title: 'Quick Score',
    icon: 'flash',         // mdi:flash
    description: 'Instant outfit rating and basic tips',
    processingTime: '~1 sec',
    tier: 'FREE',
    color: COLORS.success,
    gradient: ['#4CAF50', '#66BB6A'],
    features: ['Overall compatibility score', 'Color harmony analysis', 'Basic styling tips']
  },
  DETAILED_ANALYSIS: {
    id: 'detailed_analysis',
    title: 'Detailed Analysis',
    icon: 'clipboard-text-outline',
    description: 'AI stylist insights and recommendations',
    processingTime: '~4 sec',
    tier: 'PREMIUM',
    color: COLORS.primary,
    gradient: ['#2196F3', '#42A5F5'],
    features: ['Personal style assessment', 'Trend alignment', 'Detailed recommendations', 'Occasion guidance']
  },
  STYLE_SEARCH: {
    id: 'style_search',
    title: 'Style Search',
    icon: 'image-search-outline',
    description: 'Find similar outfits and inspiration',
    processingTime: '~2 sec',
    tier: 'FREE',
    color: COLORS.secondary,
    gradient: ['#9C27B0', '#BA68C8'],
    features: ['Similar outfit discovery', 'Style inspiration', 'Visual search']
  },
  VIRTUAL_TRYON: {
    id: 'virtual_tryon',
    title: 'Virtual Try-On',
    icon: 'hanger',
    description: 'See how items look on you',
    processingTime: '~15 sec',
    tier: 'PREMIUM',
    color: COLORS.accent,
    gradient: ['#FF5722', '#FF7043'],
    features: ['Realistic try-on visualization', 'Fit preview', 'Multiple angles']
  }
};

const FeatureSelectionModal = ({ 
  visible, 
  onClose, 
  onSelectFeature, 
  imageUri,
  userSubscription = 'free',
  quotaStatus = null 
}) => {
  const [selectedFeature, setSelectedFeature] = useState(null);
  const [quotas, setQuotas] = useState({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (visible) {
      loadQuotaStatus();
    }
  }, [visible]);

  const loadQuotaStatus = async () => {
    try {
      setLoading(true);
      const status = quotaStatus || await MultiAIAnalysisApi.getQuotaStatus();
      
      const quotaMap = {};
      status.quotas?.forEach(quota => {
        quotaMap[quota.feature_type] = {
          used: quota.used_count || 0,
          limit: quota.quota_limit || 0,
          remaining: Math.max(0, (quota.quota_limit || 0) - (quota.used_count || 0)),
          resetDate: quota.next_reset_date
        };
      });
      
      setQuotas(quotaMap);
      Logger.debug('Quota status loaded:', quotaMap);
    } catch (error) {
      Logger.error('Failed to load quota status:', error);
      // Set default quotas for free tier
      setQuotas({
        quick_score: { used: 0, limit: 10, remaining: 10 },
        detailed_analysis: { used: 0, limit: 3, remaining: 3 },
        style_search: { used: 0, limit: 20, remaining: 20 },
        virtual_tryon: { used: 0, limit: 1, remaining: 1 }
      });
    } finally {
      setLoading(false);
    }
  };

  const isFeatureAvailable = (featureType) => {
    // Gate virtual try-on as coming soon
    if (featureType === 'virtual_tryon') {
      return { available: false, reason: 'coming_soon' };
    }

    const feature = FEATURE_TYPES[featureType.toUpperCase()];
    const quota = quotas[featureType.id] || { remaining: 0 };

    // Check subscription requirement
    if (feature.tier === 'PREMIUM' && userSubscription === 'free') {
      return { available: false, reason: 'premium_required' };
    }

    // Check quota
    if (quota.remaining <= 0) {
      return { available: false, reason: 'quota_exceeded' };
    }

    return { available: true };
  };

  const handleFeatureSelect = (featureId) => {
    const availability = isFeatureAvailable(featureId);
    
    if (!availability.available) {
      if (availability.reason === 'coming_soon') {
        Logger.info('Coming soon feature tapped:', featureId);
        return;
      } else if (availability.reason === 'premium_required') {
        // Show premium upgrade prompt
        Logger.info('Premium feature selected by free user');
        return;
      } else if (availability.reason === 'quota_exceeded') {
        // Show quota exceeded message
        Logger.info('Quota exceeded for feature:', featureId);
        return;
      }
    }
    
    setSelectedFeature(featureId);
    onSelectFeature(featureId);
  };

  const renderFeatureCard = (featureKey) => {
    const feature = FEATURE_TYPES[featureKey];
    const quota = quotas[feature.id] || { used: 0, limit: 0, remaining: 0 };
    const availability = isFeatureAvailable(feature.id);
    
    const isPremium = feature.tier === 'PREMIUM';
    const isUnavailable = !availability.available;
    const opacity = isUnavailable ? 0.6 : 1;

    return (
      <TouchableOpacity
        key={feature.id}
        style={[styles.featureCard, { opacity }]}
        onPress={() => handleFeatureSelect(feature.id)}
        disabled={isUnavailable}
        activeOpacity={0.8}
      >
        <LinearGradient
          colors={feature.gradient}
          style={styles.featureGradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
        >
          <View style={styles.featureHeader}>
            <View style={styles.featureIconContainer}>
              <MaterialCommunityIcons 
                name={feature.icon} 
                size={24} 
                color="white" 
              />
            </View>
            
            <View style={styles.featureInfo}>
              <Text style={styles.featureTitle}>{feature.title}</Text>
              <Text style={styles.featureTime}>{feature.processingTime}</Text>
            </View>
            
            <View style={[
              styles.tierBadge, 
              { backgroundColor: isPremium ? '#FFD700' : '#4CAF50' }
            ]}>
              <Text style={styles.tierText}>{feature.tier}</Text>
            </View>
          </View>
          
          <Text style={styles.featureDescription}>{feature.description}</Text>
          
          {/* Quota Status */}
          <View style={styles.quotaContainer}>
            <View style={styles.quotaBar}>
              <View 
                style={[
                  styles.quotaProgress, 
                  { 
                    width: `${Math.max(0, Math.min(100, (quota.used / quota.limit) * 100))}%`,
                    backgroundColor: quota.remaining > 0 ? '#4CAF50' : '#FF5722'
                  }
                ]} 
              />
            </View>
            <Text style={styles.quotaText}>
              {availability.available
                ? `${quota.remaining} of ${quota.limit} remaining`
                : availability.reason === 'coming_soon'
                  ? 'Coming soon'
                  : availability.reason === 'quota_exceeded'
                  ? 'Daily limit reached'
                  : 'Premium required'
              }
            </Text>
          </View>
          
          {/* Feature List */}
          <View style={styles.featureList}>
            {feature.features.slice(0, 2).map((item, index) => (
              <View key={index} style={styles.featureItem}>
                <MaterialCommunityIcons name="check-circle" size={14} color="white" />
                <Text style={styles.featureItemText}>{item}</Text>
              </View>
            ))}
            {feature.features.length > 2 && (
              <Text style={styles.moreFeatures}>+{feature.features.length - 2} more</Text>
            )}
          </View>
          
          {isUnavailable && (
            <View style={styles.unavailableOverlay}>
              <MaterialCommunityIcons
                name={
                  availability.reason === 'coming_soon' ? 'clock-outline' :
                  availability.reason === 'premium_required' ? 'diamond' : 'time'
                }
                size={20}
                color="white"
              />
              <Text style={styles.unavailableText}>
                {availability.reason === 'coming_soon' ? 'Coming Soon' :
                 availability.reason === 'premium_required' ? 'Upgrade to Premium' : 'Quota Exceeded'}
              </Text>
            </View>
          )}
        </LinearGradient>
      </TouchableOpacity>
    );
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <BlurView intensity={95} style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Choose Your Analysis</Text>
          <TouchableOpacity onPress={onClose} style={styles.closeButton}>
            <MaterialCommunityIcons name="close" size={24} color={COLORS.text} />
          </TouchableOpacity>
        </View>
        
        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={COLORS.primary} />
            <Text style={styles.loadingText}>Loading your quotas...</Text>
          </View>
        ) : (
          <ScrollView 
            style={styles.scrollView} 
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {Object.keys(FEATURE_TYPES).map(renderFeatureCard)}
            
            {/* Premium Upgrade Banner */}
            {userSubscription === 'free' && (
              <TouchableOpacity style={styles.upgradeBanner}>
                <LinearGradient
                  colors={['#FFD700', '#FFA000']}
                  style={styles.upgradeGradient}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                >
                  <MaterialCommunityIcons name="crown-outline" size={24} color="white" />
                  <View style={styles.upgradeContent}>
                    <Text style={styles.upgradeTitle}>Unlock Premium Features</Text>
                    <Text style={styles.upgradeDescription}>
                      Get unlimited detailed analysis and virtual try-on
                    </Text>
                  </View>
                  <MaterialCommunityIcons name="arrow-right" size={20} color="white" />
                </LinearGradient>
              </TouchableOpacity>
            )}
          </ScrollView>
        )}
      </BlurView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.1)'
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 60,
    paddingBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.1)'
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: COLORS.text,
  },
  closeButton: {
    padding: 8,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.1)'
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center'
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: COLORS.textSecondary,
  },
  scrollView: {
    flex: 1
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 40
  },
  featureCard: {
    marginBottom: 16,
    borderRadius: 16,
    overflow: 'hidden',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4
  },
  featureGradient: {
    padding: 20
  },
  featureHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12
  },
  featureIconContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center'
  },
  featureInfo: {
    flex: 1,
    marginLeft: 12
  },
  featureTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: 'white'
  },
  featureTime: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.8)',
    marginTop: 2
  },
  tierBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12
  },
  tierText: {
    fontSize: 12,
    fontWeight: '600',
    color: 'white'
  },
  featureDescription: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.9)',
    marginBottom: 16,
    lineHeight: 20
  },
  quotaContainer: {
    marginBottom: 16
  },
  quotaBar: {
    height: 4,
    backgroundColor: 'rgba(255,255,255,0.3)',
    borderRadius: 2,
    marginBottom: 8
  },
  quotaProgress: {
    height: '100%',
    borderRadius: 2
  },
  quotaText: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.8)'
  },
  featureList: {
    marginBottom: 12
  },
  featureItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4
  },
  featureItemText: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.9)',
    marginLeft: 8
  },
  moreFeatures: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.7)',
    fontStyle: 'italic',
    marginLeft: 22
  },
  unavailableOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 16
  },
  unavailableText: {
    color: 'white',
    fontSize: 14,
    fontWeight: '600',
    marginTop: 8
  },
  upgradeBanner: {
    marginTop: 20,
    borderRadius: 16,
    overflow: 'hidden'
  },
  upgradeGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 20
  },
  upgradeContent: {
    flex: 1,
    marginLeft: 12
  },
  upgradeTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: 'white'
  },
  upgradeDescription: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.9)',
    marginTop: 2
  }
});

export default FeatureSelectionModal;