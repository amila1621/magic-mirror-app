import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { useTheme } from '../../utils/ThemeContext';

const SuggestionsDetailsModal = ({
  visible,
  onClose,
  selectedData,
}) => {
  const { theme } = useTheme();

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={[styles.modalContainer, { backgroundColor: theme.surface }]}>
        <View style={[styles.modalHeader, { borderBottomColor: theme.border, backgroundColor: theme.surface }]}>
          <TouchableOpacity
            style={[styles.modalCloseButton, { backgroundColor: theme.primary }]}
            onPress={onClose}
          >
            <Text style={styles.modalCloseText}>Done</Text>
          </TouchableOpacity>
          <Text style={[styles.modalTitle, { color: theme.text.primary }]}>
            {selectedData.suggestion?.category ? `${selectedData.suggestion.category} Tips` : 'Style Suggestions'}
          </Text>
          <View style={styles.modalHeaderSpacer} />
        </View>

        <ScrollView style={styles.modalContent}>
          {selectedData.suggestion?.all ? (
            <View style={styles.modalDetailSection}>
              <View style={[styles.modalSuggestionsOverview, { backgroundColor: theme.primaryPale }]}>
                <View style={[styles.modalOverviewIcon, { backgroundColor: theme.success + '20' }]}>
                  <Text style={styles.modalOverviewEmoji}>🎯</Text>
                </View>
                <View style={styles.modalOverviewContent}>
                  <Text style={[styles.modalOverviewTitle, { color: theme.text.primary }]}>
                    {selectedData.suggestion.all.length} Personalized Recommendations
                  </Text>
                  <Text style={[styles.modalOverviewSubtitle, { color: theme.text.secondary }]}>
                    AI-powered styling tips based on your outfit analysis
                  </Text>
                </View>
              </View>

              <Text style={[styles.modalSectionTitle, { color: theme.text.secondary }]}>All Recommendations</Text>
              {selectedData.suggestion.all.map((suggestion, index) => {
                const suggestionText = typeof suggestion === 'object' ? suggestion.text || String(suggestion) : suggestion;
                const getSuggestionCategory = (text) => {
                  const lowerText = text.toLowerCase();
                  if (lowerText.includes('color') || lowerText.includes('shade')) return { icon: '🎨', label: 'Color', color: theme.gold || theme.primary };
                  if (lowerText.includes('fit') || lowerText.includes('size')) return { icon: '📏', label: 'Fit', color: theme.warning || theme.primary };
                  if (lowerText.includes('accessory') || lowerText.includes('jewelry')) return { icon: '💎', label: 'Accessories', color: theme.accent };
                  if (lowerText.includes('style') || lowerText.includes('look')) return { icon: '✨', label: 'Style', color: theme.primary };
                  return { icon: '💡', label: 'General', color: theme.success };
                };
                const category = getSuggestionCategory(suggestionText);

                return (
                  <View key={index} style={[styles.modalEnhancedSuggestionCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                    <View style={styles.modalSuggestionHeader}>
                      <View style={[styles.modalSuggestionNumber, { backgroundColor: theme.success }]}>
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
                      <Text style={[styles.modalSuggestionText, { color: theme.text.primary }]}>{suggestionText}</Text>
                      <View style={[styles.modalSuggestionActions, { borderTopColor: theme.border }]}>
                        <View style={styles.modalDifficultyIndicator}>
                          <Text style={[styles.modalDifficultyLabel, { color: theme.text.secondary }]}>Difficulty:</Text>
                          <Text style={[styles.modalDifficultyValue, { color: theme.success }]}>Easy</Text>
                        </View>
                        <View style={styles.modalImpactIndicator}>
                          <Text style={[styles.modalImpactLabel, { color: theme.text.secondary }]}>Impact:</Text>
                          <View style={styles.modalImpactStars}>
                            {[1, 2, 3].map((star) => (
                              <Text key={star} style={[
                                styles.modalImpactStar,
                                { color: index < 2 ? theme.warning || theme.primary : theme.text.secondary }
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
              <View style={styles.modalSingleSuggestionHeader}>
                <View style={[styles.modalSingleSuggestionBadge, { backgroundColor: theme.primary }]}>
                  <Text style={styles.modalSingleSuggestionNumber}>#{selectedData.suggestion.index}</Text>
                </View>
                {selectedData.suggestion.category && (
                  <View style={[styles.modalSingleSuggestionCategory, { backgroundColor: theme.primaryPale }]}>
                    <Text style={[styles.modalSingleSuggestionCategoryText, { color: theme.primary }]}>
                      {selectedData.suggestion.category} Tip
                    </Text>
                  </View>
                )}
              </View>

              <View style={[styles.modalSuggestionDetail, { backgroundColor: theme.primaryPale }]}>
                <Text style={[styles.modalSuggestionDetailText, { color: theme.text.primary }]}>{selectedData.suggestion.suggestion}</Text>
                <Text style={[styles.modalSuggestionDetailDescription, { color: theme.text.secondary }]}>{selectedData.suggestion.description}</Text>

                <View style={[styles.modalSuggestionTips, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <Text style={[styles.modalInfoLabel, { color: theme.text.secondary }]}>How to Apply</Text>
                  <Text style={[styles.modalInfoText, { color: theme.text.secondary }]}>
                    {selectedData.suggestion.suggestion.includes('accessory') ?
                      'Consider adding a statement piece like a watch, necklace, or scarf to create visual interest and elevate your overall look.' :
                      selectedData.suggestion.suggestion.includes('color') ?
                      'Experiment with complementary colors or different shades to enhance your outfit\'s visual appeal and create better harmony.' :
                      'Try implementing this suggestion gradually and observe how it changes your overall appearance and confidence.'}
                  </Text>
                </View>

                <View style={[styles.modalActionSteps, { backgroundColor: theme.primaryPale }]}>
                  <Text style={[styles.modalInfoLabel, { color: theme.text.secondary }]}>Action Steps</Text>
                  <View style={styles.modalStepsList}>
                    <View style={styles.modalStep}>
                      <View style={[styles.modalStepNumber, { backgroundColor: theme.success }]}>
                        <Text style={styles.modalStepNumberText}>1</Text>
                      </View>
                      <Text style={[styles.modalStepText, { color: theme.text.primary }]}>
                        Identify the specific area mentioned in the suggestion
                      </Text>
                    </View>
                    <View style={styles.modalStep}>
                      <View style={[styles.modalStepNumber, { backgroundColor: theme.success }]}>
                        <Text style={styles.modalStepNumberText}>2</Text>
                      </View>
                      <Text style={[styles.modalStepText, { color: theme.text.primary }]}>
                        Make the adjustment gradually and observe the effect
                      </Text>
                    </View>
                    <View style={styles.modalStep}>
                      <View style={[styles.modalStepNumber, { backgroundColor: theme.success }]}>
                        <Text style={styles.modalStepNumberText}>3</Text>
                      </View>
                      <Text style={[styles.modalStepText, { color: theme.text.primary }]}>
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
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
  },
  modalCloseButton: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  modalCloseText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  modalTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.3,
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
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    marginBottom: 16,
  },
  modalSuggestionsOverview: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 20,
    marginBottom: 24,
  },
  modalOverviewIcon: {
    width: 48,
    height: 48,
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
    marginBottom: 4,
  },
  modalOverviewSubtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  modalEnhancedSuggestionCard: {
    padding: 20,
    marginBottom: 16,
    borderWidth: 1,
    borderRadius: 8,
  },
  modalSuggestionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalSuggestionNumber: {
    width: 32,
    height: 32,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  modalSuggestionNumberText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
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
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  modalSuggestionContentEnhanced: {
    flex: 1,
  },
  modalSuggestionText: {
    fontSize: 15,
    lineHeight: 22,
  },
  modalSuggestionActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
  },
  modalDifficultyIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modalDifficultyLabel: {
    fontSize: 12,
    marginRight: 6,
  },
  modalDifficultyValue: {
    fontSize: 12,
    fontWeight: '600',
  },
  modalImpactIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modalImpactLabel: {
    fontSize: 12,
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
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginRight: 12,
  },
  modalSingleSuggestionNumber: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  modalSingleSuggestionCategory: {
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  modalSingleSuggestionCategoryText: {
    fontSize: 12,
    fontWeight: '600',
  },
  modalSuggestionDetail: {
    padding: 20,
  },
  modalSuggestionDetailText: {
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: 0.3,
    marginBottom: 12,
    lineHeight: 24,
  },
  modalSuggestionDetailDescription: {
    fontSize: 15,
    marginBottom: 20,
    lineHeight: 22,
  },
  modalSuggestionTips: {
    padding: 16,
    borderWidth: 1,
    borderRadius: 8,
  },
  modalInfoLabel: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  modalInfoText: {
    fontSize: 15,
    lineHeight: 22,
  },
  modalActionSteps: {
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
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
    marginTop: 2,
  },
  modalStepNumberText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  modalStepText: {
    fontSize: 14,
    flex: 1,
    lineHeight: 20,
  },
});

export default SuggestionsDetailsModal;
