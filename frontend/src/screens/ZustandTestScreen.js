// Test script to verify Zustand store functionality
import React from 'react';
import { View, Text, Button, StyleSheet, ScrollView, SafeAreaView } from 'react-native';
import { useAuthStore, useOutfitStore, useInsightsStore } from '../store/zustand';
import { SCREENS } from '../constants/routes';

const ZustandTestScreen = ({ navigation }) => {
  // Access all our stores
  const { 
    user, 
    isLoggedIn, 
    loginStart, 
    loginSuccess, 
    logout,
    updateUser
  } = useAuthStore();
  
  const { 
    outfits, 
    savedOutfits, 
    addOutfit, 
    saveOutfit 
  } = useOutfitStore();
  
  const { 
    insights, 
    addInsight 
  } = useInsightsStore();

  // Handle logout with navigation
  const handleLogout = () => {
    // First update auth state
    logout();
    
    // Then navigate to login screen
    setTimeout(() => {
      navigation.reset({
        index: 0,
        routes: [{ name: SCREENS.LOGIN }],
      });
    }, 0);
  };

  // Test login functionality
  const testLogin = () => {
    loginStart();
    
    // Simulate API call delay
    setTimeout(() => {
      loginSuccess({
        user: {
          id: '123',
          name: 'Test User',
          email: 'test@example.com',
          subscription: 'free'
        },
        token: 'test-token-123'
      });
    }, 1000);
  };

  // Test adding an outfit
  const testAddOutfit = () => {
    const newOutfit = {
      id: Date.now().toString(),
      name: 'Test Outfit',
      image: 'https://example.com/outfit.jpg',
      date: new Date().toISOString(),
      category: 'casual'
    };
    
    addOutfit(newOutfit);
  };

  // Test saving an outfit to lookbook
  const testSaveOutfit = () => {
    if (outfits.length > 0) {
      saveOutfit(outfits[0]);
    } else {
      const newOutfit = {
        id: Date.now().toString(),
        name: 'Saved Test Outfit',
        image: 'https://example.com/saved-outfit.jpg',
        date: new Date().toISOString(),
        category: 'formal'
      };
      saveOutfit(newOutfit);
    }
  };

  // Test adding an insight
  const testAddInsight = () => {
    const newInsight = {
      id: Date.now().toString(),
      title: 'Test Insight',
      description: 'This is a test insight generated from our migration test.',
      date: new Date().toISOString(),
      score: 85,
      recommendations: ['Add a jacket', 'Try different shoes']
    };
    
    addInsight(newInsight);
  };

  // Test updating user info
  const testUpdateUser = () => {
    updateUser({
      name: 'Updated User',
      stylePreferences: {
        casual: true,
        formal: true,
        business: false,
        athletic: true,
        vintage: false
      }
    });
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView>
        <View style={styles.section}>
          <Text style={styles.title}>Zustand Migration Test</Text>
          <Text style={styles.subtitle}>Test our new state management</Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Auth Store</Text>
          <Text style={styles.label}>Logged in: {isLoggedIn ? 'Yes' : 'No'}</Text>
          {user && (
            <View style={styles.dataBox}>
              <Text>User ID: {user.id}</Text>
              <Text>Name: {user.name}</Text>
              <Text>Email: {user.email}</Text>
              <Text>Subscription: {user.subscription}</Text>
              {user.stylePreferences && (
                <Text>
                  Style Preferences: {Object.entries(user.stylePreferences)
                    .filter(([_, value]) => value)
                    .map(([key]) => key)
                    .join(', ')}
                </Text>
              )}
            </View>
          )}
          <View style={styles.buttonRow}>
            <Button title="Test Login" onPress={testLogin} />
            <Button 
              title="Test Logout" 
              onPress={handleLogout} 
              disabled={!isLoggedIn} 
            />
            <Button 
              title="Update User" 
              onPress={testUpdateUser}
              disabled={!isLoggedIn} 
            />
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Outfit Store</Text>
          <Text style={styles.label}>Total Outfits: {outfits.length}</Text>
          <Text style={styles.label}>Saved Outfits: {savedOutfits.length}</Text>
          
          {outfits.length > 0 && (
            <View>
              <Text style={styles.subSectionTitle}>Latest Outfit:</Text>
              <View style={styles.dataBox}>
                <Text>ID: {outfits[0].id}</Text>
                <Text>Name: {outfits[0].name}</Text>
                <Text>Category: {outfits[0].category}</Text>
                <Text>Date: {new Date(outfits[0].date).toLocaleString()}</Text>
              </View>
            </View>
          )}
          
          <View style={styles.buttonRow}>
            <Button title="Add Outfit" onPress={testAddOutfit} />
            <Button title="Save to Lookbook" onPress={testSaveOutfit} />
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Insights Store</Text>
          <Text style={styles.label}>Total Insights: {insights.length}</Text>
          
          {insights.length > 0 && (
            <View>
              <Text style={styles.subSectionTitle}>Latest Insight:</Text>
              <View style={styles.dataBox}>
                <Text>ID: {insights[0].id}</Text>
                <Text>Title: {insights[0].title}</Text>
                <Text>Score: {insights[0].score}</Text>
                <Text>Date: {new Date(insights[0].date).toLocaleString()}</Text>
                <Text>Description: {insights[0].description}</Text>
              </View>
            </View>
          )}
          
          <View style={styles.buttonRow}>
            <Button title="Add Insight" onPress={testAddInsight} />
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F5F5',
  },
  section: {
    marginVertical: 12,
    padding: 16,
    backgroundColor: 'white',
    borderRadius: 8,
    marginHorizontal: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 8,
    color: '#333',
  },
  subtitle: {
    fontSize: 16,
    color: '#666',
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 12,
    color: '#333',
  },
  subSectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginTop: 12,
    marginBottom: 8,
    color: '#555',
  },
  label: {
    fontSize: 16,
    marginBottom: 8,
    color: '#444',
  },
  dataBox: {
    padding: 12,
    backgroundColor: '#F9F9F9',
    borderRadius: 6,
    marginVertical: 8,
    borderWidth: 1,
    borderColor: '#EEE',
  },
  buttonRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
  },
});

export default ZustandTestScreen;