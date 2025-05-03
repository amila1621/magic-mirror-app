import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  SafeAreaView
} from 'react-native';
import { COLORS } from '../../constants/colors';
import { SCREENS } from '../../constants/routes';
import { useAuthStore } from '../../store/zustand';
import { authApi } from '../../api';

const AuthTestScreen = ({ navigation }) => {
  const { 
    isLoggedIn, 
    user, 
    token,
    logout
  } = useAuthStore();

  const handleLogout = async () => {
    try {
      // Call the API to logout
      await authApi.logout();
      
      // First update the auth state so the navigator renders the login screen
      logout();
      
      // Then navigate - by this point the login screen should be available
      navigation.reset({
        index: 0,
        routes: [{ name: SCREENS.LOGIN }],
      });
    } catch (error) {
      console.error('Logout error:', error);
      Alert.alert('Logout Error', 'Failed to logout. Please try again.');
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        <Text style={styles.title}>Authentication Test</Text>
        
        <View style={styles.card}>
          <Text style={styles.subtitle}>Auth Status</Text>
          <Text style={styles.statusText}>
            Logged In: <Text style={styles.statusValue}>{isLoggedIn ? 'Yes' : 'No'}</Text>
          </Text>
          
          {user && (
            <>
              <Text style={styles.statusText}>
                User Name: <Text style={styles.statusValue}>{user.name}</Text>
              </Text>
              <Text style={styles.statusText}>
                Email: <Text style={styles.statusValue}>{user.email}</Text>
              </Text>
              <Text style={styles.statusText}>
                Subscription: <Text style={styles.statusValue}>{user.subscription_type || 'free'}</Text>
              </Text>
            </>
          )}
          
          {token && (
            <View style={styles.tokenContainer}>
              <Text style={styles.statusText}>Token: </Text>
              <Text style={styles.tokenText} numberOfLines={2} ellipsizeMode="middle">
                {token}
              </Text>
            </View>
          )}
        </View>
        
        <TouchableOpacity
          style={styles.button}
          onPress={handleLogout}
          disabled={!isLoggedIn}
        >
          <Text style={styles.buttonText}>Logout</Text>
        </TouchableOpacity>
        
        <TouchableOpacity
          style={[styles.button, { backgroundColor: COLORS.primary }]}
          onPress={() => navigation.navigate(SCREENS.LOGIN)}
          disabled={isLoggedIn}
        >
          <Text style={styles.buttonText}>Go to Login</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    flex: 1,
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 24,
  },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 20,
    width: '100%',
    marginBottom: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  subtitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 16,
  },
  statusText: {
    fontSize: 16,
    color: COLORS.text.secondary,
    marginBottom: 8,
  },
  statusValue: {
    fontWeight: '600',
    color: COLORS.text.primary,
  },
  tokenContainer: {
    marginTop: 8,
  },
  tokenText: {
    fontSize: 14,
    color: COLORS.text.secondary,
    backgroundColor: COLORS.lightGray + '50',
    padding: 8,
    borderRadius: 4,
    marginTop: 4,
  },
  button: {
    backgroundColor: COLORS.deepTeal,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
    marginTop: 12,
    minWidth: 200,
    alignItems: 'center',
  },
  buttonText: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: '600',
  },
});

export default AuthTestScreen;