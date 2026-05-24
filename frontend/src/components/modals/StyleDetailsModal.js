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
import { StyleIcon, CheckIcon } from '../../utils/MaterialIcons';

const StyleDetailsModal = ({
  visible,
  onClose,
  selectedData,
  safeAnalysisResults,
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
          <Text style={[styles.modalTitle, { color: theme.text.primary }]}>Style Analysis</Text>
          <View style={styles.modalHeaderSpacer} />
        </View>

        <ScrollView style={styles.modalContent}>
          {selectedData.style && (
            <View style={styles.modalDetailSection}>
              {selectedData.style.category && (
                <View style={styles.modalStyleDisplay}>
                  <View style={[styles.modalStyleIcon, { backgroundColor: theme.primaryPale }]}>
                    <StyleIcon size={48} color={theme.primary} />
                  </View>
                  <Text style={[styles.modalStyleName, { color: theme.text.primary }]}>
                    {selectedData.style.category.replace(/_/g, ' ')}
                  </Text>
                  <Text style={[styles.modalStyleDescription, { color: theme.text.secondary }]}>
                    {selectedData.style.description || 'Your primary style category based on outfit analysis'}
                  </Text>
                </View>
              )}

              {selectedData.style.fit && (
                <View style={[styles.modalFitSection, { backgroundColor: theme.primaryPale }]}>
                  <View style={styles.modalFitHeader}>
                    <View style={[styles.modalFitIcon, { backgroundColor: theme.success }]}>
                      <CheckIcon size={24} color={theme.white} />
                    </View>
                    <Text style={[styles.modalFitTitle, { color: theme.text.primary }]}>Fit Assessment</Text>
                  </View>

                  {safeAnalysisResults.fit?.assessment && (
                    <Text style={[styles.modalFitAssessment, { color: theme.text.primary }]}>
                      {safeAnalysisResults.fit.assessment}
                    </Text>
                  )}

                  {safeAnalysisResults.fit?.details && safeAnalysisResults.fit.details.length > 0 && (
                    <View style={styles.modalFitDetailsList}>
                      <Text style={[styles.modalInfoLabel, { color: theme.text.secondary }]}>Fit Details</Text>
                      {safeAnalysisResults.fit.details.map((detail, index) => (
                        <View key={index} style={[styles.modalFitDetailItem, { backgroundColor: theme.surface }]}>
                          <View style={[styles.modalFitDetailDot, { backgroundColor: theme.success }]} />
                          <Text style={[styles.modalFitDetailText, { color: theme.text.primary }]}>{detail}</Text>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              )}

              <View style={styles.modalInfoCards}>
                <View style={[styles.modalInfoCard, { backgroundColor: theme.primaryPale, borderLeftColor: theme.primary }]}>
                  <Text style={[styles.modalInfoLabel, { color: theme.text.secondary }]}>Style Characteristics</Text>
                  <Text style={[styles.modalInfoText, { color: theme.text.secondary }]}>
                    {safeAnalysisResults.style.category === 'Business_Casual' || safeAnalysisResults.style.category === 'Business Casual' ?
                      'This professional style balances formality with comfort, featuring structured pieces that maintain a polished appearance while allowing for flexibility in daily activities.' :
                      safeAnalysisResults.style.category === 'Casual' ?
                      'A relaxed and comfortable style that emphasizes ease of movement and practical functionality while maintaining a put-together appearance.' :
                      safeAnalysisResults.style.category === 'Smart_Casual' || safeAnalysisResults.style.category === 'Smart Casual' ?
                      'This versatile style combines casual comfort with refined elements, perfect for situations that require a polished yet approachable look.' :
                      'Your style combines various elements to create a unique aesthetic that reflects your personal preferences and lifestyle needs.'}
                  </Text>
                </View>

                {safeAnalysisResults.style.elements && safeAnalysisResults.style.elements.length > 0 && (
                  <View style={[styles.modalInfoCard, { backgroundColor: theme.primaryPale, borderLeftColor: theme.primary }]}>
                    <Text style={[styles.modalInfoLabel, { color: theme.text.secondary }]}>Key Style Elements</Text>
                    <View style={styles.modalStyleElementsGrid}>
                      {safeAnalysisResults.style.elements.map((element, index) => (
                        <View key={index} style={[styles.modalStyleElementBadge, { backgroundColor: theme.primaryPale }]}>
                          <Text style={[styles.modalStyleElementText, { color: theme.primary }]}>
                            {element.replace(/_/g, ' ')}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>
                )}

                <View style={[styles.modalInfoCard, { backgroundColor: theme.primaryPale, borderLeftColor: theme.primary }]}>
                  <Text style={[styles.modalInfoLabel, { color: theme.text.secondary }]}>Best Occasions</Text>
                  <Text style={[styles.modalInfoText, { color: theme.text.secondary }]}>
                    {(safeAnalysisResults.style.occasion || safeAnalysisResults.occasion) &&
                      `Perfect for ${(safeAnalysisResults.style.occasion || safeAnalysisResults.occasion).replace(/_/g, ' ')} occasions. `}
                    {safeAnalysisResults.style.formality &&
                      `Formality level: ${safeAnalysisResults.style.formality}.`}
                    {(!safeAnalysisResults.style.occasion && !safeAnalysisResults.occasion) &&
                      'Versatile style suitable for various occasions and settings.'}
                  </Text>
                </View>

                <View style={[styles.modalInfoCard, { backgroundColor: theme.primaryPale, borderLeftColor: theme.primary }]}>
                  <Text style={[styles.modalInfoLabel, { color: theme.text.secondary }]}>Style Enhancement Tips</Text>
                  <Text style={[styles.modalInfoText, { color: theme.text.secondary }]}>
                    {safeAnalysisResults.style.category === 'Business_Casual' || safeAnalysisResults.style.category === 'Business Casual' ?
                      'To enhance this style, focus on quality fabrics, proper fit, and subtle accessories. Consider adding a blazer or structured jacket for more formal occasions.' :
                      'Experiment with layering, textures, and accessories to add visual interest while maintaining the overall aesthetic. Focus on pieces that can be mixed and matched for versatility.'}
                  </Text>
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
  modalStyleDisplay: {
    alignItems: 'center',
    marginBottom: 24,
  },
  modalStyleIcon: {
    width: 80,
    height: 80,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
    borderRadius: 12,
  },
  modalStyleName: {
    fontSize: 24,
    fontWeight: '600',
    letterSpacing: 0.3,
    marginBottom: 8,
    textTransform: 'capitalize',
  },
  modalStyleDescription: {
    fontSize: 16,
    textAlign: 'center',
    lineHeight: 24,
  },
  modalFitSection: {
    padding: 20,
    marginBottom: 20,
  },
  modalFitHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalFitIcon: {
    width: 48,
    height: 48,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
    borderRadius: 8,
  },
  modalFitTitle: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  modalFitAssessment: {
    fontSize: 16,
    lineHeight: 24,
    marginBottom: 16,
  },
  modalFitDetailsList: {
    gap: 12,
  },
  modalFitDetailItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 16,
  },
  modalFitDetailDot: {
    width: 8,
    height: 8,
    marginTop: 8,
    marginRight: 12,
  },
  modalFitDetailText: {
    fontSize: 14,
    lineHeight: 20,
    flex: 1,
  },
  modalInfoCards: {
    gap: 16,
  },
  modalInfoCard: {
    padding: 16,
    borderLeftWidth: 3,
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
  modalStyleElementsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
  },
  modalStyleElementBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  modalStyleElementText: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
});

export default StyleDetailsModal;
