// Home Screen for Fashion Insight App
import React, { useEffect } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  ScrollView, 
  TouchableOpacity,
  Image,
  RefreshControl
} from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NEUTRAL, PRIMARY, SECONDARY, withOpacity } from '../constants/colors';
import { TEXT_STYLE } from '../constants/typography';
import { fetchOutfitHistory } from '../store/slices/outfitSlice';
import Button from '../components/common/Button';
import Card from '../components/common/Card';
import AdBanner from '../components/common/AdBanner';
import OutfitCard from '../components/outfit/OutfitCard';

/**
 * Home screen component
 * The main landing screen users see after logging in
 */
const HomeScreen = ({ navigation }) => {
  // Redux
  const dispatch = useDispatch();
  const { user } = useSelector(state => state.auth);
  const { analysisList, isLoading } = useSelector(state => state.outfit);
  
  // Check if user is premium
  const isPremium = user?.subscription?.tier === 'PREMIUM';
  
  // Load recent outfits on mount
  useEffect(() => {
    loadRecentOutfits();
  }, []);
  
  // Load recent outfits
  const loadRecentOutfits = () => {
    try {
      dispatch(fetchOutfitHistory({ page: 1, limit: 3 }));
    } catch (error) {
      console.error('Failed to load outfits:', error);
      // Continue without outfits if fetching fails
    }
  };
  
  // Navigate to camera screen
  const navigateToCamera = () => {
    navigation.navigate('Camera');
  };
  
  // Navigate to outfit details
  const navigateToOutfitDetails = (outfit) => {
    if (!outfit || !outfit.id) {
      console.warn('Invalid outfit data for navigation');
      return;
    }
    navigation.navigate('Insights', {
      screen: 'InsightDetails',
      params: { outfitId: outfit.id }
    });
  };
  
  // Navigate to all outfits
  const navigateToAllOutfits = () => {
    navigation.navigate('Insights');
  };
  
  // Navigate to subscription screen
  const navigateToSubscription = () => {
    navigation.navigate('Profile', {
      screen: 'Subscription'
    });
  };
  
  // Render the welcome section
  const renderWelcomeSection = () => {
    const firstName = user?.name ? user.name.split(' ')[0] : 'there';
    
    return (
      <View style={styles.welcomeSection}>
        <View style={styles.welcomeTextContainer}>
          <Text style={styles.welcomeText}>
            Hello, {firstName}
          </Text>
          <Text style={styles.welcomeSubtext}>
            What outfit would you like to analyze today?
          </Text>
        </View>
        
        <Button
          text="Take Photo"
          variant="primary"
          onPress={navigateToCamera}
          style={styles.cameraButton}
        />
      </View>
    );
  };
  
  // Render recent outfits section
  const renderRecentOutfits = () => {
    if (!analysisList || analysisList.length === 0) {
      return (
        <View style={styles.emptyOutfitsContainer}>
          <Text style={styles.emptyOutfitsText}>
            You haven't analyzed any outfits yet.
          </Text>
          <Button
            text="Analyze Your First Outfit"
            variant="primary"
            onPress={navigateToCamera}
            style={styles.emptyActionButton}
          />
        </View>
      );
    }
    
    return (
      <View style={styles.recentOutfitsContainer}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Recent Outfits</Text>
          <TouchableOpacity onPress={navigateToAllOutfits}>
            <Text style={styles.sectionLink}>See All</Text>
          </TouchableOpacity>
        </View>
        
        {analysisList.slice(0, 3).map((outfit) => (
          <OutfitCard
            key={outfit.id || `outfit-${Math.random()}`}
            outfit={outfit}
            onPress={() => navigateToOutfitDetails(outfit)}
          />
        ))}
      </View>
    );
  };
  
  // Render subscription promo for free users
  const renderSubscriptionPromo = () => {
    if (isPremium) return null;
    
    return (
      <Card style={styles.subscriptionCard}>
        <View style={styles.subscriptionContent}>
          <View style={styles.subscriptionTextContainer}>
            <Text style={styles.subscriptionTitle}>
              Upgrade to Premium
            </Text>
            <Text style={styles.subscriptionDescription}>
              Get unlimited outfit analyses, advanced style recommendations, and remove ads.
            </Text>
          </View>
          
          <Button
            text="Upgrade"
            variant="premium"
            size="small"
            onPress={navigateToSubscription}
          />
        </View>
      </Card>
    );
  };
  
  // Render ad banner for free users
  const renderAdBanner = () => {
    if (isPremium) return null;
    
    return (
      <AdBanner
        type="standard"
        title="Improve Your Style"
        description="Discover the latest fashion trends for this season."
        ctaText="Learn More"
        closeable
      />
    );
  };
  
  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.contentContainer}
        refreshControl={
          <RefreshControl
            refreshing={isLoading}
            onRefresh={loadRecentOutfits}
            colors={[PRIMARY.MAIN]}
            tintColor={PRIMARY.MAIN}
          />
        }
      >
        {/* Welcome section */}
        {renderWelcomeSection()}
        
        {/* Ad banner (free users only) */}
        {renderAdBanner()}
        
        {/* Recent outfits */}
        {renderRecentOutfits()}
        
        {/* Subscription promo (free users only) */}
        {renderSubscriptionPromo()}
        
        {/* Tips section */}
        <Card 
          title="Style Tip" 
          style={styles.tipCard}
        >
          <Text style={styles.tipText}>
            Consider the "rule of thirds" when choosing an outfit - divide your body into thirds and vary colors/textures across these sections for a balanced look.
          </Text>
        </Card>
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
  contentContainer: {
    padding: 16,
    paddingBottom: 32,
  },
  welcomeSection: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  welcomeTextContainer: {
    flex: 1,
  },
  welcomeText: {
    ...TEXT_STYLE.TITLE,
    color: NEUTRAL.DARKEST,
  },
  welcomeSubtext: {
    ...TEXT_STYLE.BODY,
    color: NEUTRAL.DARK,
    marginTop: 4,
  },
  cameraButton: {
    marginLeft: 16,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  sectionTitle: {
    ...TEXT_STYLE.SUBTITLE,
    color: NEUTRAL.DARKEST,
  },
  sectionLink: {
    ...TEXT_STYLE.BUTTON,
    color: PRIMARY.MAIN,
    fontSize: 14,
  },
  recentOutfitsContainer: {
    marginBottom: 24,
  },
  emptyOutfitsContainer: {
    alignItems: 'center',
    backgroundColor: NEUTRAL.LIGHTER,
    borderRadius: 8,
    padding: 24,
    marginBottom: 24,
  },
  emptyOutfitsText: {
    ...TEXT_STYLE.BODY,
    color: NEUTRAL.DARK,
    textAlign: 'center',
    marginBottom: 16,
  },
  emptyActionButton: {
    minWidth: 200,
  },
  subscriptionCard: {
    marginBottom: 24,
    backgroundColor: withOpacity(PRIMARY.LIGHT, 0.2),
    borderColor: PRIMARY.LIGHT,
    borderWidth: 1,
  },
  subscriptionContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  subscriptionTextContainer: {
    flex: 1,
    marginRight: 16,
  },
  subscriptionTitle: {
    ...TEXT_STYLE.SUBTITLE,
    color: PRIMARY.DARK,
    marginBottom: 4,
  },
  subscriptionDescription: {
    ...TEXT_STYLE.BODY,
    color: NEUTRAL.DARKER,
  },
  tipCard: {
    marginBottom: 24,
  },
  tipText: {
    ...TEXT_STYLE.BODY,
    color: NEUTRAL.DARKER,
  },
});

export default HomeScreen;