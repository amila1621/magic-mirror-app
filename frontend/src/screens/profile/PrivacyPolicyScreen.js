import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView
} from 'react-native';
import { COLORS } from '../../constants/colors';
import { BackIcon } from '../../utils/MaterialIcons';
import { AppHeader } from '../../components/common';

const PrivacyPolicyScreen = ({ navigation }) => {
  return (
    <SafeAreaView style={styles.container}>
      
      <AppHeader
        title="Privacy Policy"
        onBackPress={() => navigation.goBack()}
        backgroundColor={COLORS.primary}
      />
    

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.lastUpdated}>Last updated: January 2025</Text>
        
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Introduction</Text>
          <Text style={styles.sectionText}>
            Welcome to Fashion Insight App. We respect your privacy and are committed to protecting your personal data. 
            This privacy policy will inform you about how we look after your personal data when you visit our app and 
            tell you about your privacy rights and how the law protects you.
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Information We Collect</Text>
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
          <Text style={styles.sectionTitle}>How We Use Your Information</Text>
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
          <Text style={styles.sectionTitle}>Image Data and AI Processing</Text>
          <Text style={styles.sectionText}>
            When you upload photos for outfit analysis:
          </Text>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Images are processed using AI services to provide fashion insights</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• We do not store your photos permanently unless you choose to save them</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Analysis results may be stored to improve our recommendations</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Images are processed securely and not shared with third parties</Text>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Data Security</Text>
          <Text style={styles.sectionText}>
            We have put in place appropriate security measures to prevent your personal data from being accidentally lost, 
            used or accessed in an unauthorised way, altered or disclosed. We limit access to your personal data to those 
            employees, agents, contractors and other third parties who have a business need to know.
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Your Rights</Text>
          <Text style={styles.sectionText}>
            Under certain circumstances, you have rights under data protection laws in relation to your personal data:
          </Text>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Request access to your personal data</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Request correction of your personal data</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Request erasure of your personal data</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Object to processing of your personal data</Text>
          </View>
          <View style={styles.bulletPoint}>
            <Text style={styles.bulletText}>• Request restriction of processing your personal data</Text>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Third-Party Services</Text>
          <Text style={styles.sectionText}>
            Our app may contain links to third-party websites, plug-ins and applications. These third parties have their 
            own privacy policies which we do not accept any responsibility or liability for.
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Changes to Privacy Policy</Text>
          <Text style={styles.sectionText}>
            We may update our Privacy Policy from time to time. We will notify you of any changes by posting the new 
            Privacy Policy on this page and updating the "Last updated" date.
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Contact Us</Text>
          <Text style={styles.sectionText}>
            If you have any questions about this Privacy Policy, please contact us at:
          </Text>
          <Text style={styles.contactText}>Email: privacy@fashioninsightapp.com</Text>
          <Text style={styles.contactText}>Address: [Your Company Address]</Text>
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
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: 12,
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
  },
});

export default PrivacyPolicyScreen;