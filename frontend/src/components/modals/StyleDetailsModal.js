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
import { StyleIcon, CheckIcon } from '../../utils/MaterialIcons';

const StyleDetailsModal = ({
  visible,
  onClose,
  selectedData,
  safeAnalysisResults,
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
          <Text style={styles.modalTitle}>Style Analysis</Text>
          <View style={styles.modalHeaderSpacer} />
        </View>
        
        <ScrollView style={styles.modalContent}>
          {selectedData.style && (
            <View style={styles.modalDetailSection}>
              {/* Style Category Display */}
              {selectedData.style.category && (
                <View style={styles.modalStyleDisplay}>
                  <View style={styles.modalStyleIcon}>
                    <StyleIcon size={48} color={COLORS.primary} />
                  </View>
                  <Text style={styles.modalStyleName}>
                    {selectedData.style.category.replace(/_/g, ' ')}
                  </Text>
                  <Text style={styles.modalStyleDescription}>
                    {selectedData.style.description || 'Your primary style category based on outfit analysis'}
                  </Text>
                </View>
              )}

              {/* Fit Assessment Section */}
              {selectedData.style.fit && (
                <View style={styles.modalFitSection}>
                  <View style={styles.modalFitHeader}>
                    <View style={styles.modalFitIcon}>
                      <CheckIcon size={24} color={COLORS.white} />
                    </View>
                    <Text style={styles.modalFitTitle}>Fit Assessment</Text>
                  </View>
                  
                  {safeAnalysisResults.fit?.assessment && (
                    <Text style={styles.modalFitAssessment}>
                      {safeAnalysisResults.fit.assessment}
                    </Text>
                  )}
                  
                  {safeAnalysisResults.fit?.details && safeAnalysisResults.fit.details.length > 0 && (
                    <View style={styles.modalFitDetailsList}>
                      <Text style={styles.modalInfoLabel}>Fit Details</Text>
                      {safeAnalysisResults.fit.details.map((detail, index) => (
                        <View key={index} style={styles.modalFitDetailItem}>
                          <View style={styles.modalFitDetailDot} />
                          <Text style={styles.modalFitDetailText}>{detail}</Text>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              )}

              {/* Style Characteristics */}
              <View style={styles.modalInfoCards}>
                <View style={styles.modalInfoCard}>
                  <Text style={styles.modalInfoLabel}>Style Characteristics</Text>
                  <Text style={styles.modalInfoText}>
                    {safeAnalysisResults.style.category === 'Business_Casual' || safeAnalysisResults.style.category === 'Business Casual' ? 
                      'This professional style balances formality with comfort, featuring structured pieces that maintain a polished appearance while allowing for flexibility in daily activities.' :
                      safeAnalysisResults.style.category === 'Casual' ?
                      'A relaxed and comfortable style that emphasizes ease of movement and practical functionality while maintaining a put-together appearance.' :
                      safeAnalysisResults.style.category === 'Smart_Casual' || safeAnalysisResults.style.category === 'Smart Casual' ?
                      'This versatile style combines casual comfort with refined elements, perfect for situations that require a polished yet approachable look.' :
                      'Your style combines various elements to create a unique aesthetic that reflects your personal preferences and lifestyle needs.'}
                  </Text>
                </View>
                
                {/* Style Elements */}
                {safeAnalysisResults.style.elements && safeAnalysisResults.style.elements.length > 0 && (
                  <View style={styles.modalInfoCard}>
                    <Text style={styles.modalInfoLabel}>Key Style Elements</Text>
                    <View style={styles.modalStyleElementsGrid}>
                      {safeAnalysisResults.style.elements.map((element, index) => (
                        <View key={index} style={styles.modalStyleElementBadge}>
                          <Text style={styles.modalStyleElementText}>
                            {element.replace(/_/g, ' ')}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>
                )}

                {/* Occasion and Formality */}
                <View style={styles.modalInfoCard}>
                  <Text style={styles.modalInfoLabel}>Best Occasions</Text>
                  <Text style={styles.modalInfoText}>
                    {(safeAnalysisResults.style.occasion || safeAnalysisResults.occasion) && 
                      `Perfect for ${(safeAnalysisResults.style.occasion || safeAnalysisResults.occasion).replace(/_/g, ' ')} occasions. `}
                    {safeAnalysisResults.style.formality && 
                      `Formality level: ${safeAnalysisResults.style.formality}.`}
                    {(!safeAnalysisResults.style.occasion && !safeAnalysisResults.occasion) &&
                      'Versatile style suitable for various occasions and settings.'}
                  </Text>
                </View>

                {/* Style Recommendations */}
                <View style={styles.modalInfoCard}>
                  <Text style={styles.modalInfoLabel}>Style Enhancement Tips</Text>
                  <Text style={styles.modalInfoText}>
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
  modalStyleDisplay: {
    alignItems: 'center',
    marginBottom: 24,
  },
  modalStyleIcon: {
    width: 80,
    height: 80,
    backgroundColor: 'rgba(33, 150, 243, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalStyleName: {
    fontSize: 24,
    fontWeight: '200',
    letterSpacing: 1,
    color: COLORS.text.primary,
    marginBottom: 8,
    textTransform: 'capitalize',
  },
  modalStyleDescription: {
    fontSize: 16,
    color: COLORS.text.secondary,
    textAlign: 'center',
    lineHeight: 24,
  },
  modalFitSection: {
    backgroundColor: 'rgba(67, 160, 71, 0.05)',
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
    backgroundColor: COLORS.success,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  modalFitTitle: {
    fontSize: 14,
    fontWeight: '200',
    letterSpacing: 1,
    color: COLORS.text.primary,
  },
  modalFitAssessment: {
    fontSize: 16,
    color: COLORS.text.primary,
    lineHeight: 24,
    marginBottom: 16,
  },
  modalFitDetailsList: {
    gap: 12,
  },
  modalFitDetailItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: COLORS.white,
    padding: 16,
  },
  modalFitDetailDot: {
    width: 8,
    height: 8,
    backgroundColor: COLORS.success,
    marginTop: 8,
    marginRight: 12,
  },
  modalFitDetailText: {
    fontSize: 14,
    color: COLORS.text.primary,
    lineHeight: 20,
    flex: 1,
  },
  modalInfoCards: {
    gap: 16,
  },
  modalInfoCard: {
    backgroundColor: 'rgba(0, 0, 0, 0.02)',
    padding: 16,
    borderLeftWidth: 3,
    borderLeftColor: COLORS.primary,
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
  modalStyleElementsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
  },
  modalStyleElementBadge: {
    backgroundColor: 'rgba(33, 150, 243, 0.1)',
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  modalStyleElementText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
    textTransform: 'capitalize',
  },
});

export default StyleDetailsModal;
