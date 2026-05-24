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

const ColorDetailsModal = ({
  visible,
  onClose,
  selectedData,
  safeAnalysisResults,
  renderProgressRing,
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
          <Text style={[styles.modalTitle, { color: theme.text.primary }]}>Color Analysis</Text>
          <View style={styles.modalHeaderSpacer} />
        </View>

        <ScrollView style={styles.modalContent}>
          {selectedData.color && (
            <View style={styles.modalDetailSection}>
              {selectedData.color.color && (
                <View style={styles.modalColorDisplay}>
                  <View style={[styles.modalColorCircle, { backgroundColor: selectedData.color.color?.toLowerCase(), borderColor: theme.border }]} />
                  <Text style={[styles.modalColorName, { color: theme.text.primary }]}>{selectedData.color.color}</Text>
                  <Text style={[styles.modalColorDescription, { color: theme.text.secondary }]}>{selectedData.color.description}</Text>
                </View>
              )}

              {selectedData.color.palette && (
                <View style={styles.modalPaletteSection}>
                  <Text style={[styles.modalSectionTitle, { color: theme.text.secondary }]}>Complete Color Palette</Text>
                  <View style={[styles.modalPaletteDisplay, { backgroundColor: theme.primaryPale }]}>
                    <Text style={[styles.modalPaletteType, { color: theme.text.primary }]}>{selectedData.color.palette}</Text>
                    <View style={styles.modalPaletteGrid}>
                      <View style={[styles.modalPrimaryColorSection, { borderBottomColor: theme.border }]}>
                        <Text style={[styles.modalPaletteLabel, { color: theme.text.secondary }]}>Primary</Text>
                        <View style={[styles.modalPaletteColor, { backgroundColor: safeAnalysisResults.colors.primary.toLowerCase(), borderColor: theme.border }]} />
                        <Text style={[styles.modalPaletteColorName, { color: theme.text.primary }]}>{safeAnalysisResults.colors.primary}</Text>
                      </View>
                      {safeAnalysisResults.colors.secondary && safeAnalysisResults.colors.secondary.length > 0 && (
                        <View style={styles.modalSecondaryColorsSection}>
                          <Text style={[styles.modalPaletteLabel, { color: theme.text.secondary }]}>Secondary Colors</Text>
                          <View style={styles.modalSecondaryGrid}>
                            {safeAnalysisResults.colors.secondary.slice(0, 4).map((color, index) => (
                              <View key={index} style={styles.modalSecondaryColorItem}>
                                <View style={[styles.modalSecondaryColor, { backgroundColor: color.toLowerCase(), borderColor: theme.border }]} />
                                <Text style={[styles.modalSecondaryColorName, { color: theme.text.primary }]}>{color}</Text>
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

          {(selectedData.color?.harmony !== undefined || selectedData.color?.percentage) && (
            <View style={styles.modalDetailSection}>
              <Text style={[styles.modalSectionTitle, { color: theme.text.secondary }]}>Color Harmony Analysis</Text>
              <View style={[styles.modalHarmonyDisplay, { backgroundColor: theme.primaryPale }]}>
                {renderProgressRing(selectedData.color.percentage || (safeAnalysisResults.colors.harmony_rating * 100), 120, 12)}
                <View style={styles.modalHarmonyInfo}>
                  <Text style={[styles.modalHarmonyText, { color: theme.text.primary }]}>
                    Your color choices have {(selectedData.color.percentage || (safeAnalysisResults.colors.harmony_rating * 100)) > 80 ? 'excellent' :
                                              (selectedData.color.percentage || (safeAnalysisResults.colors.harmony_rating * 100)) > 60 ? 'good' : 'moderate'} harmony
                  </Text>
                  <Text style={[styles.modalHarmonyDescription, { color: theme.text.secondary }]}>
                    {selectedData.color.description || safeAnalysisResults.colors.harmony_assessment || 'Colors work well together to create a cohesive and visually appealing outfit.'}
                  </Text>
                </View>
              </View>

              <View style={[styles.modalHarmonyTips, { backgroundColor: theme.primaryPale, borderLeftColor: theme.primary }]}>
                <Text style={[styles.modalInfoLabel, { color: theme.text.secondary }]}>Improvement Tips</Text>
                <View style={styles.modalTipsList}>
                  <Text style={[styles.modalTipItem, { color: theme.text.secondary }]}>
                    • Try adding a complementary accent color through accessories
                  </Text>
                  <Text style={[styles.modalTipItem, { color: theme.text.secondary }]}>
                    • Consider varying the saturation levels for more visual depth
                  </Text>
                  <Text style={[styles.modalTipItem, { color: theme.text.secondary }]}>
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
  modalColorDisplay: {
    alignItems: 'center',
    marginBottom: 24,
  },
  modalColorCircle: {
    width: 80,
    height: 80,
    marginBottom: 16,
    borderWidth: 1,
    borderRadius: 40,
  },
  modalColorName: {
    fontSize: 24,
    fontWeight: '600',
    letterSpacing: 0.3,
    marginBottom: 8,
  },
  modalColorDescription: {
    fontSize: 16,
    textAlign: 'center',
    lineHeight: 24,
  },
  modalPaletteSection: {
    marginBottom: 24,
  },
  modalPaletteDisplay: {
    padding: 20,
  },
  modalPaletteType: {
    fontSize: 18,
    fontWeight: '600',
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
  },
  modalPaletteLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  modalPaletteColor: {
    width: 60,
    height: 60,
    marginBottom: 12,
    borderWidth: 1,
    borderRadius: 4,
  },
  modalPaletteColorName: {
    fontSize: 16,
    fontWeight: '600',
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
    width: 40,
    height: 40,
    marginBottom: 8,
    borderWidth: 1,
    borderRadius: 4,
  },
  modalSecondaryColorName: {
    fontSize: 12,
    fontWeight: '500',
    textAlign: 'center',
    textTransform: 'capitalize',
  },
  modalHarmonyDisplay: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 20,
  },
  modalHarmonyInfo: {
    flex: 1,
    marginLeft: 20,
  },
  modalHarmonyText: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 8,
  },
  modalHarmonyDescription: {
    fontSize: 14,
    lineHeight: 20,
  },
  modalHarmonyTips: {
    padding: 16,
    marginTop: 20,
    borderLeftWidth: 3,
  },
  modalInfoLabel: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  modalTipsList: {
    marginTop: 12,
  },
  modalTipItem: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 8,
  },
});

export default ColorDetailsModal;
