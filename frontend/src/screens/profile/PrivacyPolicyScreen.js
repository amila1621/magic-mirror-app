import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { COLORS } from '../../constants/colors';
import { BackIcon } from '../../utils/MaterialIcons';
import { AppHeader } from '../../components/common';

const SectionTitle = ({ icon, children }) => (
  <View style={styles.sectionHeader}>
    <MaterialCommunityIcons name={icon} size={20} color={COLORS.primary} style={styles.sectionIcon} />
    <Text style={styles.sectionTitle}>{children}</Text>
  </View>
);

const PrivacyPolicyScreen = ({ navigation }) => {
  const { t } = useTranslation();
  return (
    <SafeAreaView style={styles.container}>

      <AppHeader
        title={t('legal.privacyPolicy')}
        onBackPress={() => navigation.goBack()}
        backgroundColor={COLORS.primary}
      />


      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.lastUpdated}>Last updated: March 2026</Text>

        <View style={styles.highlightBox}>
          <View style={styles.sectionHeader}>
            <MaterialCommunityIcons name="shield-check-outline" size={20} color={COLORS.primary} style={styles.sectionIcon} />
            <Text style={styles.highlightTitle}>Privacy-First Design</Text>
          </View>
          <Text style={styles.highlightText}>
            Your photos stay on your device. We built Magic Mirror with privacy as our foundation - your images are stored locally and only analysis data is processed on our servers.
          </Text>
        </View>

        <View style={styles.section}>
          <SectionTitle icon="hand-heart-outline">Our Privacy Promise</SectionTitle>
          <Text style={styles.sectionText}>
            Magic Mirror is built with a privacy-first architecture. We respect your privacy and are committed to protecting your personal data through innovative local-first technology that keeps your photos secure on your device while still providing powerful AI analysis.
          </Text>
        </View>

        <View style={styles.section}>
          <SectionTitle icon="clipboard-list-outline">Information We Collect</SectionTitle>
          <Text style={styles.sectionText}>
            We may collect, use, store and transfer different kinds of personal data about you which we have grouped together as follows:
          </Text>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Identity Data: name, username or similar identifier</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Contact Data: email address</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Profile Data: your preferences, feedback and survey responses</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Usage Data: information about how you use our app and services</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Technical Data: device information, IP address, browser type</Text>
          </View>
        </View>

        <View style={styles.section}>
          <SectionTitle icon="cog-outline">How We Use Your Information</SectionTitle>
          <Text style={styles.sectionText}>
            We will only use your personal data when the law allows us to. Most commonly, we will use your personal data in the following circumstances:
          </Text>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• To provide and maintain our service</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• To improve and personalize your experience</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• To analyze outfit photos and provide fashion insights</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• To communicate with you about our services</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• To comply with legal obligations</Text>
          </View>
        </View>

        <View style={styles.section}>
          <SectionTitle icon="image-outline">How We Handle Your Photos (Local-First)</SectionTitle>
          <Text style={styles.sectionText}>
            Your photos are your property and stay on your device. Here's exactly how our privacy-first system works:
          </Text>

          <Text style={styles.subSectionTitle}>Photo Storage:</Text>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Photos are stored exclusively on your device in a private, encrypted directory</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Maximum 500MB local storage with automatic cleanup of oldest photos</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Other apps cannot access your Magic Mirror photos</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• You can delete photos anytime from your device</Text>
          </View>

          <Text style={styles.subSectionTitle}>AI Analysis Process:</Text>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Your photo is resized and optimised on our server, then forwarded to the Claude AI (Anthropic) for analysis</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Original high-resolution photos never leave your device — only the optimised version is transmitted</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Anthropic does not store or retain your image after the analysis request completes</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Anthropic does not use API inputs (including your photos) to train their AI models</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Images are held in memory only during processing — never written to disk on our servers</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Analysis results (style insights) are stored to power your wardrobe history and recommendations</Text>
          </View>
        </View>

        <View style={styles.section}>
          <SectionTitle icon="lock-outline">Technical Privacy Safeguards</SectionTitle>
          <Text style={styles.sectionText}>
            We've implemented multiple layers of protection:
          </Text>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Device-level encryption protects local photo storage</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• HTTPS encryption for all data transmission</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Authentication tokens stored in device secure keychain</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Automatic cleanup prevents data accumulation</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Privacy flags in our database track local-first processing</Text>
          </View>
        </View>

        <View style={styles.section}>
          <SectionTitle icon="shield-lock-outline">Data Security</SectionTitle>
          <Text style={styles.sectionText}>
            We have put in place appropriate security measures to prevent your personal data from being accidentally lost,
            used or accessed in an unauthorised way, altered or disclosed. We limit access to your personal data to those
            employees, agents, contractors and other third parties who have a business need to know.
          </Text>
        </View>

        <View style={styles.section}>
          <SectionTitle icon="database-clock-outline">Data Retention & Storage</SectionTitle>
          <Text style={styles.sectionText}>
            We believe in data minimization and user control:
          </Text>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Photos: Stored indefinitely on your device until you delete them</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Analysis Results: Stored to improve recommendations, can be deleted on request</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Account Data: Kept while your account is active</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Server Data: No permanent photo storage on our servers</Text>
          </View>
        </View>

        <View style={styles.section}>
          <SectionTitle icon="account-check-outline">Your Privacy Rights & Controls</SectionTitle>
          <Text style={styles.sectionText}>
            You have complete control over your data. Under data protection laws, you have the right to:
          </Text>

          <Text style={styles.subSectionTitle}>Immediate Controls (No Request Needed):</Text>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Delete photos from your device anytime</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• View local storage usage in app settings</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Control camera and photo permissions</Text>
          </View>

          <Text style={styles.subSectionTitle}>Rights You Can Request:</Text>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Access all your personal data we have</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Correct any inaccurate personal data</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Complete deletion of your account and all server data</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Object to processing of your personal data</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Export your analysis history</Text>
          </View>
        </View>

        <View style={styles.section}>
          <SectionTitle icon="link-variant">Third-Party Services</SectionTitle>
          <Text style={styles.sectionText}>
            We use select third-party services to provide AI analysis while maintaining privacy:
          </Text>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Claude AI (Anthropic): Powers outfit analysis. Your image is sent to Anthropic's API for the duration of the request only — it is not stored, retained, or used for model training. See anthropic.com/legal/privacy for details.</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• AWS (Cloud Infrastructure): Secure, encrypted data transmission and processing</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• All third parties are contractually bound to protect your data</Text>
          </View>
          <Text style={styles.sectionText}>
            Links to other websites have their own privacy policies which we encourage you to read.
          </Text>
        </View>

        <View style={styles.section}>
          <SectionTitle icon="file-document-edit-outline">Changes to Privacy Policy</SectionTitle>
          <Text style={styles.sectionText}>
            We may update our Privacy Policy from time to time. We will notify you of any changes by posting the new
            Privacy Policy on this page and updating the "Last updated" date.
          </Text>
        </View>

        <View style={styles.section}>
          <SectionTitle icon="email-outline">Contact Us</SectionTitle>
          <Text style={styles.sectionText}>
            If you have any questions about this Privacy Policy, please contact us at:
          </Text>
          <Text style={styles.contactText}>Email: contact@magicmirror.live</Text>
          <Text style={styles.contactText}>Address: Nahatehtankatu 10 D69, 90130 Oulu, Finland</Text>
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
    paddingBottom: 40,
  },
  lastUpdated: {
    fontSize: 14,
    color: COLORS.text.secondary,
    fontStyle: 'italic',
    marginBottom: 20,
    textAlign: 'center',
  },
  section: {
    marginBottom: 24,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionIcon: {
    marginRight: 8,
  },
  sectionTitle: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2.5,
    color: COLORS.text.primary,
    flex: 1,
  },
  sectionText: {
    fontSize: 14,
    color: COLORS.text.primary,
    lineHeight: 22,
    marginBottom: 8,
  },
  bulletPoint: {
    marginBottom: 6,
    marginLeft: 8,
  },
  bulletText: {
    fontSize: 14,
    color: COLORS.text.primary,
    lineHeight: 20,
  },
  contactText: {
    fontSize: 14,
    color: COLORS.primary,
    fontWeight: '500',
    marginTop: 4,
    letterSpacing: 0.3,
  },
  highlightBox: {
    backgroundColor: COLORS.primary + '10',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.primary,
    padding: 16,
    marginBottom: 20,
  },
  highlightTitle: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2.5,
    color: COLORS.primary,
    flex: 1,
  },
  highlightText: {
    fontSize: 14,
    color: COLORS.text.primary,
    lineHeight: 20,
  },
  subSectionTitle: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2,
    color: COLORS.text.primary,
    marginTop: 12,
    marginBottom: 8,
  },
});

export default PrivacyPolicyScreen;
