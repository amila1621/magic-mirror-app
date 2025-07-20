// General Fashion Insights Service
import { fetchStyleInspiration } from './unsplashService';
import outfitApi from '../api/outfitApi';

// Static insights database
const STATIC_INSIGHTS = {
  seasonalTrends: [
    {
      id: 'spring-2025-pastels',
      title: 'Spring 2025: Soft Pastels',
      description: 'Embrace soft lavender, mint green, and peachy pink for a fresh spring look',
      category: 'seasonal',
      season: 'spring',
      confidence: 95,
      tips: [
        'Pair pastel tops with neutral bottoms',
        'Mix different pastel shades for a dreamy effect',
        'Add white accessories to enhance the softness'
      ]
    },
    {
      id: 'summer-2025-vibrant',
      title: 'Summer 2025: Bold & Vibrant',
      description: 'Make a statement with electric blues, sunset oranges, and fuchsia pinks',
      category: 'seasonal',
      season: 'summer',
      confidence: 92,
      tips: [
        'Use one bold color as the focal point',
        'Balance bright colors with neutrals',
        'Perfect for vacation and festival looks'
      ]
    },
    {
      id: 'autumn-2025-earth',
      title: 'Autumn 2025: Rich Earth Tones',
      description: 'Warm browns, deep oranges, and golden yellows for cozy fall vibes',
      category: 'seasonal',
      season: 'autumn',
      confidence: 90,
      tips: [
        'Layer different textures in similar tones',
        'Add metallic accessories for warmth',
        'Perfect for transitional weather styling'
      ]
    },
    {
      id: 'winter-2025-jewel',
      title: 'Winter 2025: Jewel Tones',
      description: 'Deep emerald, sapphire blue, and rich burgundy for elegant winter looks',
      category: 'seasonal',
      season: 'winter',
      confidence: 88,
      tips: [
        'Use jewel tones as statement pieces',
        'Pair with black or charcoal for sophistication',
        'Add texture with velvet or wool fabrics'
      ]
    }
  ],
  
  styleTips: [
    {
      id: 'pattern-mixing',
      title: 'Master the Art of Pattern Mixing',
      description: 'Learn to combine stripes, florals, and geometric prints like a pro',
      category: 'styling',
      difficulty: 'intermediate',
      confidence: 88,
      tips: [
        'Start with patterns in the same color family',
        'Vary the scale - pair large prints with small ones',
        'Use solid colors to break up busy patterns'
      ]
    },
    {
      id: 'color-coordination',
      title: 'Color Coordination Made Easy',
      description: 'Discover color combinations that always work together',
      category: 'styling',
      difficulty: 'beginner',
      confidence: 94,
      tips: [
        'Use the 60-30-10 rule for color distribution',
        'Complementary colors create striking contrasts',
        'Monochromatic looks are foolproof and chic'
      ]
    }
  ],

  colorPsychology: [
    {
      id: 'power-dressing',
      title: 'Colors That Command Attention',
      description: 'How to use color psychology in your professional wardrobe',
      category: 'psychology',
      mood: 'confident',
      confidence: 90,
      insights: [
        'Navy blue conveys trust and reliability',
        'Deep red suggests passion and determination',
        'Emerald green represents balance and growth'
      ]
    }
  ]
};

