import React, { useState, useEffect, useCallback } from 'react';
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
  ActivityIndicator,
  Linking
} from 'react-native';
import { COLORS } from '../constants/colors';
import { SCREENS } from '../constants/routes';
import { useAuthStore } from '../store/zustand';
import { 
  CameraIcon, 
  LookbookIcon, 
  StyleIcon,
  ArrowRightIcon
} from '../utils/Icons';
import { fetchStyleInspiration } from '../services/unsplashService';
import { PremiumBanner } from '../components/premium';
import outfitApi from '../api/outfitApi';

// Mock data for styles (will be fetched from real API when available)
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
  },
  {
    id: '5',
    title: 'Preppy',
    image: require('../assets/images/outfit-placeholder.png'),
  },
  {
    id: '6',
    title: 'Vintage',
    image: require('../assets/images/outfit-placeholder.png'),
  },
  {
    id: '7',
    title: 'Athleisure',
    image: require('../assets/images/outfit-placeholder.png'),
  },
  {
    id: '8',
    title: 'Casual Chic',
    image: require('../assets/images/outfit-placeholder.png'),
  },
  {
    id: '9',
    title: 'Glam',
    image: require('../assets/images/outfit-placeholder.png'),
  },
  {
    id: '10',
    title: 'Edgy',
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

const STYLE_CATEGORIES = ['Minimalist', 'Bohemian', 'Streetwear', 'Classic', 'Preppy', 
                          'Vintage', 'Athleisure', 'Casual Chic', 'Glam', 'Edgy'];

const HomeScreen = ({ navigation }) => {
  const [isLoading, setIsLoading] = useState(true);
  const { user: profile } = useAuthStore();
  const [styleInspirationData, setStyleInspirationData] = useState([]);
  const [styleInspirationPage, setStyleInspirationPage] = useState(1);
  const [loadingMoreStyles, setLoadingMoreStyles] = useState(false);
  const [styleInspirationEndReached, setStyleInspirationEndReached] = useState(false);
  const [featuredOutfits, setFeaturedOutfits] = useState([]);
  const [loadingOutfits, setLoadingOutfits] = useState(true);
  const [outfitsError, setOutfitsError] = useState(null);
  const ITEMS_PER_PAGE = 4;

  useEffect(() => {
    // Load initial data
    fetchUserOutfits();
    loadStyleInspirationData(1);
  }, []);

  // Fetch real user outfits from the API
  const fetchUserOutfits = async () => {
    try {
      setLoadingOutfits(true);
      setOutfitsError(null);
      
      const response = await outfitApi.getOutfits();
      console.log('Outfits API response:', response); // Add debug logging
      
      // Process the API response
      if (response && response.data && response.data.success && Array.isArray(response.data.data.data)) {
        // Extract outfits from nested response structure
        let outfitsData = response.data.data.data || [];
        
        // Sort by most recent first and limit to 3 for featured section
        outfitsData = outfitsData
          .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
          .slice(0, 3);
        
        // Transform to match the UI format needed
        const formattedOutfits = outfitsData.map(outfit => ({
          id: outfit.id,
          title: outfit.title || 'My Outfit',
          description: outfit.analysis_summary || 'Outfit analysis',
          image: { uri: outfit.image_path || outfit.image_url },
          matchScore: outfit.match_score || Math.floor(Math.random() * 30) + 70, // If no real score, generate one
          created_at: outfit.created_at
        }));
        
        setFeaturedOutfits(formattedOutfits);
      } else if (response && response.data) {
        // Alternative response format - ensure outfits is an array
        const outfitsData = Array.isArray(response.data) ? response.data : [];
        
        if (outfitsData.length > 0) {
          const formattedOutfits = outfitsData.slice(0, 3).map(outfit => ({
            id: outfit.id,
            title: outfit.title || 'My Outfit',
            description: outfit.analysis_summary || 'Outfit analysis',
            image: { uri: outfit.image_path || outfit.image_url },
            matchScore: outfit.match_score || Math.floor(Math.random() * 30) + 70,
            created_at: outfit.created_at
          }));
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
      console.error('Error fetching user outfits:', error);
      setOutfitsError('Failed to load your outfits.');
      setFeaturedOutfits([]);
    } finally {
      setLoadingOutfits(false);
      setIsLoading(false); // Complete the overall loading state
    }
  };

  useEffect(() => {
    // Simulate API loading if nothing else is loading
    if (!loadingOutfits && featuredOutfits.length === 0) {
      const timer = setTimeout(() => {
        setIsLoading(false);
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [loadingOutfits, featuredOutfits]);

  // Function to load more style inspiration data when reaching end of list
  const loadMoreStylesOnScroll = () => {
    if (!loadingMoreStyles && !styleInspirationEndReached) {
      loadStyleInspirationData(styleInspirationPage + 1);
    }
  };

  useEffect(() => {
    // Add scroll event listener to the main ScrollView
    const scrollViewRef = React.createRef();
    // We'll use a different approach instead of event listeners
  }, []);

  const loadStyleInspirationData = useCallback(async (page) => {
    // Start loading state
    setLoadingMoreStyles(true);
    
    try {
      // Get user gender to personalize results
      const gender = profile?.gender || '';
      // Build a gender-specific query if user has specified gender
      let genderQuery = '';
      if (gender === 'male') {
        genderQuery = 'men';
      } else if (gender === 'female') {
        genderQuery = 'women';
      }
      
      // Create a more specific query format to ensure proper gender filtering
      const queryString = genderQuery 
        ? `${genderQuery} fashion style` 
        : 'fashion style';
        
      console.log("HomeScreen - Using query for style inspiration:", queryString);
      
      // Make the API call to Unsplash with gender-specific query
      const response = await fetchStyleInspiration({
        query: queryString,
        page: page,
        perPage: ITEMS_PER_PAGE
      });
      
      // Process the results into our app's format
      const newItems = response.results.map((item, index) => ({
        id: item.id,
        title: STYLE_CATEGORIES[(page - 1) * ITEMS_PER_PAGE + index % STYLE_CATEGORIES.length],
        image: { uri: item.urls.regular },
        user: item.user.name,
        unsplashLink: item.links.html
      }));
      
      // If no new items or we've reached the end of the data
      if (newItems.length === 0) {
        setStyleInspirationEndReached(true);
        setLoadingMoreStyles(false);
        return;
      }
      
      // Update state with new items
      if (page === 1) {
        setStyleInspirationData(newItems);
      } else {
        setStyleInspirationData(prevData => [...prevData, ...newItems]);
      }
      
      setStyleInspirationPage(page);
      
    } catch (error) {
      console.error('Error fetching style inspiration:', error);
      // Fallback to mock data in case of error
      const startIndex = (page - 1) * ITEMS_PER_PAGE;
      const endIndex = startIndex + ITEMS_PER_PAGE;
      const newItems = STYLE_INSPIRATION.slice(startIndex, endIndex);
      
      if (page === 1) {
        setStyleInspirationData(newItems);
      } else {
        setStyleInspirationData(prevData => [...prevData, ...newItems]);
      }
    } finally {
      setLoadingMoreStyles(false);
    }
  }, [profile?.gender]);

  const handleLoadMoreStyles = useCallback(() => {
    if (!loadingMoreStyles && !styleInspirationEndReached) {
      loadStyleInspirationData(styleInspirationPage + 1);
    }
  }, [loadingMoreStyles, styleInspirationEndReached, styleInspirationPage, loadStyleInspirationData]);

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
      style={styles.styleCardVertical}
      onPress={() => navigation.navigate(SCREENS.STYLE_INSPIRATION, { styleId: item.id, styleTitle: item.title, unsplashLink: item.unsplashLink })}
    >
      <Image source={item.image} style={styles.styleImageVertical} resizeMode="cover" />
      <View style={styles.styleGradientVertical}>
        <Text style={styles.styleTitleVertical}>{item.title}</Text>
        {item.user && <Text style={styles.styleUserText}>Photo by {item.user}</Text>}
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

  const renderStyleFooter = () => {
    if (!loadingMoreStyles) return null;
    
    return (
      <View style={styles.styleLoadingFooter}>
        <ActivityIndicator size="small" color={COLORS.primary} />
        <Text style={styles.loadingMoreText}>Loading more styles...</Text>
      </View>
    );
  };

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
      
      <ScrollView 
        showsVerticalScrollIndicator={false}
        onScroll={({ nativeEvent }) => {
          // Check if we've scrolled near the bottom
          const { layoutMeasurement, contentOffset, contentSize } = nativeEvent;
          const paddingToBottom = 20;
          if (layoutMeasurement.height + contentOffset.y >= contentSize.height - paddingToBottom) {
            loadMoreStylesOnScroll();
          }
        }}
        scrollEventThrottle={400} // Throttle the scroll event
      >
        {/* Header */}
          <View style={[styles.header, { marginTop: 40 }]}>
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
          <PremiumBanner />
          
          {/* Quick Actions */}
          <View style={styles.quickActionsSection}>
            <Text style={styles.quickActionsTitle}>Quick Actions</Text>
            <View style={styles.quickActionsGrid}>
              <TouchableOpacity 
                style={[styles.actionCard, styles.primaryActionCard]}
                onPress={() => navigation.navigate(SCREENS.CAMERA)}
              >
                <View style={[styles.actionIconContainer, styles.primaryAction]}>
                  <CameraIcon size={28} color={COLORS.white} />
                </View>
                <Text style={[styles.actionCardText, styles.primaryActionText]}>Analyze Outfit</Text>
               
              </TouchableOpacity>
              
              <TouchableOpacity 
                style={styles.actionCard}
                onPress={() => navigation.navigate(SCREENS.LOOKBOOK)}
              >
                <View style={[styles.actionIconContainer, styles.secondaryAction]}>
                  <LookbookIcon />
                </View>
                <Text style={styles.actionCardText}>My Lookbook</Text>
              </TouchableOpacity>
              
              <TouchableOpacity 
                style={styles.actionCard}
                onPress={() => navigation.navigate(SCREENS.INSIGHTS)}
              >
                <View style={[styles.actionIconContainer, styles.tertiaryAction]}>
                  <StyleIcon />
                </View>
                <Text style={styles.actionCardText}>Style Insights</Text>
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
            data={featuredOutfits}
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
              onPress={() => navigation.navigate(SCREENS.STYLE_INSPIRATION, { styleTitle: 'Fashion' })}
            >
              <Text style={styles.seeAllText}>Explore</Text>
              <ArrowRightIcon size={16} color={COLORS.primary} />
            </TouchableOpacity>
          </View>
          
          <View style={styles.styleGridContainer}>
            {/* Render the styles in a grid using regular Views instead of FlatList */}
            <View style={styles.styleGridRow}>
              {styleInspirationData.map((item, index) => (
                <TouchableOpacity 
                  key={item.id}
                  style={styles.styleCardVertical}
                  onPress={() => navigation.navigate(SCREENS.STYLE_INSPIRATION, { 
                    styleId: item.id,
                    styleTitle: item.title,
                    unsplashLink: item.unsplashLink
                  })}
                >
                  <Image source={item.image} style={styles.styleImageVertical} resizeMode="cover" />
                  <View style={styles.styleGradientVertical}>
                    <Text style={styles.styleTitleVertical}>{item.title}</Text>
                    {item.user && <Text style={styles.styleUserText}>Photo by {item.user}</Text>}
                  </View>
                </TouchableOpacity>
              ))}
            </View>
            
            {/* Loading indicator */}
            {loadingMoreStyles && (
              <View style={styles.styleLoadingFooter}>
                <ActivityIndicator size="small" color={COLORS.primary} />
                <Text style={styles.loadingMoreText}>Loading more styles...</Text>
              </View>
            )}
            
            {/* End of list message */}
            {styleInspirationEndReached && styleInspirationData.length > 0 && (
              <Text style={styles.endOfListText}>You've seen all available styles</Text>
            )}
          </View>
        </View>
        
        {/* Color Trends Section */}
        {/* <View style={[styles.section, styles.lastSection]}>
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
        </View> */}
        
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
  quickActionsSection: {
    marginHorizontal: 20,
    marginBottom: 28,
  },
  quickActionsTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 16,
  },
  quickActionsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  actionCard: {
    width: '32%',
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
    height: 140,
    justifyContent: 'center',
  },
  primaryActionCard: {
    backgroundColor: COLORS.primary,
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
    position: 'relative',
    borderRadius: 20,
  },
  actionIconContainer: {
    height: 56,
    width: 56,
    borderRadius: 28,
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
    backgroundColor: COLORS.mint + '20',
    borderColor: COLORS.mint + '30',
    borderWidth: 1,
  },
  tertiaryAction: {
    backgroundColor: COLORS.periwinkle + '20',
    borderColor: COLORS.periwinkle + '30',
    borderWidth: 1,
  },
  actionCardText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text.primary,
    textAlign: 'center',
  },
  primaryActionText: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: 'bold',
  },
  actionArrow: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    width: 24,
    height: 24,
    borderRadius: 12,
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
  styleCardVertical: {
    flex: 1,
    height: 200,
    borderRadius: 12,
    overflow: 'hidden',
    margin: 8,
    position: 'relative',
  },
  styleImage: {
    width: '100%',
    height: '100%',
    backgroundColor: COLORS.secondary, // Placeholder color
  },
  styleImageVertical: {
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
  styleGradientVertical: {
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
  styleTitleVertical: {
    fontSize: 16,
    fontWeight: 'bold',
    color: COLORS.white,
  },
  styleUserText: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.8)',
    marginTop: 4,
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
  styleLoadingFooter: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 16,
    width: '100%',
  },
  loadingMoreText: {
    marginLeft: 8,
    fontSize: 14,
    color: COLORS.text.secondary,
  },
  styleGridContainer: {
    paddingHorizontal: 12,
  },
  styleGridRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  styleCardVertical: {
    width: '48%', // Almost half width with a small gap
    height: 200,
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 16,
    position: 'relative',
  },
  endOfListText: {
    textAlign: 'center',
    color: COLORS.text.secondary,
    marginVertical: 16,
    fontSize: 14,
  },
  styleLoadingFooter: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 16,
    width: '100%',
  },
});

export default HomeScreen;