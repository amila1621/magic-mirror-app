import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  FlatList,
  SafeAreaView,
  StatusBar,
  ActivityIndicator
} from 'react-native';
import { COLORS } from '../constants/colors';
import { SCREENS } from '../constants/routes';
import { useAuthStore } from '../store/zustand';
import { 
  CameraIcon, 
  LookbookIcon, 
  StyleIcon,
  ArrowRightIcon,
  HomeIcon,
  AddIcon,
  ColorLensIcon,
  TrendingUpIcon
} from '../utils/MaterialIcons';

// Mock data - would come from API in a real app
const FEATURED_OUTFITS = [
  {
    id: '1',
    title: 'Summer Casual',
    description: 'Perfect for weekend brunch',
    image: require('../assets/images/outfit-placeholder.png'),
    matchScore: 87
  },
  {
    id: '2',
    title: 'Office Chic',
    description: 'Professional and stylish',
    image: require('../assets/images/outfit-placeholder.png'),
    matchScore: 92
  },
  {
    id: '3',
    title: 'Evening Elegance',
    description: 'For special occasions',
    image: require('../assets/images/outfit-placeholder.png'),
    matchScore: 79
  }
];

const STYLE_INSPIRATION = [
  {
    id: '1',
    title: 'Minimalist',
    image: require('../assets/images/outfit-placeholder.png'),
  },
  {
    id: '2',
    title: 'Bohemian',
    image: require('../assets/images/outfit-placeholder.png'),
  },
  {
    id: '3',
    title: 'Streetwear',
    image: require('../assets/images/outfit-placeholder.png'),
  },
  {
    id: '4',
    title: 'Classic',
    image: require('../assets/images/outfit-placeholder.png'),
  }
];

const COLOR_TRENDS = [
  { id: '1', name: 'Coral', color: COLORS.primary },
  { id: '2', name: 'Mint', color: COLORS.mint },
  { id: '3', name: 'Periwinkle', color: COLORS.periwinkle },
  { id: '4', name: 'Mulberry', color: COLORS.accent },
  { id: '5', name: 'Deep Teal', color: COLORS.deepTeal }
];

