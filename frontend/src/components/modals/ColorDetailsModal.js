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

const ColorDetailsModal = ({
  visible,
  onClose,
  selectedData,
  safeAnalysisResults,
  renderProgressRing,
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
          <Text style={styles.modalTitle}>Color Analysis</Text>
          <View style={styles.modalHeaderSpacer} />
        </View>
        
        <ScrollView style={styles.modalContent}>
          {selectedData.color && (
            <View style={styles.modalDetailSection}>
              {/* Individual Color Display */}
              {selectedData.color.color && (
                <View style={styles.modalColorDisplay}>
                  <View style={[styles.modalColorCircle, { backgroundColor: selectedData.color.color?.toLowerCase() }]} />
                  <Text style={styles.modalColorName}>{selectedData.color.color}</Text>
                  <Text style={styles.modalColorDescription}>{selectedData.color.description}</Text>
                </View>
              )}
              
              {/* Complete Palette Display */}
              {selectedData.color.palette && (
                <View style={styles.modalPaletteSection}>
                  <Text style={styles.modalSectionTitle}>Complete Color Palette</Text>
                  <View style={styles.modalPaletteDisplay}>
                    <Text style={styles.modalPaletteType}>{selectedData.color.palette}</Text>
                    <View style={styles.modalPaletteGrid}>
                      <View style={styles.modalPrimaryColorSection}>
                        <Text style={styles.modalPaletteLabel}>Primary</Text>
                        <View style={[styles.modalPaletteColor, { backgroundColor: safeAnalysisResults.colors.primary.toLowerCase() }]} />
                        <Text style={styles.modalPaletteColorName}>{safeAnalysisResults.colors.primary}</Text>
                      </View>
                      {safeAnalysisResults.colors.secondary && safeAnalysisResults.colors.secondary.length > 0 && (
                        <View style={styles.modalSecondaryColorsSection}>
                          <Text style={styles.modalPaletteLabel}>Secondary Colors</Text>
                          <View style={styles.modalSecondaryGrid}>
                            {safeAnalysisResults.colors.secondary.slice(0, 4).map((color, index) => (
                              <View key={index} style={styles.modalSecondaryColorItem}>
                                <View style={[styles.modalSecondaryColor, { backgroundColor: color.toLowerCase() }]} />
                                <Text style={styles.modalSecondaryColorName}>{color}</Text>
                              </View>
                            ))}
                          </View>
                        </View>
                      )}
                    </View>
                  </View>
                </View>
              )}
            </View>
          )}
          
          {/* Color Harmony Analysis */}
          {(selectedData.color?.harmony !== undefined || selectedData.color?.percentage) && (
            <View style={styles.modalDetailSection}>
              <Text style={styles.modalSectionTitle}>Color Harmony Analysis</Text>
              <View style={styles.modalHarmonyDisplay}>
                {renderProgressRing(selectedData.color.percentage || (safeAnalysisResults.colors.harmony_rating * 100), 120, 12)}
                <View style={styles.modalHarmonyInfo}>
                  <Text style={styles.modalHarmonyText}>
                    Your color choices have {(selectedData.color.percentage || (safeAnalysisResults.colors.harmony_rating * 100)) > 80 ? 'excellent' : 
                                              (selectedData.color.percentage || (safeAnalysisResults.colors.harmony_rating * 100)) > 60 ? 'good' : 'moderate'} harmony
                  </Text>
                  <Text style={styles.modalHarmonyDescription}>
                    {selectedData.color.description || safeAnalysisResults.colors.harmony_assessment || 'Colors work well together to create a cohesive and visually appealing outfit.'}
                  </Text>
                </View>
              </View>
              
              {/* Harmony Improvement Tips */}
              <View style={styles.modalHarmonyTips}>
                <Text style={styles.modalInfoLabel}>Improvement Tips</Text>
                <View style={styles.modalTipsList}>
                  <Text style={styles.modalTipItem}>
                    • Try adding a complementary accent color through accessories
                  </Text>
                  <Text style={styles.modalTipItem}>
                    • Consider varying the saturation levels for more visual depth
                  </Text>
                  <Text style={styles.modalTipItem}>
                    • Use the 60-30-10 rule: 60% dominant, 30% secondary, 10% accent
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
    borderBottomWidth: 1,
    borderBottomColor: COLORS.lightGray,
    backgroundColor: COLORS.white,
  },
  modalCloseButton: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    backgroundColor: COLORS.primary,
    borderRadius: 20,
  },
  modalCloseText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '600',
  },
  modalTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: 'bold',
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
    fontSize: 20,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 16,
  },
  modalColorDisplay: {
    alignItems: 'center',
    marginBottom: 24,
  },
  modalColorCircle: {
    width: 100,
    height: 100,
    borderRadius: 50,
    marginBottom: 16,
    borderWidth: 4,
    borderColor: COLORS.white,
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 6,
  },
  modalColorName: {
    fontSize: 24,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 8,
  },
  modalColorDescription: {
    fontSize: 16,
    color: COLORS.text.secondary,
    textAlign: 'center',
    lineHeight: 24,
  },
  modalPaletteSection: {
    marginBottom: 24,
  },
  modalPaletteDisplay: {
    backgroundColor: 'rgba(0, 0, 0, 0.02)',
    borderRadius: 16,
    padding: 20,
  },
  modalPaletteType: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.text.primary,
    textAlign: 'center',
    marginBottom: 20,
    textTransform: 'capitalize',
  },
  modalPaletteGrid: {
    gap: 20,
  },
  modalPrimaryColorSection: {
    alignItems: 'center',
    paddingBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0, 0, 0, 0.1)',
  },
  modalPaletteLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text.secondary,
    marginBottom: 12,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  modalPaletteColor: {
    width: 80,
    height: 80,
    borderRadius: 40,
    marginBottom: 12,
    borderWidth: 4,
    borderColor: COLORS.white,
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 6,
  },
  modalPaletteColorName: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.text.primary,
    textTransform: 'capitalize',
  },
  modalSecondaryColorsSection: {
    alignItems: 'center',
  },
  modalSecondaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 16,
  },
  modalSecondaryColorItem: {
    alignItems: 'center',
    width: 70,
  },
  modalSecondaryColor: {
    width: 50,
    height: 50,
    borderRadius: 25,
    marginBottom: 8,
    borderWidth: 3,
    borderColor: COLORS.white,
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  modalSecondaryColorName: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.text.primary,
    textAlign: 'center',
    textTransform: 'capitalize',
  },
  modalHarmonyDisplay: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(33, 150, 243, 0.05)',
    borderRadius: 16,
    padding: 20,
  },
  modalHarmonyInfo: {
    flex: 1,
    marginLeft: 20,
  },
  modalHarmonyText: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: 8,
  },
  modalHarmonyDescription: {
    fontSize: 14,
    color: COLORS.text.secondary,
    lineHeight: 20,
  },
  modalHarmonyTips: {
    backgroundColor: 'rgba(33, 150, 243, 0.05)',
    borderRadius: 12,
    padding: 16,
    marginTop: 20,
    borderLeftWidth: 3,
    borderLeftColor: COLORS.primary,
  },
  modalInfoLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: 8,
  },
  modalTipsList: {
    marginTop: 12,
  },
  modalTipItem: {
    fontSize: 14,
    color: COLORS.text.secondary,
    lineHeight: 20,
    marginBottom: 8,
  },
});

export default ColorDetailsModal;