// Calculate dynamic confidence score based on multiple factors
const calculateConfidenceScore = (insight, userProfile = null, context = {}) => {
  let baseScore = insight.confidence || 70; // Start with base confidence
  let adjustments = 0;
  
  // Factor 1: Seasonal relevance (for seasonal insights)
  if (insight.category === 'seasonal') {
    const now = new Date();
    const month = now.getMonth(); // 0-11
    let currentSeason;
    if (month >= 2 && month <= 4) currentSeason = 'spring';
    else if (month >= 5 && month <= 7) currentSeason = 'summer';
    else if (month >= 8 && month <= 10) currentSeason = 'autumn';
    else currentSeason = 'winter';
    
    if (insight.season === currentSeason) {
      adjustments += 15; // High boost for current season
    } else if (isUpcomingSeason(insight.season, currentSeason)) {
      adjustments += 8; // Moderate boost for upcoming season
    } else {
      adjustments -= 20; // Penalty for off-season
    }
  }
  
  // Factor 2: User style preference alignment
  if (userProfile?.style_preference && typeof userProfile.style_preference === 'string' && insight.category === 'styling') {
    const userStyle = userProfile.style_preference.toLowerCase();
    const insightTitle = insight.title.toLowerCase();
    
    if (insightTitle.includes(userStyle)) {
      adjustments += 12; // High boost for matching style
    } else if (areCompatibleStyles(userStyle, insightTitle)) {
      adjustments += 6; // Moderate boost for compatible styles
    }
  }
  
  // Factor 3: Trending vs timeless content
  if (insight.category === 'trending') {
    const timeSinceCreation = context.daysSinceCreated || 0;
    if (timeSinceCreation < 30) {
      adjustments += 10; // Boost for recent trends
    } else if (timeSinceCreation > 90) {
      adjustments -= 8; // Penalty for old trends
    }
  }
  
  // Factor 4: Content quality indicators
  if (insight.tips && insight.tips.length >= 4) {
    adjustments += 5; // Boost for comprehensive content
  }
  if (insight.source && insight.source.includes('fashion_week')) {
    adjustments += 8; // Boost for authoritative sources
  }
  
  // Factor 5: User engagement patterns (if available)
  if (context.userEngagement) {
    if (context.userEngagement.categoryPreference === insight.category) {
      adjustments += 7; // Boost for preferred content types
    }
  }
  
  // Calculate final score with bounds
  const finalScore = Math.max(40, Math.min(98, baseScore + adjustments));
  return Math.round(finalScore);
};

// Helper function to check if season is upcoming
const isUpcomingSeason = (targetSeason, currentSeason) => {
  const seasonOrder = ['winter', 'spring', 'summer', 'autumn'];
  const currentIndex = seasonOrder.indexOf(currentSeason);
  const targetIndex = seasonOrder.indexOf(targetSeason);
  const nextIndex = (currentIndex + 1) % 4;
  
  return targetIndex === nextIndex;
};

// Helper function to check style compatibility
const areCompatibleStyles = (userStyle, insightContent) => {
  const styleCompatibility = {
    'minimalist': ['classic', 'modern', 'clean', 'simple'],
    'bohemian': ['vintage', 'eclectic', 'free-spirited', 'artistic'],
    'classic': ['timeless', 'elegant', 'traditional', 'minimalist'],
    'casual': ['comfortable', 'relaxed', 'everyday', 'effortless'],
    'formal': ['professional', 'business', 'sophisticated', 'polished'],
    'streetwear': ['urban', 'trendy', 'contemporary', 'edgy']
  };
  
  const compatibleWords = styleCompatibility[userStyle] || [];
  return compatibleWords.some(word => insightContent.includes(word));
};

// Generate current season insights with dynamic confidence
const getCurrentSeasonInsights = (userProfile = null) => {
  const now = new Date();
  const month = now.getMonth(); // 0-11
  
  let currentSeason;
  if (month >= 2 && month <= 4) currentSeason = 'spring';
  else if (month >= 5 && month <= 7) currentSeason = 'summer';
  else if (month >= 8 && month <= 10) currentSeason = 'autumn';
  else currentSeason = 'winter';
  
  return STATIC_INSIGHTS.seasonalTrends
    .filter(trend => trend.season === currentSeason)
    .map(trend => ({
      ...trend,
      confidence: calculateConfidenceScore(trend, userProfile, {
        daysSinceCreated: 0 // Current season content is always fresh
      })
    }));
};

// Generate personalized insights based on user data
const generatePersonalizedInsights = async (userProfile, userHistory = []) => {
  const insights = [];
  
  // Analyze user's color preferences
  if (userHistory.length > 0) {
    const colorAnalysis = analyzeUserColorPreferences(userHistory);
    insights.push({
      id: 'personal-colors',
      title: 'Your Color Signature',
      description: `You gravitate towards ${colorAnalysis.dominantColor} tones`,
      category: 'personal',
      confidence: colorAnalysis.confidence,
      recommendations: colorAnalysis.suggestions
    });
  }
  
  // Style recommendations based on profile
  if (userProfile?.style_preference && typeof userProfile.style_preference === 'string') {
    const styleInsights = getStyleRecommendations(userProfile.style_preference);
    insights.push(styleInsights);
  }
  
  return insights;
};

// Analyze user's historical color choices
const analyzeUserColorPreferences = (userHistory) => {
  const colorCounts = {};
  let totalAnalyses = 0;
  
  userHistory.forEach(analysis => {
    if (analysis.dominant_colors) {
      analysis.dominant_colors.forEach(color => {
        colorCounts[color.name] = (colorCounts[color.name] || 0) + 1;
        totalAnalyses++;
      });
    }
  });
  
  const sortedColors = Object.entries(colorCounts)
    .sort(([,a], [,b]) => b - a);
  
  const dominantColor = sortedColors[0]?.[0] || 'neutral';
  const confidence = totalAnalyses > 0 ? 
    Math.min(95, (sortedColors[0]?.[1] / totalAnalyses) * 100 + 50) : 50;
  
  return {
    dominantColor,
    confidence: Math.round(confidence),
    suggestions: generateColorSuggestions(dominantColor)
  };
};

