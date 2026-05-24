import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  Share,
  Clipboard,
  ActivityIndicator
} from 'react-native';
import { Modal, Button } from '../design-system';
import { COLORS } from '../constants/colors';
import { useDeepLinking } from '../utils/deepLinking';
import { outfitApi } from '../api';

const ShareModal = ({ visible, onClose, outfit, shareType = 'outfit' }) => {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [shareUrl, setShareUrl] = useState(null);
  const { generateUniversalLink } = useDeepLinking();

  const generateShareUrl = async () => {
    if (shareUrl) return shareUrl;

    setLoading(true);
    try {
      // Generate share token from API
      const response = await outfitApi.shareOutfit(outfit.id, {
        type: shareType,
        expires_in: 30 * 24 * 60 * 60, // 30 days
      });

      const shareToken = response.data?.shareToken || 'demo-token';
      
      // Generate universal link
      const url = generateUniversalLink('SHARED_OUTFIT', {
        outfitId: outfit.id,
        token: shareToken
      });

      setShareUrl(url);
      return url;
    } catch (error) {
      console.error('Error generating share URL:', error);
      Alert.alert('Error', 'Failed to generate share link');
      return null;
    } finally {
      setLoading(false);
    }
  };

  const handleNativeShare = async () => {
    const url = await generateShareUrl();
    if (!url) return;

    try {
      const shareData = {
        title: `Check out this ${shareType}!`,
        message: `Take a look at this amazing ${shareType} I found: ${outfit.title || 'Awesome outfit'}`,
        url: url,
      };

      const result = await Share.share(shareData);
      
      if (result.action === Share.sharedAction) {
        if (result.activityType) {
          console.log(`Shared via ${result.activityType}`);
        } else {
          console.log('Shared successfully');
        }
        onClose();
      }
    } catch (error) {
      console.error('Error sharing:', error);
      Alert.alert('Error', 'Failed to share');
    }
  };

  const handleCopyLink = async () => {
    const url = await generateShareUrl();
    if (!url) return;

    try {
      await Clipboard.setString(url);
      Alert.alert('Success', 'Link copied to clipboard!');
      onClose();
    } catch (error) {
      console.error('Error copying to clipboard:', error);
      Alert.alert('Error', 'Failed to copy link');
    }
  };

  const handleEmailShare = async () => {
    const url = await generateShareUrl();
    if (!url) return;

    try {
      const subject = encodeURIComponent(`Check out this ${shareType}!`);
      const body = encodeURIComponent(
        `Hi!\n\nI wanted to share this amazing ${shareType} with you: ${outfit.title || 'Awesome outfit'}\n\nCheck it out here: ${url}\n\nBest regards!`
      );
      
      const emailUrl = `mailto:?subject=${subject}&body=${body}`;
      
      const { Linking } = require('react-native');
      const canOpen = await Linking.canOpenURL(emailUrl);
      
      if (canOpen) {
        await Linking.openURL(emailUrl);
        onClose();
      } else {
        Alert.alert('Error', 'Email app not available');
      }
    } catch (error) {
      console.error('Error opening email:', error);
      Alert.alert('Error', 'Failed to open email');
    }
  };

  const handleSocialShare = async (platform) => {
    const url = await generateShareUrl();
    if (!url) return;

    try {
      const { Linking } = require('react-native');
      let socialUrl;

      switch (platform) {
        case 'twitter':
          const tweetText = encodeURIComponent(
            `Check out this amazing ${shareType}! ${outfit.title || ''} ${url}`
          );
          socialUrl = `https://twitter.com/intent/tweet?text=${tweetText}`;
          break;
          
        case 'facebook':
          socialUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
          break;
          
        case 'whatsapp':
          const whatsappText = encodeURIComponent(
            `Check out this amazing ${shareType}! ${outfit.title || ''} ${url}`
          );
          socialUrl = `whatsapp://send?text=${whatsappText}`;
          break;
          
        default:
          throw new Error('Unsupported platform');
      }

      const canOpen = await Linking.canOpenURL(socialUrl);
      if (canOpen) {
        await Linking.openURL(socialUrl);
        onClose();
      } else {
        Alert.alert('Error', `${platform} app not available`);
      }
    } catch (error) {
      console.error(`Error sharing to ${platform}:`, error);
      Alert.alert('Error', `Failed to share to ${platform}`);
    }
  };

  const shareOptions = [
    {
      title: 'Share via...',
      icon: '📱',
      onPress: handleNativeShare,
      description: 'Use native share options'
    },
    {
      title: 'Copy Link',
      icon: '🔗',
      onPress: handleCopyLink,
      description: 'Copy shareable link'
    },
    {
      title: 'Email',
      icon: '📧',
      onPress: handleEmailShare,
      description: 'Share via email'
    },
    {
      title: 'WhatsApp',
      icon: '💬',
      onPress: () => handleSocialShare('whatsapp'),
      description: 'Share on WhatsApp'
    },
    {
      title: 'Twitter',
      icon: '🐦',
      onPress: () => handleSocialShare('twitter'),
      description: 'Share on Twitter'
    },
    {
      title: 'Facebook',
      icon: '👤',
      onPress: () => handleSocialShare('facebook'),
      description: 'Share on Facebook'
    },
  ];

  return (
    <Modal
      visible={visible}
      onClose={onClose}
      title={`Share ${shareType}`}
      size="md"
    >
      <View style={styles.container}>
        <View style={styles.outfitInfo}>
          <Text style={styles.outfitTitle}>
            {outfit?.title || `My ${shareType}`}
          </Text>
          {outfit?.description && (
            <Text style={styles.outfitDescription}>
              {outfit.description}
            </Text>
          )}
        </View>

        {loading && (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="small" color={COLORS.primary} />
            <Text style={styles.loadingText}>Generating share link...</Text>
          </View>
        )}

        <View style={styles.shareOptions}>
          {shareOptions.map((option, index) => (
            <TouchableOpacity
              key={index}
              style={styles.shareOption}
              onPress={option.onPress}
              disabled={loading}
            >
              <Text style={styles.shareIcon}>{option.icon}</Text>
              <View style={styles.shareOptionText}>
                <Text style={styles.shareOptionTitle}>{option.title}</Text>
                <Text style={styles.shareOptionDescription}>
                  {option.description}
                </Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>

        {shareUrl && (
          <View style={styles.urlPreview}>
            <Text style={styles.urlLabel}>Share URL:</Text>
            <Text style={styles.urlText} numberOfLines={2}>
              {shareUrl}
            </Text>
          </View>
        )}

        <View style={styles.actions}>
          <Button
            title={t('common.cancel')}
            variant="outline"
            onPress={onClose}
            style={styles.cancelButton}
          />
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingVertical: 8,
  },
  outfitInfo: {
    marginBottom: 24,
    padding: 16,
    backgroundColor: COLORS.gray[50],
  },
  outfitTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 4,
  },
  outfitDescription: {
    fontSize: 14,
    color: COLORS.text.secondary,
    lineHeight: 20,
  },
  loadingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    padding: 12,
  },
  loadingText: {
    marginLeft: 8,
    fontSize: 14,
    color: COLORS.text.secondary,
  },
  shareOptions: {
    marginBottom: 24,
  },
  shareOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    marginBottom: 8,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border.primary,
    borderRadius: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  shareIcon: {
    fontSize: 24,
    marginRight: 16,
    width: 32,
    textAlign: 'center',
  },
  shareOptionText: {
    flex: 1,
  },
  shareOptionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: 2,
  },
  shareOptionDescription: {
    fontSize: 14,
    color: COLORS.text.secondary,
  },
  urlPreview: {
    marginBottom: 24,
    padding: 12,
    backgroundColor: COLORS.gray[100],
  },
  urlLabel: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    color: COLORS.text.secondary,
    marginBottom: 4,
    textTransform: 'uppercase',
  },
  urlText: {
    fontSize: 12,
    color: COLORS.text.primary,
    fontFamily: 'monospace',
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  cancelButton: {
    minWidth: 100,
  },
});

export default ShareModal;