import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../../utils/ThemeContext';
import { AppHeader } from '../../components/common';

// Policy text lives in the translation files under `privacyPolicy` so the app
// and website/privacy-policy.html stay in sync. Languages without a translation
// fall back to English.

const SectionTitle = ({ icon, children, primaryColor, textColor }) => (
  <View style={styles.sectionHeader}>
    <MaterialCommunityIcons name={icon} size={20} color={primaryColor} style={styles.sectionIcon} />
    <Text style={[styles.sectionTitle, { color: textColor }]}>{children}</Text>
  </View>
);

const BulletItem = ({ item, textColor }) => (
  <View style={styles.bulletPoint}>
    <Text style={[styles.bulletText, { color: textColor }]}>
      {'• '}
      {typeof item === 'string' ? item : (
        <>
          <Text style={styles.bulletLabel}>{item.label}: </Text>
          {item.text}
        </>
      )}
    </Text>
  </View>
);

const Block = ({ block, textColor }) => {
  switch (block.type) {
    case 'h':
      return <Text style={[styles.subSectionTitle, { color: textColor }]}>{block.text}</Text>;
    case 'ul':
      return block.items.map((item, index) => (
        <BulletItem key={index} item={item} textColor={textColor} />
      ));
    default:
      return <Text style={[styles.sectionText, { color: textColor }]}>{block.text}</Text>;
  }
};

const PrivacyPolicyScreen = ({ navigation }) => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const policy = t('privacyPolicy', { returnObjects: true });

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>

      <AppHeader
        title={t('legal.privacyPolicy')}
        onBackPress={() => navigation.goBack()}
        backgroundColor={theme.primary}
      />

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.lastUpdated, { color: theme.text.secondary }]}>{policy.lastUpdated}</Text>

        <View style={[styles.highlightBox, { backgroundColor: theme.primary + '10', borderColor: theme.primary }]}>
          <View style={styles.sectionHeader}>
            <MaterialCommunityIcons name="shield-check-outline" size={20} color={theme.primary} style={styles.sectionIcon} />
            <Text style={[styles.highlightTitle, { color: theme.primary }]}>{policy.summaryTitle}</Text>
          </View>
          {policy.summary.map((item, index) => (
            <BulletItem key={index} item={item} textColor={theme.text.primary} />
          ))}
        </View>

        {policy.sections.map((section) => (
          <View key={section.id} style={styles.section}>
            <SectionTitle primaryColor={theme.primary} textColor={theme.text.primary} icon={section.icon}>
              {section.title}
            </SectionTitle>
            {section.blocks.map((block, index) => (
              <Block key={index} block={block} textColor={theme.text.primary} />
            ))}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 20,
    paddingBottom: 40,
  },
  lastUpdated: {
    fontSize: 14,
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
    flex: 1,
  },
  sectionText: {
    fontSize: 14,
    lineHeight: 22,
    marginBottom: 8,
  },
  bulletPoint: {
    marginBottom: 6,
    marginLeft: 8,
  },
  bulletText: {
    fontSize: 14,
    lineHeight: 20,
  },
  bulletLabel: {
    fontWeight: '600',
  },
  highlightBox: {
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    marginBottom: 20,
  },
  highlightTitle: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2.5,
    flex: 1,
  },
  subSectionTitle: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2,
    marginTop: 12,
    marginBottom: 8,
  },
});

export default PrivacyPolicyScreen;
