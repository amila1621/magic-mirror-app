import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { COLORS } from '../../constants/colors';

const SuggestionsDetailsModal = ({
  visible,
  onClose,
  selectedData,
}) => {
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={styles.modalContainer}>
        <View style={styles.modalHeader}>
          <TouchableOpacity 
            style={styles.modalCloseButton}
            onPress={onClose}
          >
            <Text style={styles.modalCloseText}>Done</Text>
          </TouchableOpacity>
          <Text style={styles.modalTitle}>
            {selectedData.suggestion?.category ? `${selectedData.suggestion.category} Tips` : 'Style Suggestions'}
          </Text>
          <View style={styles.modalHeaderSpacer} />
        </View>
        
        <ScrollView style={styles.modalContent}>
          {selectedData.suggestion?.all ? (
            <View style={styles.modalDetailSection}>
              {/* Overview Card */}
              <View style={styles.modalSuggestionsOverview}>
                <View style={styles.modalOverviewIcon}>
                  <Text style={styles.modalOverviewEmoji}>🎯</Text>
                </View>
                <View style={styles.modalOverviewContent}>
                  <Text style={styles.modalOverviewTitle}>
                    {selectedData.suggestion.all.length} Personalized Recommendations
                  </Text>
                  <Text style={styles.modalOverviewSubtitle}>
                    AI-powered styling tips based on your outfit analysis
                  </Text>
                </View>
              </View>
              
              {/* Categorized Suggestions */}
              <Text style={styles.modalSectionTitle}>All Recommendations</Text>
              {selectedData.suggestion.all.map((suggestion, index) => {
                const suggestionText = typeof suggestion === 'object' ? suggestion.text || String(suggestion) : suggestion;
                const getSuggestionCategory = (text) => {
                  const lowerText = text.toLowerCase();
                  if (lowerText.includes('color') || lowerText.includes('shade')) return { icon: '🎨', label: 'Color', color: COLORS.mint };
                  if (lowerText.includes('fit') || lowerText.includes('size')) return { icon: '📏', label: 'Fit', color: COLORS.warning };
                  if (lowerText.includes('accessory') || lowerText.includes('jewelry')) return { icon: '💎', label: 'Accessories', color: COLORS.accent };
                  if (lowerText.includes('style') || lowerText.includes('look')) return { icon: '✨', label: 'Style', color: COLORS.primary };
                  return { icon: '💡', label: 'General', color: COLORS.success };
                };
                const category = getSuggestionCategory(suggestionText);
                
                return (
                  <View key={index} style={styles.modalEnhancedSuggestionCard}>
                    <View style={styles.modalSuggestionHeader}>
                      <View style={styles.modalSuggestionNumber}>
                        <Text style={styles.modalSuggestionNumberText}>{index + 1}</Text>
                      </View>
                      <View style={[styles.modalSuggestionCategoryBadge, { backgroundColor: `${category.color}15` }]}>
                        <Text style={styles.modalSuggestionCategoryEmoji}>{category.icon}</Text>
                        <Text style={[styles.modalSuggestionCategoryText, { color: category.color }]}>
                          {category.label}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.modalSuggestionContentEnhanced}>
                      <Text style={styles.modalSuggestionText}>{suggestionText}</Text>
                      <View style={styles.modalSuggestionActions}>
                        <View style={styles.modalDifficultyIndicator}>
                          <Text style={styles.modalDifficultyLabel}>Difficulty:</Text>
                          <Text style={styles.modalDifficultyValue}>Easy</Text>
                        </View>
                        <View style={styles.modalImpactIndicator}>
                          <Text style={styles.modalImpactLabel}>Impact:</Text>
                          <View style={styles.modalImpactStars}>
                            {[1, 2, 3].map((star) => (
                              <Text key={star} style={[
                                styles.modalImpactStar,
                                { color: index < 2 ? COLORS.warning : COLORS.text.secondary }
                              ]}>★</Text>
                            ))}
                          </View>
                        </View>
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>
          ) : selectedData.suggestion?.suggestion && (
            <View style={styles.modalDetailSection}>
              {/* Single Suggestion Detail */}
              <View style={styles.modalSingleSuggestionHeader}>
                <View style={styles.modalSingleSuggestionBadge}>
                  <Text style={styles.modalSingleSuggestionNumber}>#{selectedData.suggestion.index}</Text>
                </View>
                {selectedData.suggestion.category && (
                  <View style={styles.modalSingleSuggestionCategory}>
                    <Text style={styles.modalSingleSuggestionCategoryText}>
                      {selectedData.suggestion.category} Tip
                    </Text>
                  </View>
                )}
              </View>
              
              <View style={styles.modalSuggestionDetail}>
                <Text style={styles.modalSuggestionDetailText}>{selectedData.suggestion.suggestion}</Text>
                <Text style={styles.modalSuggestionDetailDescription}>{selectedData.suggestion.description}</Text>
                
                <View style={styles.modalSuggestionTips}>
                  <Text style={styles.modalInfoLabel}>How to Apply</Text>
                  <Text style={styles.modalInfoText}>
                    {selectedData.suggestion.suggestion.includes('accessory') ? 
                      'Consider adding a statement piece like a watch, necklace, or scarf to create visual interest and elevate your overall look.' :
                      selectedData.suggestion.suggestion.includes('color') ?
                      'Experiment with complementary colors or different shades to enhance your outfit\'s visual appeal and create better harmony.' :
                      'Try implementing this suggestion gradually and observe how it changes your overall appearance and confidence.'}
                  </Text>
                </View>
                
                {/* Action Steps */}
                <View style={styles.modalActionSteps}>
                  <Text style={styles.modalInfoLabel}>Action Steps</Text>
                  <View style={styles.modalStepsList}>
                    <View style={styles.modalStep}>
                      <View style={styles.modalStepNumber}>
                        <Text style={styles.modalStepNumberText}>1</Text>
                      </View>
                      <Text style={styles.modalStepText}>
                        Identify the specific area mentioned in the suggestion
                      </Text>
                    </View>
                    <View style={styles.modalStep}>
                      <View style={styles.modalStepNumber}>
                        <Text style={styles.modalStepNumberText}>2</Text>
                      </View>
                      <Text style={styles.modalStepText}>
                        Make the adjustment gradually and observe the effect
                      </Text>
                    </View>
                    <View style={styles.modalStep}>
                      <View style={styles.modalStepNumber}>
                        <Text style={styles.modalStepNumberText}>3</Text>
                      </View>
                      <Text style={styles.modalStepText}>
                        Take a photo to compare before and after results
                      </Text>
                    </View>
                  </View>
                </View>
              </View>
            </View>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalContainer: {
    flex: 1,
    backgroundColor: COLORS.white,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.lightGray,
    backgroundColor: COLORS.white,
  },
  modalCloseButton: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    backgroundColor: COLORS.primary,
  },
  modalCloseText: {
    color: COLORS.white,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  modalTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '200',
    letterSpacing: 1,
    color: COLORS.text.primary,
    textAlign: 'center',
  },
  modalHeaderSpacer: {
    width: 80,
  },
  modalContent: {
    flex: 1,
    padding: 20,
  },
  modalDetailSection: {
    marginBottom: 24,
  },
  modalSectionTitle: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2.5,
    textTransform: 'uppercase',
    color: COLORS.text.secondary,
    marginBottom: 16,
  },
  modalSuggestionsOverview: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(67, 160, 71, 0.05)',
    padding: 20,
    marginBottom: 24,
  },
  modalOverviewIcon: {
    width: 48,
    height: 48,
    backgroundColor: 'rgba(67, 160, 71, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  modalOverviewEmoji: {
    fontSize: 24,
  },
  modalOverviewContent: {
    flex: 1,
  },
  modalOverviewTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.text.primary,
    marginBottom: 4,
  },
  modalOverviewSubtitle: {
    fontSize: 14,
    color: COLORS.text.secondary,
    lineHeight: 20,
  },
  modalEnhancedSuggestionCard: {
    backgroundColor: COLORS.white,
    padding: 20,
    marginBottom: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.06)',
  },
  modalSuggestionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalSuggestionNumber: {
    width: 32,
    height: 32,
    backgroundColor: COLORS.success,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  modalSuggestionNumberText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: '800',
  },
  modalSuggestionCategoryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginLeft: 12,
  },
  modalSuggestionCategoryEmoji: {
    fontSize: 14,
    marginRight: 6,
  },
  modalSuggestionCategoryText: {
    fontSize: 9,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 1.5,
  },
  modalSuggestionContentEnhanced: {
    flex: 1,
  },
  modalSuggestionText: {
    fontSize: 15,
    color: COLORS.text.primary,
    lineHeight: 22,
  },
  modalSuggestionActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(0, 0, 0, 0.05)',
  },
  modalDifficultyIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modalDifficultyLabel: {
    fontSize: 12,
    color: COLORS.text.secondary,
    marginRight: 6,
  },
  modalDifficultyValue: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.success,
  },
  modalImpactIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modalImpactLabel: {
    fontSize: 12,
    color: COLORS.text.secondary,
    marginRight: 6,
  },
  modalImpactStars: {
    flexDirection: 'row',
  },
  modalImpactStar: {
    fontSize: 14,
    marginRight: 2,
  },
  modalSingleSuggestionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 24,
  },
  modalSingleSuggestionBadge: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginRight: 12,
  },
  modalSingleSuggestionNumber: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.white,
  },
  modalSingleSuggestionCategory: {
    backgroundColor: 'rgba(33, 150, 243, 0.1)',
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  modalSingleSuggestionCategoryText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
  },
  modalSuggestionDetail: {
    backgroundColor: 'rgba(67, 160, 71, 0.05)',
    padding: 20,
  },
  modalSuggestionDetailText: {
    fontSize: 16,
    fontWeight: '200',
    letterSpacing: 0.5,
    color: COLORS.text.primary,
    marginBottom: 12,
    lineHeight: 24,
  },
  modalSuggestionDetailDescription: {
    fontSize: 15,
    color: COLORS.text.secondary,
    marginBottom: 20,
    lineHeight: 22,
  },
  modalSuggestionTips: {
    backgroundColor: COLORS.white,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(67, 160, 71, 0.2)',
  },
  modalInfoLabel: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2,
    textTransform: 'uppercase',
    color: COLORS.text.secondary,
    marginBottom: 8,
  },
  modalInfoText: {
    fontSize: 15,
    color: COLORS.text.secondary,
    lineHeight: 22,
  },
  modalActionSteps: {
    backgroundColor: 'rgba(67, 160, 71, 0.05)',
    padding: 16,
    marginTop: 20,
  },
  modalStepsList: {
    marginTop: 12,
  },
  modalStep: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  modalStepNumber: {
    width: 24,
    height: 24,
    backgroundColor: COLORS.success,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
    marginTop: 2,
  },
  modalStepNumberText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.white,
  },
  modalStepText: {
    fontSize: 14,
    color: COLORS.text.primary,
    flex: 1,
    lineHeight: 20,
  },
});

export default SuggestionsDetailsModal;
