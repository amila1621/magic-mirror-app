import React from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '../../components/common';
import { useTheme } from '../../utils/ThemeContext';
import { makeEditorialStyles } from '../../design-system/editorial';

const TermsOfServiceScreen = ({ navigation }) => {
  const { t } = useTranslation();
  const { theme, isDarkMode } = useTheme();
  const E = makeEditorialStyles(theme, isDarkMode);

  const sections = [
    {
      heading: t('terms.acceptance', { defaultValue: 'Acceptance of Terms' }),
      body: t('terms.acceptanceBody', {
        defaultValue:
          'By using Mirror Mirror you agree to these Terms of Service. If you do not agree, please do not use the app.',
      }),
    },
    {
      heading: t('terms.eligibility', { defaultValue: 'Eligibility' }),
      body: t('terms.eligibilityBody', {
        defaultValue:
          'You must be at least 13 years old to use this service. By using Mirror Mirror you confirm that you meet this requirement.',
      }),
    },
    {
      heading: t('terms.account', { defaultValue: 'Account Responsibility' }),
      body: t('terms.accountBody', {
        defaultValue:
          'You are responsible for maintaining the confidentiality of your account credentials and for all activity that occurs under your account.',
      }),
    },
    {
      heading: t('terms.content', { defaultValue: 'User Content' }),
      body: t('terms.contentBody', {
        defaultValue:
          'You retain ownership of photos and content you submit. By uploading content you grant us a limited licence to process it for the purpose of providing the service.',
      }),
    },
    {
      heading: t('terms.prohibited', { defaultValue: 'Prohibited Use' }),
      body: t('terms.prohibitedBody', {
        defaultValue:
          'You may not use Mirror Mirror to upload illegal, harmful, or infringing content, or attempt to reverse-engineer any part of the service.',
      }),
    },
    {
      heading: t('terms.billing', { defaultValue: 'Subscriptions & Billing' }),
      body: t('terms.billingBody', {
        defaultValue:
          'Premium subscriptions are billed through the App Store or Google Play. Cancellations must be managed through your respective app store account.',
      }),
    },
    {
      heading: t('terms.disclaimer', { defaultValue: 'Disclaimer' }),
      body: t('terms.disclaimerBody', {
        defaultValue:
          'Mirror Mirror is provided "as is". We make no warranties regarding the accuracy of AI-generated fashion advice.',
      }),
    },
    {
      heading: t('terms.changes', { defaultValue: 'Changes to Terms' }),
      body: t('terms.changesBody', {
        defaultValue:
          'We may update these terms at any time. Continued use of the app after changes constitutes acceptance of the new terms.',
      }),
    },
  ];

  const dividerColor = isDarkMode ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)';

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <AppHeader
        title={t('legal.termsOfService')}
        onBackPress={() => navigation.goBack()}
      />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[E.label, { marginBottom: 20, letterSpacing: 2 }]}>
          {t('terms.lastUpdated', { defaultValue: 'Last updated May 2026' }).toUpperCase()}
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

export default TermsOfServiceScreen;
