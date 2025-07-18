import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from 'react-native';
import { useAIAnalysis } from '../hooks/useAIAnalysis';
import { aiAnalysisCache } from '../utils/aiAnalysisCache';
import { COLORS } from '../constants/colors';
import { Card, Button, Loading } from '../design-system';
import OptimizedImage from './OptimizedImage';

const AIAnalysisView = ({ imageUri, analysisType = 'outfit', onAnalysisComplete }) => {
  const [showCacheInfo, setShowCacheInfo] = useState(false);
  const [cacheStats, setCacheStats] = useState(null);

  const {
    data,
    loading,
    error,
    fromCache,
    retry,
    refresh
  } = useAIAnalysis(imageUri, analysisType, {
    onSuccess: (result, cached) => {
      onAnalysisComplete?.(result, cached);
    },
    onError: (error) => {
      console.error('AI Analysis error:', error);
    }
  });

  useEffect(() => {
    if (showCacheInfo) {
      loadCacheStats();
    }
  }, [showCacheInfo]);

  const loadCacheStats = async () => {
    try {
      const stats = await aiAnalysisCache.getCacheStats();
      setCacheStats(stats);
    } catch (error) {
      console.error('Error loading cache stats:', error);
    }
  };

  const handleClearCache = async () => {
    Alert.alert(
      'Clear Cache',
      'Are you sure you want to clear all AI analysis cache? This will remove all cached results.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: async () => {
            try {
              await aiAnalysisCache.clearAllCache();
              Alert.alert('Success', 'AI analysis cache cleared successfully');
              loadCacheStats();
            } catch (error) {
              Alert.alert('Error', 'Failed to clear cache');
            }
          }
        }
      ]
    );
  };

  const renderAnalysisResult = () => {
    if (!data) return null;

    switch (analysisType) {
      case 'outfit':
        return renderOutfitAnalysis();
      case 'style':
        return renderStyleAnalysis();
      case 'color':
        return renderColorAnalysis();
      default:
        return renderGenericAnalysis();
    }
  };

  const renderOutfitAnalysis = () => {
    return (
      <Card style={styles.analysisCard}>
        <Text style={styles.analysisTitle}>Outfit Analysis</Text>
        
        {data.style && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Style</Text>
            <Text style={styles.sectionContent}>{data.style}</Text>
          </View>
        )}

        {data.colors && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Colors</Text>
            <View style={styles.colorContainer}>
              {data.colors.map((color, index) => (
                <View
                  key={index}
                  style={[styles.colorSwatch, { backgroundColor: color }]}
                />
              ))}
            </View>
          </View>
        )}

        {data.suggestions && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Suggestions</Text>
            {data.suggestions.map((suggestion, index) => (
              <Text key={index} style={styles.suggestionText}>
                • {suggestion}
              </Text>
            ))}
          </View>
        )}

        {data.occasion && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Occasion</Text>
            <Text style={styles.sectionContent}>{data.occasion}</Text>
          </View>
        )}

        {data.matchScore && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Match Score</Text>
            <Text style={styles.scoreText}>{data.matchScore}%</Text>
          </View>
        )}
      </Card>
    );
  };

  const renderStyleAnalysis = () => {
    return (
      <Card style={styles.analysisCard}>
        <Text style={styles.analysisTitle}>Style Analysis</Text>
        
        {data.primaryStyle && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Primary Style</Text>
            <Text style={styles.sectionContent}>{data.primaryStyle}</Text>
          </View>
        )}

        {data.styleConfidence && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Confidence</Text>
            <Text style={styles.scoreText}>{data.styleConfidence}%</Text>
          </View>
        )}

        {data.styleElements && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Style Elements</Text>
            {data.styleElements.map((element, index) => (
              <Text key={index} style={styles.suggestionText}>
                • {element}
              </Text>
            ))}
          </View>
        )}
      </Card>
    );
  };

  const renderColorAnalysis = () => {
    return (
      <Card style={styles.analysisCard}>
        <Text style={styles.analysisTitle}>Color Analysis</Text>
        
        {data.dominantColors && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Dominant Colors</Text>
            <View style={styles.colorContainer}>
              {data.dominantColors.map((color, index) => (
                <View key={index} style={styles.colorItem}>
                  <View
                    style={[styles.colorSwatch, { backgroundColor: color.hex }]}
                  />
                  <Text style={styles.colorName}>{color.name}</Text>
                  <Text style={styles.colorPercentage}>{color.percentage}%</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {data.colorHarmony && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Color Harmony</Text>
            <Text style={styles.sectionContent}>{data.colorHarmony}</Text>
          </View>
        )}

        {data.seasonalPalette && (
          <View style={styles.analysisSection}>
            <Text style={styles.sectionTitle}>Seasonal Palette</Text>
            <Text style={styles.sectionContent}>{data.seasonalPalette}</Text>
          </View>
        )}
      </Card>
    );
  };

  const renderGenericAnalysis = () => {
    return (
      <Card style={styles.analysisCard}>
        <Text style={styles.analysisTitle}>Analysis Result</Text>
        <Text style={styles.sectionContent}>
          {JSON.stringify(data, null, 2)}
        </Text>
      </Card>
    );
  };

  const renderCacheInfo = () => {
    if (!showCacheInfo) return null;

    return (
      <Card style={styles.cacheInfoCard}>
        <Text style={styles.cacheInfoTitle}>Cache Information</Text>
        
        <View style={styles.cacheInfoRow}>
          <Text style={styles.cacheInfoLabel}>Source:</Text>
          <Text style={[
            styles.cacheInfoValue,
            { color: fromCache ? COLORS.success : COLORS.primary }
          ]}>
            {fromCache ? 'Cache' : 'API'}
          </Text>
        </View>

        {cacheStats && (
          <>
            <View style={styles.cacheInfoRow}>
              <Text style={styles.cacheInfoLabel}>Total Entries:</Text>
              <Text style={styles.cacheInfoValue}>{cacheStats.totalEntries}</Text>
            </View>
            
            <View style={styles.cacheInfoRow}>
              <Text style={styles.cacheInfoLabel}>Valid Entries:</Text>
              <Text style={styles.cacheInfoValue}>{cacheStats.validEntries}</Text>
            </View>
            
            <View style={styles.cacheInfoRow}>
              <Text style={styles.cacheInfoLabel}>Memory Entries:</Text>
              <Text style={styles.cacheInfoValue}>{cacheStats.memoryEntries}</Text>
            </View>
            
            <View style={styles.cacheInfoRow}>
              <Text style={styles.cacheInfoLabel}>Cache Size:</Text>
              <Text style={styles.cacheInfoValue}>
                {Math.round(cacheStats.totalSize / 1024)} KB
              </Text>
            </View>
          </>
        )}

        <Button
          title="Clear Cache"
          variant="destructive"
          size="sm"
          onPress={handleClearCache}
          style={styles.clearCacheButton}
        />
      </Card>
    );
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <Loading
          size="large"
          text={`Analyzing ${analysisType}...`}
          style={styles.loadingContainer}
        />
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.container}>
        <Card style={styles.errorCard}>
          <Text style={styles.errorTitle}>Analysis Failed</Text>
          <Text style={styles.errorMessage}>{error}</Text>
          <Button
            title="Retry"
            onPress={retry}
            style={styles.retryButton}
          />
        </Card>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container}>
      {imageUri && (
        <OptimizedImage
          source={{ uri: imageUri }}
          style={styles.imagePreview}
          resizeMode="cover"
        />
      )}

      {renderAnalysisResult()}

      <View style={styles.actionButtons}>
        <Button
          title="Refresh"
          variant="outline"
          onPress={refresh}
          style={styles.actionButton}
        />
        
        <Button
          title={showCacheInfo ? 'Hide Cache Info' : 'Show Cache Info'}
          variant="ghost"
          onPress={() => setShowCacheInfo(!showCacheInfo)}
          style={styles.actionButton}
        />
      </View>

      {renderCacheInfo()}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 16,
  },
  imagePreview: {
    width: '100%',
    height: 200,
    borderRadius: 8,
    marginBottom: 16,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  analysisCard: {
    marginBottom: 16,
  },
  analysisTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 16,
  },
  analysisSection: {
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text.secondary,
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  sectionContent: {
    fontSize: 16,
    color: COLORS.text.primary,
    lineHeight: 24,
  },
  colorContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  colorItem: {
    alignItems: 'center',
    minWidth: 80,
  },
  colorSwatch: {
    width: 32,
    height: 32,
    borderRadius: 16,
    marginBottom: 4,
    borderWidth: 1,
    borderColor: COLORS.border.primary,
  },
  colorName: {
    fontSize: 12,
    color: COLORS.text.secondary,
    textAlign: 'center',
  },
  colorPercentage: {
    fontSize: 10,
    color: COLORS.text.tertiary,
    textAlign: 'center',
  },
  suggestionText: {
    fontSize: 14,
    color: COLORS.text.primary,
    marginBottom: 4,
    lineHeight: 20,
  },
  scoreText: {
    fontSize: 24,
    fontWeight: 'bold',
    color: COLORS.success,
  },
  errorCard: {
    alignItems: 'center',
    padding: 24,
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.error,
    marginBottom: 8,
  },
  errorMessage: {
    fontSize: 14,
    color: COLORS.text.secondary,
    textAlign: 'center',
    marginBottom: 16,
  },
  retryButton: {
    marginTop: 8,
  },
  actionButtons: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  actionButton: {
    flex: 1,
  },
  cacheInfoCard: {
    backgroundColor: COLORS.gray[50],
    marginBottom: 16,
  },
  cacheInfoTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 12,
  },
  cacheInfoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  cacheInfoLabel: {
    fontSize: 14,
    color: COLORS.text.secondary,
  },
  cacheInfoValue: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text.primary,
  },
  clearCacheButton: {
    marginTop: 12,
  },
});

export default AIAnalysisView;