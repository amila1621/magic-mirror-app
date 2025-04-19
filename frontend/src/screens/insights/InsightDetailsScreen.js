// Insight Details Screen for Fashion Insight App
import React, { useEffect, useState } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  ScrollView, 
  Image, 
  TouchableOpacity,
  Share,
  Alert
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDispatch, useSelector } from 'react-redux';
import { NEUTRAL, PRIMARY, SEMANTIC } from '../../constants/colors';
import { TEXT_STYLE } from '../../constants/typography';
import { SHARING } from '../../constants/config';
import { 
  fetchOutfitDetails, 
  deleteOutfitAnalysis 
} from '../../store/slices/outfitSlice';
import { formatDate } from '../../utils/formatters';
import ColorAnalysis from '../../components/insights/ColorAnalysis';
import StyleMatch from '../../components/insights/StyleMatch';
import Suggestions from '../../components/insights/Suggestions';
import Button from '../../components/common/Button';
import Loading from '../../components/common/Loading';
import AdBanner from '../../components/common/AdBanner';

/**
 * Insight Details screen component
 * Displays detailed analysis for a specific outfit
 */
const InsightDetailsScreen = ({ navigation, route }) => {
  // Get outfit ID from route params
  const { outfitId } = route.params || {};
  
  // Redux
  const dispatch = useDispatch();
  const { currentAnalysis, isLoading, error } = useSelector(state => state.outfit);
  const { user } = useSelector(state => state.auth);
  const isPremium = user?.subscription?.tier === 'PREMIUM';
  
  // Local state
  const [imageError, setImageError] = useState(false);
  
  // Load outfit details on mount or when ID changes
  useEffect(() => {
    if (outfitId) {
      dispatch(fetchOutfitDetails(outfitId));
    }
  }, [outfitId, dispatch]);
  
  // Handle errors
  useEffect(() => {
    if (error) {
      Alert.alert(
        'Error',
        error,
        [{ text: 'OK' }]
      );
    }
  }, [error]);
  
  // Handle delete
  const handleDelete = () => {
    Alert.alert(
      'Delete Outfit',
      'Are you sure you want to delete this outfit analysis? This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Delete', 
          style: 'destructive',
          onPress: () => {
            dispatch(deleteOutfitAnalysis(outfitId));
            navigation.goBack();
          }
        }
      ]
    );
  };
  
  // Handle sharing
  const handleShare = async () => {
    if (!currentAnalysis) return;
    
    try {
      await Share.share({
        message: `${SHARING.DEFAULT_MESSAGE}\n\nStyle: ${currentAnalysis.style?.category || 'Unknown style'}\nAnalyzed on: ${formatDate(currentAnalysis.createdAt)}`,
        title: 'Fashion Insight Analysis',
      });
    } catch (error) {
      console.error('Error sharing:', error);
    }
  };
  
  // Navigate to subscription screen
  const handleUpgrade = () => {
    navigation.navigate('Profile', {
      screen: 'Subscription'
    });
  };
  
  // If loading and no current analysis, show loading screen
  if (isLoading && !currentAnalysis) {
    return <Loading overlay text="Loading analysis..." />;
  }
  
  // If no outfit data, show error
  if (!currentAnalysis && !isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>
            Could not load outfit analysis.
          </Text>
          <Button
            text="Go Back"
            onPress={() => navigation.goBack()}
            style={styles.errorButton}
          />
        </View>
      </SafeAreaView>
    );
  }
  
  // Extract data from analysis
  const {
    imageUrl,
    createdAt,
    occasion,
    style: styleData,
    colors,
    suggestions = [],
    notes
  } = currentAnalysis || {};
  
  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView style={styles.container}>
        {/* Outfit image */}
        <View style={styles.imageContainer}>
          {imageError ? (
            <View style={styles.imageErrorContainer}>
              <Text style={styles.imageErrorText}>
                Could not load image
              </Text>
            </View>
          ) : (
            <Image
              source={{ uri: imageUrl }}
              style={styles.outfitImage}
              onError={() => setImageError(true)}
            />
          )}
        </View>
        
        {/* Outfit metadata */}
        <View style={styles.metadataContainer}>
          <Text style={styles.dateText}>
            {formatDate(createdAt)}
          </Text>
          
          {occasion && (
            <View style={styles.occasionContainer}>
              <Text style={styles.occasionText}>
                {occasion}
              </Text>
            </View>
          )}
        </View>
        
        {/* Analysis sections */}
        <View style={styles.analysisContainer}>
          {/* Style analysis */}
          <StyleMatch
            styleData={styleData}
            isPremium={isPremium}
          />
          
          {/* Color analysis */}
          <ColorAnalysis
            colorData={colors}
            isPremium={isPremium}
          />
          
          {/* Suggestions */}
          <Suggestions
            suggestions={suggestions}
            isPremium={isPremium}
          />
          
          {/* Notes */}
          {notes && (
            <View style={styles.notesContainer}>
              <Text style={styles.notesTitle}>Notes</Text>
              <Text style={styles.notesText}>{notes}</Text>
            </View>
          )}
          
          {/* Premium promotion banner */}
          {!isPremium && (
            <AdBanner
              type="premium-promo"
              title="Get More Detailed Insights"
              description="Upgrade to Premium for advanced style recommendations and unlimited analyses."
              ctaText="Upgrade Now"
              onPress={handleUpgrade}
              style={styles.premiumBanner}
            />
          )}
        </View>
        
        {/* Action buttons */}
        <View style={styles.actionButtons}>
          <Button
            text="Delete"
            variant="outline"
            onPress={handleDelete}
            style={styles.actionButton}
          />
          <Button
            text="Share"
            variant="secondary"
            onPress={handleShare}
            style={styles.actionButton}
          />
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
  imageContainer: {
    height: 400,
    backgroundColor: NEUTRAL.DARK,
  },
  outfitImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'contain',
  },
  imageErrorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  imageErrorText: {
    ...TEXT_STYLE.BODY,
    color: NEUTRAL.LIGHTEST,
  },
  metadataContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: NEUTRAL.LIGHTER,
  },
  dateText: {
    ...TEXT_STYLE.CAPTION,
    color: NEUTRAL.DARK,
  },
  occasionContainer: {
    backgroundColor: PRIMARY.LIGHT,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 16,
  },
  occasionText: {
    ...TEXT_STYLE.CAPTION,
    color: PRIMARY.CONTRAST,
  },
  analysisContainer: {
    padding: 16,
  },
  notesContainer: {
    backgroundColor: NEUTRAL.LIGHTEST,
    borderRadius: 8,
    padding: 16,
    marginVertical: 8,
    borderWidth: 1,
    borderColor: NEUTRAL.LIGHTER,
  },
  notesTitle: {
    ...TEXT_STYLE.SUBTITLE,
    fontSize: 16,
    marginBottom: 8,
    color: NEUTRAL.DARKEST,
  },
  notesText: {
    ...TEXT_STYLE.BODY,
    color: NEUTRAL.DARKER,
  },
  premiumBanner: {
    marginVertical: 16,
  },
  actionButtons: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: NEUTRAL.LIGHTER,
  },
  actionButton: {
    flex: 1,
    marginHorizontal: 8,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  errorText: {
    ...TEXT_STYLE.BODY,
    color: NEUTRAL.DARK,
    textAlign: 'center',
    marginBottom: 16,
  },
  errorButton: {
    minWidth: 150,
  },
});

export default InsightDetailsScreen;