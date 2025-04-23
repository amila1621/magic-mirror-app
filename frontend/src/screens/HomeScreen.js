import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  SafeAreaView,
  FlatList
} from 'react-native';
import { COLORS } from '../constants/colors';
import { SCREENS } from '../constants/routes';

// Mock data for outfit recommendations
const OUTFIT_RECOMMENDATIONS = [
  {
    id: '1',
    title: 'Spring Casual',
    description: 'Light layers perfect for spring weather',
    imageUrl: require('../assets/images/outfit-placeholder.png'),
    matchScore: 92,
  },
  {
    id: '2',
    title: 'Office Chic',
    description: 'Professional yet stylish for the workplace',
    imageUrl: require('../assets/images/outfit-placeholder.png'),
    matchScore: 88,
  },
  {
    id: '3',
    title: 'Weekend Getaway',
    description: 'Comfortable and versatile for your travels',
    imageUrl: require('../assets/images/outfit-placeholder.png'),
    matchScore: 85,
  },
];

// Mock data for fashion insights
const FASHION_INSIGHTS = [
  {
    id: '1',
    title: 'Color Theory',
    description: 'How to pair colors effectively in your outfits',
    imageUrl: require('../assets/images/insight-placeholder.png'),
  },
  {
    id: '2',
    title: 'Sustainable Fashion',
    description: 'Eco-friendly brands and practices',
    imageUrl: require('../assets/images/insight-placeholder.png'),
  },
  {
    id: '3',
    title: 'Seasonal Trends',
    description: 'What\'s hot this season',
    imageUrl: require('../assets/images/insight-placeholder.png'),
  },
];

const OutfitCard = ({ item, onPress }) => (
  <TouchableOpacity style={styles.outfitCard} onPress={onPress}>
    <Image 
      source={item.imageUrl} 
      style={styles.outfitImage} 
      resizeMode="cover"
    />
    <View style={styles.outfitDetails}>
      <Text style={styles.outfitTitle}>{item.title}</Text>
      <Text style={styles.outfitDescription}>{item.description}</Text>
      <View style={styles.matchScoreContainer}>
        <Text style={styles.matchScoreText}>{item.matchScore}% Match</Text>
      </View>
    </View>
  </TouchableOpacity>
);

const InsightCard = ({ item, onPress }) => (
  <TouchableOpacity style={styles.insightCard} onPress={onPress}>
    <Image 
      source={item.imageUrl} 
      style={styles.insightImage} 
      resizeMode="cover"
    />
    <View style={styles.insightDetails}>
      <Text style={styles.insightTitle}>{item.title}</Text>
      <Text style={styles.insightDescription}>{item.description}</Text>
    </View>
  </TouchableOpacity>
);

