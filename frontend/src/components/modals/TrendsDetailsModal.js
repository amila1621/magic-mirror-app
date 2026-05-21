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
import { TrendingUpIcon } from '../../utils/MaterialIcons';

const TrendsDetailsModal = ({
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
          <Text style={styles.modalTitle}>Trend Analysis</Text>
          <View style={styles.modalHeaderSpacer} />
        </View>
        
        <ScrollView style={styles.modalContent}>
          {selectedData.trend?.trend ? (
            <View style={styles.modalDetailSection}>
              <View style={styles.modalTrendDisplay}>
                <View style={styles.modalTrendIcon}>
                  <TrendingUpIcon size={48} color={COLORS.accent} />
                </View>
                <Text style={styles.modalTrendName}>{selectedData.trend.trend.name.replace(/_/g, ' ')}</Text>
                <Text style={styles.modalTrendMatch}>{selectedData.trend.matchPercentage}% Match</Text>
                <Text style={styles.modalTrendDescription}>{selectedData.trend.description}</Text>
              </View>
              
              <View style={styles.modalInfoCards}>
                <View style={styles.modalInfoCard}>
                  <Text style={styles.modalInfoLabel}>Trend Details</Text>
                  <Text style={styles.modalInfoText}>
                    This trend is currently popular and aligns well with your personal style preferences.
                    {selectedData.trend.trend.seasonality && ` Best suited for ${selectedData.trend.trend.seasonality}.`}
                  </Text>
                </View>
                
                <View style={styles.modalInfoCard}>
                  <Text style={styles.modalInfoLabel}>How to Enhance</Text>
                  <Text style={styles.modalInfoText}>
                    To better align with this trend, consider adding key pieces or adjusting proportions 
                    that emphasize the trend's core elements.
                  </Text>
                </View>
              </View>
            </View>
          ) : selectedData.trend?.count !== undefined && (
            <View style={styles.modalDetailSection}>
              <Text style={styles.modalSectionTitle}>Trend Overview</Text>
              <View style={styles.modalTrendOverview}>
                <Text style={styles.modalTrendCount}>
                  {selectedData.trend.count} Trend{selectedData.trend.count !== 1 ? 's' : ''} Matched
                </Text>
                <Text style={styles.modalTrendOverviewText}>{selectedData.trend.description}</Text>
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
  modalTrendDisplay: {
    alignItems: 'center',
    marginBottom: 24,
  },
  modalTrendIcon: {
    width: 80,
    height: 80,
    backgroundColor: 'rgba(196, 75, 140, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTrendName: {
    fontSize: 24,
    fontWeight: '200',
    letterSpacing: 1,
    color: COLORS.text.primary,
    marginBottom: 8,
    textTransform: 'capitalize',
  },
  modalTrendMatch: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.accent,
    marginBottom: 8,
  },
  modalTrendDescription: {
    fontSize: 16,
    color: COLORS.text.secondary,
    textAlign: 'center',
    lineHeight: 24,
  },
  modalTrendOverview: {
    backgroundColor: 'rgba(196, 75, 140, 0.05)',
    padding: 20,
    alignItems: 'center',
  },
  modalTrendCount: {
    fontSize: 22,
    fontWeight: 'bold',
    color: COLORS.accent,
    marginBottom: 8,
  },
  modalTrendOverviewText: {
    fontSize: 16,
    color: COLORS.text.secondary,
    textAlign: 'center',
    lineHeight: 24,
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
});

export default TrendsDetailsModal;
