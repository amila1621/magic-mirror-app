import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { NEUTRAL } from '../../constants/colors';

/**
 * A simple component to display the current screen name during development
 * Can be removed or hidden in production
 */
const ScreenIdentifier = ({ screenName }) => {
  // Only show in development mode
  if (__DEV__) {
    return (
      <View style={styles.container}>
        <Text style={styles.text}>{screenName}</Text>
      </View>
    );
  }
  
  return null;
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 10,
    right: 10,
    backgroundColor: 'rgba(0,0,0,0.7)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    zIndex: 999,
  },
  text: {
    color: NEUTRAL.LIGHTEST,
    fontSize: 12,
    fontWeight: 'bold',
  },
});

export default ScreenIdentifier;