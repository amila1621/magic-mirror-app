import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  SafeAreaView,
} from 'react-native';
import { COLORS } from '../../constants/colors';
import { BackIcon } from '../../utils/MaterialIcons';
import { AppHeader } from '../../components';

const TermsOfServiceScreen = ({ navigation }) => {
  return (
    <SafeAreaView style={styles.container}>
     <AppHeader
       title="Terms of Service"
       onBackPress={() => navigation.goBack()}
     />

      <ScrollView contentContainerStyle={styles.content}>
       
        <Text style={styles.lastUpdated}>Last updated: September 2025</Text>

        <View style={styles.section}>
          <Text style={styles.heading}>1. Acceptance of Terms</Text>
          <Text style={styles.paragraph}>
            By accessing and using Fashion Insight ("the App"), you accept and agree to be bound by 
            the terms and provision of this agreement. If you do not agree to abide by the above, 
            please do not use this service.
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.heading}>2. Description of Service</Text>
          <Text style={styles.paragraph}>
            Fashion Insight is a mobile application that provides AI-powered fashion analysis, 
            style recommendations, and outfit suggestions. The service includes:
          </Text>
          <Text style={styles.bulletPoint}>• Photo-based outfit analysis</Text>
          <Text style={styles.bulletPoint}>• Personalized style recommendations</Text>
          <Text style={styles.bulletPoint}>• Fashion trend insights</Text>
          <Text style={styles.bulletPoint}>• User profile and preference management</Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.heading}>3. User Account</Text>
          <Text style={styles.paragraph}>
            To access certain features of the App, you must register for an account. You agree to:
          </Text>
          <Text style={styles.bulletPoint}>• Provide accurate and complete information</Text>
          <Text style={styles.bulletPoint}>• Maintain the security of your password</Text>
          <Text style={styles.bulletPoint}>• Accept responsibility for all activities under your account</Text>
          <Text style={styles.bulletPoint}>• Notify us immediately of any unauthorized use</Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.heading}>4. User Content and Conduct</Text>
          <Text style={styles.paragraph}>
            You are responsible for all content you upload, including photos and personal information. 
            You agree not to:
          </Text>
          <Text style={styles.bulletPoint}>• Upload inappropriate, offensive, or illegal content</Text>
          <Text style={styles.bulletPoint}>• Violate any applicable laws or regulations</Text>
          <Text style={styles.bulletPoint}>• Infringe on intellectual property rights</Text>
          <Text style={styles.bulletPoint}>• Attempt to reverse engineer or hack the App</Text>
          <Text style={styles.bulletPoint}>• Use the service for commercial purposes without permission</Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.heading}>5. Intellectual Property</Text>
          <Text style={styles.paragraph}>
            The App and its original content, features, and functionality are owned by Fashion Insight 
            and are protected by international copyright, trademark, patent, trade secret, and other 
            intellectual property laws.
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.heading}>6. AI Technology and Recommendations</Text>
          <Text style={styles.paragraph}>
            Our fashion recommendations are generated using artificial intelligence technology. 
            Please note that:
          </Text>
          <Text style={styles.bulletPoint}>• Recommendations are suggestions only, not professional advice</Text>
          <Text style={styles.bulletPoint}>• AI analysis may not always be accurate or complete</Text>
          <Text style={styles.bulletPoint}>• Personal style preferences may vary from AI suggestions</Text>
          <Text style={styles.bulletPoint}>• We continuously improve our AI models based on user data</Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.heading}>7. Privacy and Data Protection</Text>
          <Text style={styles.paragraph}>
            Your privacy is important to us. Please review our Privacy Policy, which also governs 
            your use of the App, to understand our practices regarding the collection, use, and 
            disclosure of your personal information.
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.heading}>8. Local Data Storage and Liability</Text>
          <Text style={styles.paragraph}>
            Fashion Insight employs a local-first storage approach where your photos and personal 
            data are primarily stored on your device. By using this App, you acknowledge and agree that:
          </Text>
          <Text style={styles.bulletPoint}>• Photos are stored locally on your device's private storage</Text>
          <Text style={styles.bulletPoint}>• You are responsible for maintaining adequate device storage and backups</Text>
          <Text style={styles.bulletPoint}>• We do not take responsibility for data loss due to device failure, corruption, or deletion</Text>
          <Text style={styles.bulletPoint}>• Local data may be permanently lost if you uninstall the App or reset your device</Text>
          <Text style={styles.bulletPoint}>• We recommend regular device backups to prevent data loss</Text>
          <Text style={styles.bulletPoint}>• Fashion Insight is not liable for any loss of locally stored photos or analysis data</Text>
          <Text style={styles.paragraph}>
            While we implement secure local storage practices, the responsibility for data preservation 
            ultimately rests with you as the device owner. We strongly encourage regular device backups 
            and proper device maintenance to protect your personal data.
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.heading}>9. Disclaimer of Warranties</Text>
          <Text style={styles.paragraph}>
            The App is provided on an "as is" and "as available" basis. We make no representations 
            or warranties of any kind, express or implied, about the completeness, accuracy, 
            reliability, suitability, or availability of the App.
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.heading}>10. Limitation of Liability</Text>
          <Text style={styles.paragraph}>
            In no event shall Fashion Insight be liable for any indirect, incidental, special, 
            consequential, or punitive damages, including without limitation, loss of profits, 
            data, use, goodwill, or other intangible losses.
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.heading}>11. Termination</Text>
          <Text style={styles.paragraph}>
            We may terminate or suspend your account and bar access to the service immediately, 
            without prior notice or liability, under our sole discretion, for any reason whatsoever 
            and without limitation, including but not limited to a breach of the Terms.
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.heading}>12. Changes to Terms</Text>
          <Text style={styles.paragraph}>
            We reserve the right to modify or replace these Terms at any time. If a revision is 
            material, we will provide at least 30 days notice prior to any new terms taking effect.
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.heading}>13. Governing Law</Text>
          <Text style={styles.paragraph}>
            These Terms shall be interpreted and governed by the laws of the jurisdiction in which 
            our company is established, without regard to its conflict of law provisions.
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.heading}>14. Contact Information</Text>
          <Text style={styles.paragraph}>
            If you have any questions about these Terms of Service, please contact us at:
          </Text>
          <Text style={styles.contactInfo}>Email: support@fashioninsight.app</Text>
          <Text style={styles.contactInfo}>Legal: legal@fashioninsight.app</Text>
          <Text style={styles.contactInfo}>Address: 123 Fashion Street, Style City, SC 12345</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.primary,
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
    color: COLORS.white,
  },
  content: {
    padding: 20,
  },
  sectionTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 8,
    textAlign: 'center',
  },
  lastUpdated: {
    fontSize: 14,
    color: COLORS.text.secondary,
    textAlign: 'left',
    marginBottom: 24,
  },
  section: {
    marginBottom: 24,
  },
  heading: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: 12,
  },
  paragraph: {
    fontSize: 16,
    lineHeight: 24,
    color: COLORS.text.primary,
    marginBottom: 12,
  },
  bulletPoint: {
    fontSize: 16,
    lineHeight: 24,
    color: COLORS.text.primary,
    marginBottom: 8,
    marginLeft: 16,
  },
  contactInfo: {
    fontSize: 16,
    lineHeight: 24,
    color: COLORS.primary,
    marginBottom: 8,
    fontWeight: '500',
  },
});

export default TermsOfServiceScreen;
