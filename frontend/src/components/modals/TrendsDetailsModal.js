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
import { TrendingUpIcon } from '../../utils/MaterialIcons';

const TrendsDetailsModal = ({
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
          <Text style={[styles.modalTitle, { color: theme.text.primary }]}>Trend Analysis</Text>
          <View style={styles.modalHeaderSpacer} />
        </View>

        <ScrollView style={styles.modalContent}>
          {selectedData.trend?.trend ? (
            <View style={styles.modalDetailSection}>
              <View style={styles.modalTrendDisplay}>
                <View style={[styles.modalTrendIcon, { backgroundColor: theme.accentPale }]}>
                  <TrendingUpIcon size={48} color={theme.accent} />
                </View>
                <Text style={[styles.modalTrendName, { color: theme.text.primary }]}>{selectedData.trend.trend.name.replace(/_/g, ' ')}</Text>
                <Text style={[styles.modalTrendMatch, { color: theme.accent }]}>{selectedData.trend.matchPercentage}% Match</Text>
                <Text style={[styles.modalTrendDescription, { color: theme.text.secondary }]}>{selectedData.trend.description}</Text>
              </View>

              <View style={styles.modalInfoCards}>
                <View style={[styles.modalInfoCard, { backgroundColor: theme.primaryPale, borderLeftColor: theme.primary }]}>
                  <Text style={[styles.modalInfoLabel, { color: theme.text.secondary }]}>Trend Details</Text>
                  <Text style={[styles.modalInfoText, { color: theme.text.secondary }]}>
                    This trend is currently popular and aligns well with your personal style preferences.
                    {selectedData.trend.trend.seasonality && ` Best suited for ${selectedData.trend.trend.seasonality}.`}
                  </Text>
                </View>

                <View style={[styles.modalInfoCard, { backgroundColor: theme.primaryPale, borderLeftColor: theme.primary }]}>
                  <Text style={[styles.modalInfoLabel, { color: theme.text.secondary }]}>How to Enhance</Text>
                  <Text style={[styles.modalInfoText, { color: theme.text.secondary }]}>
                    To better align with this trend, consider adding key pieces or adjusting proportions
                    that emphasize the trend's core elements.
                  </Text>
                </View>
              </View>
            </View>
          ) : selectedData.trend?.count !== undefined && (
            <View style={styles.modalDetailSection}>
              <Text style={[styles.modalSectionTitle, { color: theme.text.secondary }]}>Trend Overview</Text>
              <View style={[styles.modalTrendOverview, { backgroundColor: theme.accentPale }]}>
                <Text style={[styles.modalTrendCount, { color: theme.accent }]}>
                  {selectedData.trend.count} Trend{selectedData.trend.count !== 1 ? 's' : ''} Matched
                </Text>
                <Text style={[styles.modalTrendOverviewText, { color: theme.text.secondary }]}>{selectedData.trend.description}</Text>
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
  modalTrendDisplay: {
    alignItems: 'center',
    marginBottom: 24,
  },
  modalTrendIcon: {
    width: 80,
    height: 80,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
    borderRadius: 12,
  },
  modalTrendName: {
    fontSize: 24,
    fontWeight: '600',
    letterSpacing: 0.3,
    marginBottom: 8,
    textTransform: 'capitalize',
  },
  modalTrendMatch: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 8,
  },
  modalTrendDescription: {
    fontSize: 16,
    textAlign: 'center',
    lineHeight: 24,
  },
  modalTrendOverview: {
    padding: 20,
    alignItems: 'center',
  },
  modalTrendCount: {
    fontSize: 22,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  modalTrendOverviewText: {
    fontSize: 16,
    textAlign: 'center',
    lineHeight: 24,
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
});

export default TrendsDetailsModal;
