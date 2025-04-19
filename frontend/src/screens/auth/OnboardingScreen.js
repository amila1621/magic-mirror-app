// Onboarding Screen for Fashion Insight App
import React, { useState, useRef } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  FlatList, 
  Dimensions, 
  TouchableOpacity 
} from 'react-native';
import { useDispatch } from 'react-redux';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NEUTRAL, PRIMARY, SECONDARY } from '../../constants/colors';
import { TEXT_STYLE } from '../../constants/typography';
import { setHasSeenOnboarding } from '../../store/slices/uiSlice';
import Button from '../../components/common/Button';

// Get screen dimensions
const { width } = Dimensions.get('window');

// Onboarding slides data
const SLIDES = [
  {
    id: '1',
    title: 'Welcome to Fashion Insight',
    description: 'AI-powered fashion analysis and recommendations to elevate your style.',
    icon: '👔',
  },
  {
    id: '2',
    title: 'Analyze Your Outfits',
    description: 'Take a photo of your outfit and get instant feedback on colors, style, and more.',
    icon: '📸',
  },
  {
    id: '3',
    title: 'Personalized Recommendations',
    description: 'Receive tailored style tips and suggestions based on your preferences.',
    icon: '🔍',
  },
  {
    id: '4',
    title: 'Track Your Fashion Journey',
    description: 'Build a history of your outfits and see how your style evolves over time.',
    icon: '📊',
  },
];

/**
 * Onboarding screen component
 * Introduces new users to the app's features
 */
const OnboardingScreen = ({ navigation }) => {
  // State
  const [currentIndex, setCurrentIndex] = useState(0);
  const flatListRef = useRef(null);
  
  // Redux
  const dispatch = useDispatch();
  
  // Handle slide change
  const handleSlideChange = (index) => {
    setCurrentIndex(index);
  };
  
  // Navigate to next slide
  const goToNextSlide = () => {
    if (currentIndex < SLIDES.length - 1) {
      flatListRef.current.scrollToIndex({
        index: currentIndex + 1,
        animated: true,
      });
      setCurrentIndex(currentIndex + 1);
    }
  };
  
  // Finish onboarding and navigate to login
  const finishOnboarding = () => {
    dispatch(setHasSeenOnboarding(true));
    navigation.navigate('Login');
  };
  
  // Render an individual slide
  const renderSlide = ({ item }) => {
    return (
      <View style={styles.slide}>
        <View style={styles.iconContainer}>
          <Text style={styles.icon}>{item.icon}</Text>
        </View>
        <Text style={styles.slideTitle}>{item.title}</Text>
        <Text style={styles.slideDescription}>{item.description}</Text>
      </View>
    );
  };
  
  // Render pagination dots
  const renderPagination = () => {
    return (
      <View style={styles.paginationContainer}>
        {SLIDES.map((_, index) => (
          <View
            key={index}
            style={[
              styles.paginationDot,
              index === currentIndex ? styles.paginationDotActive : null,
            ]}
          />
        ))}
      </View>
    );
  };
  
  // Determine if we're on the last slide
  const isLastSlide = currentIndex === SLIDES.length - 1;
  
  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        {/* Skip button */}
        <TouchableOpacity 
          style={styles.skipButton} 
          onPress={finishOnboarding}
        >
          <Text style={styles.skipButtonText}>Skip</Text>
        </TouchableOpacity>
        
        {/* Slides */}
        <FlatList
          ref={flatListRef}
          data={SLIDES}
          renderItem={renderSlide}
          keyExtractor={(item) => item.id}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={(event) => {
            const index = Math.round(
              event.nativeEvent.contentOffset.x / width
            );
            handleSlideChange(index);
          }}
        />
        
        {/* Pagination dots */}
        {renderPagination()}
        
        {/* Action buttons */}
        <View style={styles.buttonsContainer}>
          {isLastSlide ? (
            <Button
              text="Get Started"
              onPress={finishOnboarding}
              style={styles.button}
            />
          ) : (
            <Button
              text="Next"
              onPress={goToNextSlide}
              style={styles.button}
            />
          )}
        </View>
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
    justifyContent: 'center',
    alignItems: 'center',
  },
  skipButton: {
    position: 'absolute',
    top: 16,
    right: 16,
    zIndex: 10,
  },
  skipButtonText: {
    ...TEXT_STYLE.BUTTON,
    color: PRIMARY.MAIN,
  },
  slide: {
    width,
    paddingHorizontal: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconContainer: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: withOpacity(PRIMARY.MAIN, 0.1),
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 40,
  },
  icon: {
    fontSize: 60,
  },
  slideTitle: {
    ...TEXT_STYLE.TITLE,
    color: NEUTRAL.DARKEST,
    textAlign: 'center',
    marginBottom: 16,
  },
  slideDescription: {
    ...TEXT_STYLE.BODY,
    color: NEUTRAL.DARK,
    textAlign: 'center',
    marginBottom: 48,
  },
  paginationContainer: {
    flexDirection: 'row',
    marginBottom: 40,
  },
  paginationDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: NEUTRAL.LIGHT,
    marginHorizontal: 4,
  },
  paginationDotActive: {
    backgroundColor: PRIMARY.MAIN,
    width: 18,
  },
  buttonsContainer: {
    width: '100%',
    paddingHorizontal: 40,
    marginBottom: 40,
  },
  button: {
    width: '100%',
  },
});

export default OnboardingScreen;