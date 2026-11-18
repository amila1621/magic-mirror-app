import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Dimensions,
} from "react-native";
import { COLORS } from "../../constants/colors";
import { useTheme } from "../../utils/ThemeContext";
import {
  StyleIcon,
  ColorLensIcon,
  TrendingUpIcon,
  CheckIcon,
} from "../../utils/MaterialIcons";
import { AppHeader } from "../../components";
import { transformOutfitData } from "../../utils/outfitDataTransformer";

const { width: screenWidth } = Dimensions.get("window");

const SimplifiedInsightsScreen = ({ route, navigation }) => {
  const { theme } = useTheme();
  const { analysisResults } = route.params || {};

  // Handle missing or incomplete data
  if (!analysisResults) {
    useEffect(() => {
      Alert.alert(
        "No Analysis Data",
        "No outfit analysis data was found. Please try analyzing an outfit first.",
        [{ text: "OK", onPress: () => navigation.goBack() }]
      );
    }, [navigation]);
    return null;
  }

  // Transform the analysis results to a consistent format
  const transformedData = transformOutfitData(analysisResults, {
    source: "insights",
  });

  if (!transformedData) {
    useEffect(() => {
      Alert.alert(
        "Invalid Data",
        "The outfit analysis data is invalid. Please try analyzing an outfit again.",
        [{ text: "OK", onPress: () => navigation.goBack() }]
      );
    }, [navigation]);
    return null;
  }

  const safeAnalysisResults = transformedData;

  // Helper function to render icons with consistent styling
  const renderIcon = (type, color = COLORS.primary) => {
    const iconConfigs = {
      style: { icon: StyleIcon, backgroundColor: `${color}15` },
      color: { icon: ColorLensIcon, backgroundColor: `${COLORS.mint}15` },
      formality: { icon: TrendingUpIcon, backgroundColor: `${COLORS.accent}15` },
      occasion: { icon: CheckIcon, backgroundColor: `${COLORS.warning}15` },
    };

    const config = iconConfigs[type] || iconConfigs.style;
    const IconComponent = config.icon;

    return (
      <View
        style={[
          styles.iconContainer,
          { backgroundColor: config.backgroundColor },
        ]}
      >
        <IconComponent size={24} color={color} />
      </View>
    );
  };

  // Generate outfit summary based on analysis data
  const generateOutfitSummary = () => {
    const style = safeAnalysisResults.style?.category || "casual";
    const formality = safeAnalysisResults.style?.formality || "casual";
    const occasion = safeAnalysisResults.style?.occasion || safeAnalysisResults.occasion || "casual";
    const harmonyScore = Math.round((safeAnalysisResults.colors?.harmony_rating || 0.7) * 100);
    const primaryColor = safeAnalysisResults.colors?.primary || "neutral";

    // Create a personalized summary
    const summaryParts = [
      `Your ${style.replace(/_/g, " ")} outfit`,
      formality !== "casual" ? `with ${formality} styling` : null,
      `features ${primaryColor.toLowerCase()} tones`,
      harmonyScore >= 80 ? "with excellent color harmony" : 
      harmonyScore >= 60 ? "with good color coordination" : 
      "with room for color improvement",
    ].filter(Boolean);

    const summary = summaryParts.join(" ") + `.`;
    
    const recommendation = harmonyScore >= 80 
      ? `This is a well-balanced look that's perfect for ${occasion} occasions.`
      : harmonyScore >= 60
      ? `This is a good foundation that works well for ${occasion} settings.`
      : `Consider adjusting accessories or colors to enhance the overall look for ${occasion} occasions.`;

    return {
      summary,
      recommendation,
      score: harmonyScore
    };
  };

  const outfitProfile = generateOutfitSummary();

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AppHeader
        title="Outfit Analysis"
        onBackPress={() => navigation.goBack()}
      />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Stats Container - Top 3 Cards */}
        <View style={styles.statsContainer}>
          <View style={[styles.statCard, { backgroundColor: theme.surface }]}>
            {renderIcon("style", COLORS.primary)}
            <Text style={[styles.statLabel, { color: theme.text.secondary }]}>Style</Text>
            <Text style={[styles.statValue, { color: theme.text.primary }]}>
              {safeAnalysisResults.style.category
                .replace(/_/g, " ")
                .split(" ")
                .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
                .join(" ")}
            </Text>
          </View>

          <View style={[styles.statCard, { backgroundColor: theme.surface }]}>
            {renderIcon("color", COLORS.mint)}
            <Text style={[styles.statLabel, { color: theme.text.secondary }]}>Color Harmony</Text>
            <Text style={[styles.statValue, { color: theme.text.primary }]}>
              {Math.round(safeAnalysisResults.colors.harmony_rating * 100)}%
            </Text>
          </View>

          <View style={[styles.statCard, { backgroundColor: theme.surface }]}>
            {renderIcon("formality", COLORS.accent)}
            <Text style={[styles.statLabel, { color: theme.text.secondary }]}>Formality</Text>
            <Text style={[styles.statValue, { color: theme.text.primary }]}>
              {(safeAnalysisResults.style.formality || "Casual")
                .charAt(0)
                .toUpperCase() +
                (safeAnalysisResults.style.formality || "Casual").slice(1)}
            </Text>
          </View>
        </View>

        {/* Occasion Card */}
        <View style={[styles.occasionCard, { backgroundColor: theme.surface }]}>
          <View style={styles.occasionLeft}>
            {renderIcon("occasion", COLORS.warning)}
          </View>
          <View style={styles.occasionRight}>
            <Text style={[styles.occasionLabel, { color: theme.text.secondary }]}>Perfect For</Text>
            <Text style={[styles.occasionValue, { color: theme.text.primary }]}>
              {(
                safeAnalysisResults.style.occasion ||
                safeAnalysisResults.occasion ||
                "Casual"
              )
                .charAt(0)
                .toUpperCase() +
                (
                  safeAnalysisResults.style.occasion ||
                  safeAnalysisResults.occasion ||
                  "Casual"
                ).slice(1)} Occasions
            </Text>
          </View>
        </View>

        {/* Style Profile Summary */}
        <View style={[styles.profileSection, { backgroundColor: theme.surface }]}>
          <View style={styles.profileHeader}>
            <View style={[styles.profileIconContainer, { backgroundColor: theme.primary }]}>
              <CheckIcon size={20} color={theme.white} />
            </View>
            <Text style={[styles.profileTitle, { color: theme.text.primary }]}>Style Profile</Text>
          </View>

          <View style={[styles.summaryCard, { backgroundColor: theme.background }]}>
            <View style={styles.scoreContainer}>
              <View style={[styles.scoreCircle, { backgroundColor: theme.primary }]}>
                <Text style={styles.scoreText}>{outfitProfile.score}%</Text>
                <Text style={styles.scoreLabel}>Overall</Text>
              </View>
            </View>
            
            <View style={styles.summaryContent}>
              <Text style={[styles.summaryText, { color: theme.text.primary }]}>
                {outfitProfile.summary}
              </Text>

              <View style={[styles.recommendationContainer, { backgroundColor: theme.surface, borderLeftColor: theme.primary }]}>
                <Text style={[styles.recommendationText, { color: theme.text.secondary }]}>
                  {outfitProfile.recommendation}
                </Text>
              </View>
            </View>
          </View>

          {/* Additional Style Elements (if available) */}
          {safeAnalysisResults.style.elements && 
           safeAnalysisResults.style.elements.length > 0 && (
            <View style={styles.elementsContainer}>
              <Text style={[styles.elementsTitle, { color: theme.text.primary }]}>Key Style Elements</Text>
              <View style={styles.elementsGrid}>
                {safeAnalysisResults.style.elements.slice(0, 4).map((element, idx) => (
                  <View key={idx} style={[styles.elementTag, { backgroundColor: theme.primaryPale }]}>
                    <Text style={[styles.elementText, { color: theme.primary }]}>{element}</Text>
                  </View>
                ))}
              </View>
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 20,
    paddingBottom: 40,
  },
  
  // Stats Container
  statsContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 20,
  },
  statCard: {
    flex: 1,
    borderRadius: 16,
    padding: 16,
    alignItems: "center",
    marginHorizontal: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
  },
  iconContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 12,
  },
  statValue: {
    fontSize: 16,
    fontWeight: "bold",
    marginBottom: 4,
    textAlign: "center",
  },
  statLabel: {
    fontSize: 12,
    textAlign: "center",
  },

  // Occasion Card
  occasionCard: {
    borderRadius: 16,
    padding: 20,
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
  },
  occasionLeft: {
    marginRight: 16,
  },
  occasionRight: {
    flex: 1,
  },
  occasionLabel: {
    fontSize: 14,
    marginBottom: 4,
  },
  occasionValue: {
    fontSize: 18,
    fontWeight: "600",
  },

  // Style Profile Section
  profileSection: {
    borderRadius: 20,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
  },
  profileHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 20,
  },
  profileIconContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.primary,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  profileTitle: {
    fontSize: 20,
    fontWeight: "bold",
  },

  // Summary Card
  summaryCard: {
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
  },
  scoreContainer: {
    alignItems: "center",
    marginBottom: 16,
  },
  scoreCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: COLORS.primary,
    justifyContent: "center",
    alignItems: "center",
  },
  scoreText: {
    fontSize: 20,
    fontWeight: "bold",
    color: COLORS.white,
  },
  scoreLabel: {
    fontSize: 12,
    color: COLORS.white,
    opacity: 0.8,
  },
  summaryContent: {
    alignItems: "center",
  },
  summaryText: {
    fontSize: 16,
    lineHeight: 24,
    textAlign: "center",
    marginBottom: 12,
  },
  recommendationContainer: {
    borderRadius: 12,
    padding: 16,
    borderLeftWidth: 4,
    borderLeftColor: COLORS.primary,
  },
  recommendationText: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
    fontStyle: "italic",
  },

  // Style Elements
  elementsContainer: {
    marginTop: 16,
  },
  elementsTitle: {
    fontSize: 16,
    fontWeight: "600",
    marginBottom: 12,
  },
  elementsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  elementTag: {
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
    margin: 2,
  },
  elementText: {
    fontSize: 12,
    fontWeight: "500",
  },
});

export default SimplifiedInsightsScreen;