const HomeScreen = ({ navigation }) => {
  const [userName, setUserName] = useState('User');
  const [weatherInfo, setWeatherInfo] = useState({
    temp: '72°F',
    condition: 'Sunny',
    location: 'San Francisco'
  });

  const handleOutfitPress = (outfit) => {
    navigation.navigate(SCREENS.OUTFIT_DETAILS, { outfit });
  };

  const handleInsightPress = (insight) => {
    navigation.navigate(SCREENS.INSIGHT_DETAILS, { insight });
  };

  const handleScanWardrobe = () => {
    navigation.navigate(SCREENS.CAMERA);
  };

  const renderOutfitItem = ({ item }) => (
    <OutfitCard item={item} onPress={() => handleOutfitPress(item)} />
  );

  const renderInsightItem = ({ item }) => (
    <InsightCard item={item} onPress={() => handleInsightPress(item)} />
  );

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView style={styles.scrollView}>
        {/* Header section */}
        <View style={styles.header}>
          <View>
            <Text style={styles.greeting}>Hello, {userName}!</Text>
            <View style={styles.weatherInfo}>
              <Text style={styles.weatherText}>
                {weatherInfo.temp} • {weatherInfo.condition} • {weatherInfo.location}
              </Text>
            </View>
          </View>
          <TouchableOpacity 
            style={styles.profileButton}
            onPress={() => navigation.navigate(SCREENS.PROFILE)}
          >
            <Image 
              source={require('../assets/images/profile-placeholder.png')} 
              style={styles.profileIcon} 
            />
          </TouchableOpacity>
        </View>

        {/* Scan Wardrobe Button */}
        <TouchableOpacity 
          style={styles.scanButton}
          onPress={handleScanWardrobe}
        >
          <Image 
            source={require('../assets/icons/camera-icon.png')} 
            style={styles.cameraIcon} 
          />
          <Text style={styles.scanButtonText}>Scan Your Wardrobe</Text>
        </TouchableOpacity>

        {/* Today's Outfit Recommendations */}
        <View style={styles.sectionContainer}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Today's Outfit Recommendations</Text>
            <TouchableOpacity onPress={() => navigation.navigate(SCREENS.ALL_OUTFITS)}>
              <Text style={styles.seeAllText}>See All</Text>
            </TouchableOpacity>
          </View>
          <FlatList
            data={OUTFIT_RECOMMENDATIONS}
            renderItem={renderOutfitItem}
            keyExtractor={item => item.id}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.outfitList}
          />
        </View>

        {/* Fashion Insights */}
        <View style={styles.sectionContainer}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Fashion Insights</Text>
            <TouchableOpacity onPress={() => navigation.navigate(SCREENS.ALL_INSIGHTS)}>
              <Text style={styles.seeAllText}>See All</Text>
            </TouchableOpacity>
          </View>
          <FlatList
            data={FASHION_INSIGHTS}
            renderItem={renderInsightItem}
            keyExtractor={item => item.id}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.insightList}
          />
        </View>

        {/* Subscription Promotion */}
        <View style={styles.subscriptionContainer}>
          <Text style={styles.subscriptionTitle}>Unlock Premium Features</Text>
          <Text style={styles.subscriptionDescription}>
            Get unlimited outfit recommendations, advanced style analysis, and more!
          </Text>
          <TouchableOpacity 
            style={styles.subscribeButton}
            onPress={() => navigation.navigate(SCREENS.SUBSCRIPTION)}
          >
            <Text style={styles.subscribeButtonText}>Upgrade to Premium</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  scrollView: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  greeting: {
    fontSize: 24,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 4,
  },
  weatherInfo: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  weatherText: {
    fontSize: 14,
    color: COLORS.text.secondary,
  },
  profileButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    overflow: 'hidden',
  },
  profileIcon: {
    width: '100%',
    height: '100%',
  },
  scanButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    marginHorizontal: 20,
    marginVertical: 16,
    paddingVertical: 14,
  },
  cameraIcon: {
    width: 24,
    height: 24,
    marginRight: 10,
  },
  scanButtonText: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: 'bold',
  },
  sectionContainer: {
    marginTop: 24,
    paddingHorizontal: 20,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.text.primary,
  },
  seeAllText: {
    fontSize: 14,
    color: COLORS.primary,
    fontWeight: '600',
  },
  outfitList: {
    paddingRight: 20,
  },
  outfitCard: {
    width: 280,
    borderRadius: 12,
    backgroundColor: COLORS.white,
    marginRight: 16,
    overflow: 'hidden',
    boxShadow: '0px 2px 4px rgba(0, 0, 0, 0.1)',
    elevation: 3,
  },
  outfitImage: {
    width: '100%',
    height: 180,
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
    backgroundColor: COLORS.primary + '20', // 20% opacity
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  matchScoreText: {
    fontSize: 12,
    fontWeight: 'bold',
    color: COLORS.primary,
  },
  insightList: {
    paddingRight: 20,
  },
  insightCard: {
    width: 220,
    borderRadius: 12,
    backgroundColor: COLORS.white,
    marginRight: 16,
    overflow: 'hidden',
    boxShadow: '0px 2px 4px rgba(0, 0, 0, 0.1)',
    elevation: 3,
  },
  insightImage: {
    width: '100%',
    height: 120,
  },
  insightDetails: {
    padding: 12,
  },
  insightTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 4,
  },
  insightDescription: {
    fontSize: 14,
    color: COLORS.text.secondary,
  },
  subscriptionContainer: {
    margin: 20,
    padding: 20,
    backgroundColor: COLORS.primary + '10', // 10% opacity
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.primary + '30', // 30% opacity
  },
  subscriptionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 8,
  },
  subscriptionDescription: {
    fontSize: 14,
    color: COLORS.text.secondary,
    marginBottom: 16,
  },
  subscribeButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  subscribeButtonText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: 'bold',
  },
});

export default HomeScreen;