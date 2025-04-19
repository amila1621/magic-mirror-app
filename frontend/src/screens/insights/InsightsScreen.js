// Insights Screen for Fashion Insight App
import React, { useEffect, useState } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  TouchableOpacity,
  Alert
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDispatch, useSelector } from 'react-redux';
import { NEUTRAL, PRIMARY } from '../../constants/colors';
import { TEXT_STYLE } from '../../constants/typography';
import { 
  fetchOutfitHistory, 
  deleteOutfitAnalysis 
} from '../../store/slices/outfitSlice';
import OutfitHistory from '../../components/outfit/OutfitHistory';
import AdBanner from '../../components/common/AdBanner';

/**
 * Insights screen component
 * Displays the history of outfit analyses
 */
const InsightsScreen = ({ navigation }) => {
  // Redux
  const dispatch = useDispatch();
  const { user } = useSelector(state => state.auth);
  const isPremium = user?.subscription?.tier === 'PREMIUM';
  
  // Handle outfit press - navigate to details
  const handleOutfitPress = (outfit) => {
    navigation.navigate('InsightDetails', { outfitId: outfit.id });
  };
  
  // Handle outfit deletion with confirmation
  const handleDeleteOutfit = (outfit) => {
    Alert.alert(
      'Delete Outfit',
      'Are you sure you want to delete this outfit analysis? This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Delete', 
          style: 'destructive',
          onPress: () => {
            dispatch(deleteOutfitAnalysis(outfit.id));
          }
        }
      ]
    );
  };
  
  // Navigate to camera for new analysis
  const handleNewAnalysis = () => {
    navigation.navigate('Camera');
  };
  
  // Navigate to subscription screen
  const handleUpgrade = () => {
    navigation.navigate('Profile', {
      screen: 'Subscription'
    });
  };
  
  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.container}>
        {/* Header actions */}
        <View style={styles.headerActions}>
          <TouchableOpacity 
            style={styles.newButton}
            onPress={handleNewAnalysis}
          >
            <Text style={styles.newButtonText}>+ New Analysis</Text>
          </TouchableOpacity>
        </View>
        
        {/* Premium promotion for free users */}
        {!isPremium && (
          <AdBanner
            type="premium-promo"
            title="Unlock Unlimited Analyses"
            description="Upgrade to Premium for unlimited outfit analyses and advanced insights."
            ctaText="Upgrade Now"
            onPress={handleUpgrade}
            closeable
            style={styles.premiumBanner}
          />
        )}
        
        {/* Outfit history list */}
        <OutfitHistory
          onOutfitPress={handleOutfitPress}
          onDeleteOutfit={handleDeleteOutfit}
          onNewAnalysis={handleNewAnalysis}
          style={styles.historyList}
        />
      </View>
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
  headerActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: NEUTRAL.LIGHTER,
  },
  newButton: {
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  newButtonText: {
    ...TEXT_STYLE.BUTTON,
    color: PRIMARY.MAIN,
  },
  premiumBanner: {
    margin: 16,
    marginBottom: 0,
  },
  historyList: {
    flex: 1,
  },
});

export default InsightsScreen;