import { AppRegistry } from 'react-native';
import { Platform } from 'react-native';
import { registerRootComponent } from 'expo';
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

// Basic app with no gesture handler dependency
function App() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Fashion Insight</Text>
      <Text style={styles.subtitle}>Platform: {Platform.OS}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f5f5f5',
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 12,
  },
  subtitle: {
    fontSize: 18,
    color: '#555',
  },
});

// Register the app based on platform
if (Platform.OS === 'web') {
  // Web-specific registration (avoids gesture handler)
  AppRegistry.registerComponent('main', () => App);
} else {
  // Native platforms
  registerRootComponent(App);
}