const HomeScreen = ({ navigation }) => {
  const [isLoading, setIsLoading] = useState(true);
  const { user: profile } = useAuthStore();

  useEffect(() => {
    // Simulate API loading
    const timer = setTimeout(() => {
      setIsLoading(false);
    }, 1500);

    return () => clearTimeout(timer);
  }, []);

  const renderOutfitCard = ({ item }) => (
    <TouchableOpacity 
      style={styles.outfitCard}
      onPress={() => navigation.navigate(SCREENS.OUTFIT_DETAILS, { outfitId: item.id })}
    >
      <Image source={item.image} style={styles.outfitImage} resizeMode="cover" />
      <View style={styles.outfitDetails}>
        <Text style={styles.outfitTitle}>{item.title}</Text>
        <Text style={styles.outfitDescription}>{item.description}</Text>
        <View style={styles.matchScoreContainer}>
          <Text style={styles.matchScoreText}>{item.matchScore}% Match</Text>
        </View>
      </View>
    </TouchableOpacity>
  );

  const renderStyleCard = ({ item }) => (
    <TouchableOpacity 
      style={styles.styleCard}
      onPress={() => navigation.navigate(SCREENS.STYLE_INSPIRATION, { styleId: item.id })}
    >
      <Image source={item.image} style={styles.styleImage} resizeMode="cover" />
      <View style={styles.styleGradient}>
        <Text style={styles.styleTitle}>{item.title}</Text>
      </View>
    </TouchableOpacity>
  );

  const renderColorTrend = ({ item }) => (
    <TouchableOpacity 
      style={[styles.colorTrendPill, { backgroundColor: item.color }]}
      onPress={() => navigation.navigate(SCREENS.COLOR_TRENDS, { colorId: item.id })}
    >
      <Text style={styles.colorTrendText}>{item.name}</Text>
    </TouchableOpacity>
  );

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.primary} />
        <Text style={styles.loadingText}>Loading your personalized dashboard...</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.background} />
      
      <ScrollView showsVerticalScrollIndicator={false}>
        {/* Header Section */}
        <View style={styles.header}>
          <View>
            <Text style={styles.greeting}>Hello, {profile?.name || 'Fashion Lover'}!</Text>
            <Text style={styles.subGreeting}>Let's explore your style today</Text>
          </View>
          <TouchableOpacity 
            style={styles.profileButton}
            onPress={() => navigation.navigate(SCREENS.PROFILE)}
          >
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{profile?.name?.charAt(0) || 'U'}</Text>
            </View>
          </TouchableOpacity>
        </View>
        
        {/* Banner - Premium Promotion */}
        <TouchableOpacity 
          style={styles.premiumBanner}
          onPress={() => navigation.navigate(SCREENS.SUBSCRIPTION)}
        >
          <View style={styles.premiumContent}>
            <Text style={styles.premiumTitle}>Upgrade to Premium</Text>
            <Text style={styles.premiumDescription}>Get unlimited outfit analyses and personalized style tips</Text>
          </View>
          <TouchableOpacity 
            style={styles.premiumButton}
            onPress={() => navigation.navigate(SCREENS.SUBSCRIPTION)}
          >
            <Text style={styles.premiumButtonText}>Upgrade</Text>
          </TouchableOpacity>
        </TouchableOpacity>
        
        {/* Quick Actions */}
        <View style={styles.quickActions}>
          <TouchableOpacity 
            style={[styles.actionButton, styles.mainAction]}
            onPress={() => navigation.navigate(SCREENS.CAMERA)}
          >
            <View style={styles.actionIcon}>
              <CameraIcon />
            </View>
            <Text style={styles.actionText}>Analyze Outfit</Text>
          </TouchableOpacity>
          
          <View style={styles.minorActionsRow}>
            <TouchableOpacity 
              style={styles.actionButton}
              onPress={() => navigation.navigate(SCREENS.LOOKBOOK)}
            >
              <View style={[styles.actionIcon, styles.secondaryActionIcon]}>
                <LookbookIcon />
              </View>
              <Text style={styles.actionText}>My Lookbook</Text>
            </TouchableOpacity>
            
            <TouchableOpacity 
              style={styles.actionButton}
              onPress={() => navigation.navigate(SCREENS.INSIGHTS)}
            >
              <View style={[styles.actionIcon, styles.secondaryActionIcon]}>
                <StyleIcon />
              </View>
              <Text style={styles.actionText}>Style Insights</Text>
            </TouchableOpacity>
          </View>
        </View>
        
        {/* Your Outfits Section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Your Recent Outfits</Text>
            <TouchableOpacity 
              style={styles.seeAllButton}
              onPress={() => navigation.navigate(SCREENS.LOOKBOOK)}
            >
              <Text style={styles.seeAllText}>See All</Text>
              <ArrowRightIcon size={16} color={COLORS.primary} />
            </TouchableOpacity>
          </View>
          
          <FlatList
            data={FEATURED_OUTFITS}
            keyExtractor={(item) => item.id}
            renderItem={renderOutfitCard}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.outfitList}
            ListEmptyComponent={
              <View style={styles.emptyListContainer}>
                <Text style={styles.emptyListText}>No outfits yet. Add your first one!</Text>
                <TouchableOpacity 
                  style={styles.emptyListButton}
                  onPress={() => navigation.navigate(SCREENS.CAMERA)}
                >
                  <Text style={styles.emptyListButtonText}>Add Outfit</Text>
                </TouchableOpacity>
              </View>
            }
          />
        </View>
        
        {/* Style Inspiration Section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Style Inspiration</Text>
            <TouchableOpacity 
              style={styles.seeAllButton}
              onPress={() => navigation.navigate(SCREENS.STYLE_INSPIRATION)}
            >
              <Text style={styles.seeAllText}>Explore</Text>
              <ArrowRightIcon size={16} color={COLORS.primary} />
            </TouchableOpacity>
          </View>
          
          <FlatList
            data={STYLE_INSPIRATION}
            keyExtractor={(item) => item.id}
            renderItem={renderStyleCard}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.styleList}
          />
        </View>
        
        {/* Color Trends Section */}
        <View style={[styles.section, styles.lastSection]}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Trending Colors</Text>
            <TouchableOpacity 
              style={styles.seeAllButton}
              onPress={() => navigation.navigate(SCREENS.COLOR_TRENDS)}
            >
              <Text style={styles.seeAllText}>See All</Text>
              <ArrowRightIcon size={16} color={COLORS.primary} />
            </TouchableOpacity>
          </View>
          
          <FlatList
            data={COLOR_TRENDS}
            keyExtractor={(item) => item.id}
            renderItem={renderColorTrend}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.colorTrendsList}
          />
        </View>
        
        {/* Developer Test Section - Only visible in development */}
        {__DEV__ && (
          <View style={[styles.section, styles.lastSection, styles.devSection]}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Developer Tests</Text>
            </View>
            
            <View style={styles.devButtonContainer}>
              <TouchableOpacity 
                style={styles.devButton}
                onPress={() => navigation.navigate(SCREENS.CONNECTION_TEST)}
              >
                <Text style={styles.devButtonText}>Connection Test</Text>
              </TouchableOpacity>
              
              <TouchableOpacity 
                style={styles.devButton}
                onPress={() => navigation.navigate(SCREENS.API_TEST)}
              >
                <Text style={styles.devButtonText}>API Test</Text>
              </TouchableOpacity>
            </View>
          </View>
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
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.background,
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: COLORS.text.secondary,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 16,
  },
  greeting: {
    fontSize: 24,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 4,
  },
  subGreeting: {
    fontSize: 16,
    color: COLORS.text.secondary,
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
    backgroundColor: COLORS.mint,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.deepTeal,
  },
  premiumBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.deepTeal,
    marginHorizontal: 20,
    marginVertical: 16,
    borderRadius: 12,
    padding: 16,
    elevation: 2,
  },
  premiumContent: {
    flex: 1,
    marginRight: 16,
  },
  premiumTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.white,
    marginBottom: 4,
  },
  premiumDescription: {
    fontSize: 14,
    color: COLORS.white,
    opacity: 0.8,
  },
  premiumButton: {
    backgroundColor: COLORS.white,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  premiumButtonText: {
    fontSize: 14,
    fontWeight: 'bold',
    color: COLORS.deepTeal,
  },
  quickActions: {
    marginHorizontal: 20,
    marginBottom: 24,
  },
  mainAction: {
    backgroundColor: COLORS.primary,
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
    elevation: 2,
    flexDirection: 'row',
  },
  actionButton: {
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
  },
  actionIcon: {
    height: 48,
    width: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  secondaryActionIcon: {
    backgroundColor: COLORS.mint + '40', // 40% opacity
  },
  actionIconText: {
    fontSize: 24,
  },
  actionText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text.primary,
  },
  minorActionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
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
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: COLORS.text.primary,
  },
  seeAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  seeAllText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.primary,
    marginRight: 4,
  },
  outfitList: {
    paddingLeft: 20,
    paddingRight: 4,
  },
  styleList: {
    paddingLeft: 20,
    paddingRight: 4,
  },
  colorTrendsList: {
    paddingLeft: 20,
    paddingRight: 4,
  },
  outfitCard: {
    width: 280,
    borderRadius: 12,
    backgroundColor: COLORS.white,
    marginRight: 16,
    overflow: 'hidden',
    elevation: 3,
    boxShadow: '0px 1px 2.22px rgba(0, 0, 0, 0.22)',
  },
  outfitImage: {
    width: '100%',
    height: 180,
    backgroundColor: COLORS.secondary, // Placeholder color
  },
  outfitDetails: {
    padding: 12,
  },
  outfitTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 4,
  },
  outfitDescription: {
    fontSize: 14,
    color: COLORS.text.secondary,
    marginBottom: 8,
  },
  matchScoreContainer: {
    backgroundColor: COLORS.mint + '30', // 30% opacity
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  matchScoreText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.deepTeal,
  },
  styleCard: {
    width: 160,
    height: 200,
    borderRadius: 12,
    overflow: 'hidden',
    marginRight: 16,
    position: 'relative',
  },
  styleImage: {
    width: '100%',
    height: '100%',
    backgroundColor: COLORS.secondary, // Placeholder color
  },
  styleGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: 16,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  styleTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: COLORS.white,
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
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.white,
    textShadow: '0px 1px 2px rgba(0, 0, 0, 0.25)',
  },
  emptyListContainer: {
    width: 280,
    height: 180,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.secondary,
    borderRadius: 12,
    paddingHorizontal: 20,
  },
  emptyListText: {
    fontSize: 16,
    textAlign: 'center',
    color: COLORS.text.secondary,
    marginBottom: 16,
  },
  emptyListButton: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  emptyListButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.white,
  },
  // Developer test section styles
  devSection: {
    backgroundColor: '#f8f9fa',
    marginHorizontal: 20,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e9ecef',
    padding: 16,
  },
  devButtonContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  devButton: {
    backgroundColor: COLORS.primary,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    marginHorizontal: 8,
    flex: 1,
    alignItems: 'center',
  },
  devButtonText: {
    color: COLORS.white,
    fontWeight: '600',
    fontSize: 14,
  },
});

export default HomeScreen;