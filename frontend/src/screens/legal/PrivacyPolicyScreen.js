import React from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '../../components/common';
import { useTheme } from '../../utils/ThemeContext';
import { makeEditorialStyles } from '../../design-system/editorial';

const PrivacyPolicyScreen = ({ navigation }) => {
  const { t } = useTranslation();
  const { theme, isDarkMode } = useTheme();
  const E = makeEditorialStyles(theme, isDarkMode);

  const sections = [
    {
      heading: t('privacy.dataCollection', { defaultValue: 'Data We Collect' }),
      body: t('privacy.dataCollectionBody', {
        defaultValue:
          'We collect information you provide when you create an account, upload outfit photos, or contact us. This includes email address, usage data, and photos you submit for analysis.',
      }),
    },
    {
      heading: t('privacy.dataUse', { defaultValue: 'How We Use Your Data' }),
      body: t('privacy.dataUseBody', {
        defaultValue:
          'Your data is used to provide AI-powered outfit analysis, personalise recommendations, and improve our service. We do not sell your personal data to third parties.',
      }),
    },
    {
      heading: t('privacy.dataRetention', { defaultValue: 'Data Retention' }),
      body: t('privacy.dataRetentionBody', {
        defaultValue:
          'We retain your data for as long as your account is active. You may request deletion at any time by contacting support.',
      }),
    },
    {
      heading: t('privacy.cookies', { defaultValue: 'Cookies & Tracking' }),
      body: t('privacy.cookiesBody', {
        defaultValue:
          'We use minimal analytics to understand app performance. No third-party advertising trackers are used.',
      }),
    },
    {
      heading: t('privacy.security', { defaultValue: 'Security' }),
      body: t('privacy.securityBody', {
        defaultValue:
          'Your data is encrypted in transit and at rest. We follow industry best practices to protect your information.',
      }),
    },
    {
      heading: t('privacy.contact', { defaultValue: 'Contact' }),
      body: t('privacy.contactBody', {
        defaultValue:
          'For privacy questions or data deletion requests, contact us at privacy@magicmirror.live.',
      }),
    },
  ];

  const dividerColor = isDarkMode ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)';

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <AppHeader
        title={t('legal.privacyPolicy')}
        onBackPress={() => navigation.goBack()}
      />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[E.label, { marginBottom: 20, letterSpacing: 2 }]}>
          {t('privacy.lastUpdated', { defaultValue: 'Last updated May 2026' }).toUpperCase()}
        </Text>

        {sections.map((section, index) => (
          <View key={index}>
            <View
              style={{
                height: StyleSheet.hairlineWidth,
                backgroundColor: dividerColor,
                marginBottom: 16,
              }}
            />
            <Text style={[E.sectionTitle, { marginBottom: 8 }]}>
              {section.heading.toUpperCase()}
            </Text>
            <Text style={[E.body, { marginBottom: 20, lineHeight: 22 }]}>
              {section.body}
            </Text>
          </View>
        ))}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 48,
  },
});

export default PrivacyPolicyScreen;
