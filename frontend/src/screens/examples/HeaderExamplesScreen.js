import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { COLORS } from '../../constants/colors';
import { AppHeader } from '../../components/common';
import { FilterIcon, SettingsIcon, MoreIcon } from '../../utils/MaterialIcons';

const HeaderExamplesScreen = ({ navigation }) => {
  const handleFilterPress = () => {
    console.log('Filter pressed');
  };

  const handleSettingsPress = () => {
    console.log('Settings pressed');
  };

  return (
    <View style={styles.container}>
      <AppHeader
        title="Header Examples"
        onBackPress={() => navigation.goBack()}
        rightComponent={
          <TouchableOpacity onPress={handleSettingsPress}>
            <SettingsIcon size={24} color={COLORS.white} />
          </TouchableOpacity>
        }
      />

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.sectionTitle}>AppHeader Component Examples</Text>
        
        <View style={styles.exampleSection}>
          <Text style={styles.exampleTitle}>1. Basic Header</Text>
          <Text style={styles.exampleCode}>
            {`<AppHeader
  title="Screen Title"
  onBackPress={() => navigation.goBack()}
/>`}
          </Text>
        </View>

        <View style={styles.exampleSection}>
          <Text style={styles.exampleTitle}>2. Header with Right Action</Text>
          <Text style={styles.exampleCode}>
            {`<AppHeader
  title="Your History"
  onBackPress={() => navigation.goBack()}
  rightComponent={
    <TouchableOpacity onPress={handleFilter}>
      <FilterIcon size={24} color={COLORS.white} />
    </TouchableOpacity>
  }
/>`}
          </Text>
        </View>

        <View style={styles.exampleSection}>
          <Text style={styles.exampleTitle}>3. Light Theme Header</Text>
          <Text style={styles.exampleCode}>
            {`<AppHeader
  title="Style Inspiration"
  onBackPress={() => navigation.goBack()}
  backgroundColor={COLORS.background}
  titleColor={COLORS.text.primary}
  backButtonColor={COLORS.text.primary}
  safeAreaStyle={{ backgroundColor: COLORS.background }}
/>`}
          </Text>
        </View>

        <View style={styles.exampleSection}>
          <Text style={styles.exampleTitle}>4. Header without Back Button</Text>
          <Text style={styles.exampleCode}>
            {`<AppHeader
  title="Main Screen"
  showBackButton={false}
  rightComponent={
    <TouchableOpacity onPress={handleSettings}>
      <SettingsIcon size={24} color={COLORS.white} />
    </TouchableOpacity>
  }
/>`}
          </Text>
        </View>

        <View style={styles.benefitsSection}>
          <Text style={styles.benefitsTitle}>Benefits of Using AppHeader:</Text>
          <Text style={styles.benefitItem}>• Consistent design across all screens</Text>
          <Text style={styles.benefitItem}>• Easy to maintain and update globally</Text>
          <Text style={styles.benefitItem}>• Flexible customization options</Text>
          <Text style={styles.benefitItem}>• Proper SafeArea handling</Text>
          <Text style={styles.benefitItem}>• Accessible touch targets</Text>
          <Text style={styles.benefitItem}>• Reduced code duplication</Text>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: 20,
  },
  sectionTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 20,
    textAlign: 'center',
  },
  exampleSection: {
    backgroundColor: COLORS.white,
    padding: 16,
    borderRadius: 12,
    marginBottom: 16,
    borderLeftWidth: 4,
    borderLeftColor: COLORS.primary,
  },
  exampleTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: 8,
  },
  exampleCode: {
    fontSize: 14,
    fontFamily: 'monospace',
    backgroundColor: '#f8f9fa',
    padding: 12,
    borderRadius: 8,
    color: '#2d3748',
    lineHeight: 20,
  },
  benefitsSection: {
    backgroundColor: COLORS.mint + '20',
    padding: 16,
    borderRadius: 12,
    marginTop: 8,
  },
  benefitsTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: 12,
  },
  benefitItem: {
    fontSize: 16,
    color: COLORS.text.primary,
    marginBottom: 6,
    lineHeight: 22,
  },
});

export default HeaderExamplesScreen;
