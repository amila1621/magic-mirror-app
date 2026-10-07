import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  SafeAreaView,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../utils/ThemeContext';
import { BackIcon } from '../../utils/MaterialIcons';
import { AppHeader } from '../../components';

const TermsOfServiceScreen = ({ navigation }) => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
     <AppHeader
       title={t('legal.termsOfService')}
       onBackPress={() => navigation.goBack()}
     />

      <ScrollView contentContainerStyle={styles.content}>
       
        <Text style={[styles.lastUpdated, { color: theme.text.secondary }]}>Last updated: April 2026</Text>

        <View style={styles.section}>
          <Text style={[styles.heading, { color: theme.text.primary }]}>1. Acceptance of Terms</Text>
          <Text style={[styles.paragraph, { color: theme.text.primary }]}>
            By accessing and using Magic Mirror ("the App"), you accept and agree to be bound by
            the terms and provision of this agreement. If you do not agree to abide by the above,
            please do not use this service.
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={[styles.heading, { color: theme.text.primary }]}>2. Description of Service</Text>
          <Text style={[styles.paragraph, { color: theme.text.primary }]}>
            Magic Mirror is a mobile application that provides AI-powered fashion analysis,
            style recommendations, and outfit suggestions. The service includes:
          </Text>
          <Text style={[styles.bulletPoint, { color: theme.text.primary }]}>• Photo-based outfit analysis powered by Claude AI</Text>
          <Text style={[styles.bulletPoint, { color: theme.text.primary }]}>• Personalized style recommendations</Text>
          <Text style={[styles.bulletPoint, { color: theme.text.primary }]}>• Wardrobe and outfit management</Text>
          <Text style={[styles.bulletPoint, { color: theme.text.primary }]}>• User profile and preference management</Text>
        </View>

        <View style={styles.section}>
          <Text style={[styles.heading, { color: theme.text.primary }]}>3. User Account</Text>
          <Text style={[styles.paragraph, { color: theme.text.primary }]}>
            To access certain features of the App, you must register for an account. You agree to:
          </Text>
          <Text style={[styles.bulletPoint, { color: theme.text.primary }]}>• Provide accurate and complete information</Text>
          <Text style={[styles.bulletPoint, { color: theme.text.primary }]}>• Maintain the security of your password</Text>
          <Text style={[styles.bulletPoint, { color: theme.text.primary }]}>• Accept responsibility for all activities under your account</Text>
          <Text style={[styles.bulletPoint, { color: theme.text.primary }]}>• Notify us immediately of any unauthorized use</Text>
        </View>

        <View style={styles.section}>
          <Text style={[styles.heading, { color: theme.text.primary }]}>4. User Content and Conduct</Text>
          <Text style={[styles.paragraph, { color: theme.text.primary }]}>
            You are responsible for all content you upload, including photos and personal information. 
            You agree not to:
          </Text>
          <Text style={[styles.bulletPoint, { color: theme.text.primary }]}>• Upload inappropriate, offensive, or illegal content</Text>
          <Text style={[styles.bulletPoint, { color: theme.text.primary }]}>• Violate any applicable laws or regulations</Text>
          <Text style={[styles.bulletPoint, { color: theme.text.primary }]}>• Infringe on intellectual property rights</Text>
          <Text style={[styles.bulletPoint, { color: theme.text.primary }]}>• Attempt to reverse engineer or hack the App</Text>
          <Text style={[styles.bulletPoint, { color: theme.text.primary }]}>• Use the service for commercial purposes without permission</Text>
        </View>

        <View style={styles.section}>
          <Text style={[styles.heading, { color: theme.text.primary }]}>5. Intellectual Property</Text>
          <Text style={[styles.paragraph, { color: theme.text.primary }]}>
            The App and its original content, features, and functionality are owned by Magic Mirror
            and are protected by international copyright, trademark, patent, trade secret, and other
            intellectual property laws.
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={[styles.heading, { color: theme.text.primary }]}>6. AI Technology and Recommendations</Text>
          <Text style={[styles.paragraph, { color: theme.text.primary }]}>
            Our fashion recommendations are generated using artificial intelligence technology. 
            Please note that:
          </Text>
          <Text style={[styles.bulletPoint, { color: theme.text.primary }]}>• Recommendations are suggestions only, not professional advice</Text>
          <Text style={[styles.bulletPoint, { color: theme.text.primary }]}>• AI analysis may not always be accurate or complete</Text>
          <Text style={[styles.bulletPoint, { color: theme.text.primary }]}>• Personal style preferences may vary from AI suggestions</Text>
          <Text style={[styles.bulletPoint, { color: theme.text.primary }]}>• We continuously improve our AI models based on user data</Text>
        </View>

        <View style={styles.section}>
          <Text style={[styles.heading, { color: theme.text.primary }]}>7. Privacy and Data Protection</Text>
          <Text style={[styles.paragraph, { color: theme.text.primary }]}>
            Your privacy is important to us. Please review our Privacy Policy, which also governs 
            your use of the App, to understand our practices regarding the collection, use, and 
            disclosure of your personal information.
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={[styles.heading, { color: theme.text.primary }]}>8. Data Storage and Liability</Text>
          <Text style={[styles.paragraph, { color: theme.text.primary }]}>
            Magic Mirror uses a privacy-first architecture. Photos you submit for analysis are
            transmitted securely to our servers, processed in memory by Claude AI (Anthropic), and
            are never permanently stored on our servers. Analysis results (style insights, outfit
            history) are stored in our database to power your wardrobe history and recommendations.
            By using this App, you acknowledge and agree that:
          </Text>
          <Text style={[styles.bulletPoint, { color: theme.text.primary }]}>• Photos are transmitted securely over HTTPS for AI analysis only</Text>
          <Text style={[styles.bulletPoint, { color: theme.text.primary }]}>• Photos are not permanently stored on our servers — they are held in memory during processing only</Text>
          <Text style={[styles.bulletPoint, { color: theme.text.primary }]}>• Anthropic does not store or use your photos to train their AI models</Text>
          <Text style={[styles.bulletPoint, { color: theme.text.primary }]}>• Analysis results and outfit metadata are stored in your account on our servers</Text>
          <Text style={[styles.bulletPoint, { color: theme.text.primary }]}>• You are responsible for maintaining access to your account credentials</Text>
          <Text style={[styles.bulletPoint, { color: theme.text.primary }]}>• Magic Mirror is not liable for any loss of analysis data due to account deletion or service interruption</Text>
          <Text style={[styles.paragraph, { color: theme.text.primary }]}>
            We implement industry-standard security measures including HTTPS encryption, JWT
            authentication, and secure token storage. However, no method of transmission over the
            internet is 100% secure.
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={[styles.heading, { color: theme.text.primary }]}>9. Disclaimer of Warranties</Text>
          <Text style={[styles.paragraph, { color: theme.text.primary }]}>
            The App is provided on an "as is" and "as available" basis. We make no representations 
            or warranties of any kind, express or implied, about the completeness, accuracy, 
            reliability, suitability, or availability of the App.
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={[styles.heading, { color: theme.text.primary }]}>10. Limitation of Liability</Text>
          <Text style={[styles.paragraph, { color: theme.text.primary }]}>
            In no event shall Magic Mirror be liable for any indirect, incidental, special,
            consequential, or punitive damages, including without limitation, loss of profits,
            data, use, goodwill, or other intangible losses.
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={[styles.heading, { color: theme.text.primary }]}>11. Termination</Text>
          <Text style={[styles.paragraph, { color: theme.text.primary }]}>
            We may terminate or suspend your account and bar access to the service immediately, 
            without prior notice or liability, under our sole discretion, for any reason whatsoever 
            and without limitation, including but not limited to a breach of the Terms.
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={[styles.heading, { color: theme.text.primary }]}>12. Changes to Terms</Text>
          <Text style={[styles.paragraph, { color: theme.text.primary }]}>
            We reserve the right to modify or replace these Terms at any time. If a revision is 
            material, we will provide at least 30 days notice prior to any new terms taking effect.
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={[styles.heading, { color: theme.text.primary }]}>13. Governing Law</Text>
          <Text style={[styles.paragraph, { color: theme.text.primary }]}>
            These Terms shall be interpreted and governed by the laws of the jurisdiction in which 
            our company is established, without regard to its conflict of law provisions.
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={[styles.heading, { color: theme.text.primary }]}>14. Contact Information</Text>
          <Text style={[styles.paragraph, { color: theme.text.primary }]}>
            If you have any questions about these Terms of Service, please contact us at:
          </Text>
          <Text style={[styles.contactInfo, { color: theme.primary }]}>Email: contact@magicmirror.live</Text>
          <Text style={[styles.contactInfo, { color: theme.primary }]}>Address: Nahatehtankatu 10 D69, 90130 Oulu, Finland</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 50,
    paddingBottom: 20,
    paddingHorizontal: 20,
  },
  backButton: {
    width: 30,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
  },
  content: {
    padding: 20,
  },
  sectionTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    marginBottom: 8,
    textAlign: 'center',
  },
  lastUpdated: {
    fontSize: 11,
    letterSpacing: 0.5,
    textAlign: 'left',
    marginBottom: 24,
  },
  section: {
    marginBottom: 24,
  },
  heading: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2.5,
    marginBottom: 12,
  },
  paragraph: {
    fontSize: 14,
    lineHeight: 22,
    marginBottom: 12,
  },
  bulletPoint: {
    fontSize: 14,
    lineHeight: 22,
    marginBottom: 8,
    marginLeft: 16,
  },
  contactInfo: {
    fontSize: 14,
    lineHeight: 22,
    marginBottom: 8,
    fontWeight: '500',
    letterSpacing: 0.3,
  },
});

export default TermsOfServiceScreen;