// Generate style recommendations
const getStyleRecommendations = (stylePreference) => {
  const styleGuides = {
    minimalist: {
      title: 'Elevate Your Minimalist Style',
      description: 'Perfect the art of "less is more" with these refined touches',
      tips: [
        'Invest in quality basics in neutral tones',
        'Focus on perfect fit and clean lines',
        'Add interest through texture, not pattern'
      ]
    },
    bohemian: {
      title: 'Enhance Your Boho Vibes',
      description: 'Channel free-spirited elegance with these styling secrets',
      tips: [
        'Layer different textures and flowing fabrics',
        'Mix vintage pieces with modern accessories',
        'Embrace earth tones and natural materials'
      ]
    },
    classic: {
      title: 'Refine Your Classic Look',
      description: 'Timeless elegance with contemporary updates',
      tips: [
        'Update classic pieces with modern accessories',
        'Perfect the art of tailored silhouettes',
        'Invest in versatile, high-quality staples'
      ]
    }
  };
  
  return {
    id: `style-${stylePreference}`,
    title: styleGuides[stylePreference]?.title || 'Discover Your Style',
    description: styleGuides[stylePreference]?.description || 'Personalized style guidance',
    category: 'personal',
    confidence: 85,
    tips: styleGuides[stylePreference]?.tips || []
  };
};

// Generate color suggestions based on dominant color
const generateColorSuggestions = (dominantColor) => {
  const colorPairings = {
    blue: ['Pair with crisp white for a fresh look', 'Add warm coral for contrast', 'Try navy and camel for sophistication'],
    black: ['Brighten with bold jewel tones', 'Soften with blush pink accents', 'Add metallic accessories for glamour'],
    white: ['Ground with rich earth tones', 'Pop with vibrant accessories', 'Create depth with varying textures'],
    red: ['Balance with neutral grays', 'Complement with deep navy', 'Soften with cream and beige'],
    green: ['Pair with warm browns', 'Contrast with coral pink', 'Enhance with gold accents']
  };
  
  return colorPairings[dominantColor.toLowerCase()] || [
    'Experiment with complementary colors',
    'Try monochromatic styling',
    'Add one statement piece for interest'
  ];
};

// Fetch trending content from external sources
const fetchTrendingInsights = async () => {
  try {
    const currentYear = new Date().getFullYear();
    
    // This could integrate with fashion APIs, social media trends, etc.
    const trendingInsights = [
      {
        id: 'trend-oversized-blazers',
        title: 'Trending Now: Oversized Blazers',
        description: 'The power piece that works for every occasion',
        category: 'trending',
        confidence: 92,
        source: `fashion_week_${currentYear}`,
        tips: [
          'Roll sleeves for a casual, effortless look',
          'Belt at waist to create structure',
          'Layer over fitted pieces for balance',
          'Choose neutral colors for maximum versatility',
          'Pair with slim-fit bottoms for proportion'
        ]
      },
      {
        id: 'trend-sustainable-fashion',
        title: `${currentYear} Focus: Sustainable Fashion`,
        description: 'Eco-conscious choices are more stylish than ever',
        category: 'trending',
        confidence: 89,
        source: `sustainability_${currentYear}`,
        tips: [
          'Invest in timeless, high-quality pieces',
          'Shop from eco-friendly brands',
          'Try clothing rental for special occasions',
          'Learn to repair and upcycle existing pieces'
        ]
      }
    ];
    
    return trendingInsights;
  } catch (error) {
    console.error('Error fetching trending insights:', error);
    return [];
  }
};

// Generate weather-based recommendations
const getWeatherBasedInsights = (weatherData) => {
  if (!weatherData) return [];
  
  const { temperature, condition } = weatherData;
  
  if (temperature < 50) {
    return [{
      id: 'weather-cold',
      title: 'Cozy Weather Styling',
      description: 'Stay warm while looking chic in cooler temperatures',
      category: 'weather',
      confidence: 95,
      tips: [
        'Layer lightweight pieces under heavier outerwear',
        'Choose boots that are both stylish and practical',
        'Add a statement scarf for warmth and style'
      ]
    }];
  } else if (temperature > 80) {
    return [{
      id: 'weather-hot',
      title: 'Beat the Heat in Style',
      description: 'Stay cool and fashionable in warm weather',
      category: 'weather',
      confidence: 95,
      tips: [
        'Choose breathable fabrics like cotton and linen',
        'Opt for light colors to reflect sunlight',
        'Accessorize with sun hats and statement sunglasses'
      ]
    }];
  }
  
  return [];
};

// Main function to generate all general insights
export const generateGeneralInsights = async (userProfile = null) => {
  try {
    // Debug logging to understand userProfile structure
    console.log('GeneralInsights - User profile:', userProfile);
    console.log('GeneralInsights - Style preference:', userProfile?.style_preference);
    console.log('GeneralInsights - Style preference type:', typeof userProfile?.style_preference);
    
    // Ensure we have a safe userProfile object
    const safeUserProfile = userProfile ? {
      ...userProfile,
      style_preference: userProfile.style_preference || null
    } : null;
    
    const insights = [];
    
    // 1. Current seasonal trends with dynamic confidence
    const seasonalInsights = getCurrentSeasonInsights(safeUserProfile);
    insights.push(...seasonalInsights);
    
    // 2. Static style tips (rotate daily/weekly) with dynamic confidence
    const dailyTip = STATIC_INSIGHTS.styleTips[
      Math.floor(Date.now() / (1000 * 60 * 60 * 24)) % STATIC_INSIGHTS.styleTips.length
    ];
    const enhancedDailyTip = {
      ...dailyTip,
      confidence: calculateConfidenceScore(dailyTip, safeUserProfile, {
        daysSinceCreated: 0 // Always fresh
      })
    };
    insights.push(enhancedDailyTip);
    
    // 3. Color psychology insight with dynamic confidence
    const colorInsight = {
      ...STATIC_INSIGHTS.colorPsychology[0],
      confidence: calculateConfidenceScore(STATIC_INSIGHTS.colorPsychology[0], safeUserProfile, {
        daysSinceCreated: 0
      })
    };
    insights.push(colorInsight);
    
    // 4. Personalized insights (if user data available)
    if (safeUserProfile) {
      try {
        const userHistory = await outfitApi.getUserAnalysisHistory();
        const personalInsights = await generatePersonalizedInsights(safeUserProfile, userHistory);
        insights.push(...personalInsights);
      } catch (error) {
        console.log('No user history available, using general recommendations');
        // Add a general personalized insight based on profile only
        if (safeUserProfile?.style_preference && typeof safeUserProfile.style_preference === 'string') {
          const styleInsights = getStyleRecommendations(safeUserProfile.style_preference);
          insights.push(styleInsights);
        }
      }
    }
    
    // 5. Trending insights with dynamic confidence
    const trendingInsights = await fetchTrendingInsights();
    const enhancedTrendingInsights = trendingInsights.map(insight => ({
      ...insight,
      confidence: calculateConfidenceScore(insight, safeUserProfile, {
        daysSinceCreated: 15 // Assume trending content is 15 days old
      })
    }));
    insights.push(...enhancedTrendingInsights);
    
    // 6. Weather-based insights (if weather data available)
    // const weatherInsights = getWeatherBasedInsights(weatherData);
    // insights.push(...weatherInsights);
    
    return {
      success: true,
      insights: insights.slice(0, 6), // Limit to 6 insights for better UX
      generated_at: new Date().toISOString()
    };
    
  } catch (error) {
    console.error('Error generating general insights:', error);
    
    // Fallback to static content only with dynamic confidence
    const safeUserProfileFallback = userProfile ? {
      ...userProfile,
      style_preference: userProfile.style_preference || null
    } : null;
    
    const fallbackInsights = [
      ...getCurrentSeasonInsights(safeUserProfileFallback),
      {
        ...STATIC_INSIGHTS.styleTips[0],
        confidence: calculateConfidenceScore(STATIC_INSIGHTS.styleTips[0], safeUserProfileFallback)
      },
      {
        ...STATIC_INSIGHTS.colorPsychology[0], 
        confidence: calculateConfidenceScore(STATIC_INSIGHTS.colorPsychology[0], safeUserProfileFallback)
      }
    ];
    
    return {
      success: false,
      insights: fallbackInsights,
      generated_at: new Date().toISOString()
    };
  }
};

export default {
  generateGeneralInsights,
  getCurrentSeasonInsights,
  generatePersonalizedInsights
};