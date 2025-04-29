import React, { useState } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  ScrollView, 
  TouchableOpacity, 
  ActivityIndicator 
} from 'react-native';
import { COLORS } from '../../constants/colors';
import authApi from '../../api/authApi';
import userApi from '../../api/userApi';
import outfitApi from '../../api/outfitApi';
import ApiService, { API_CONFIG } from '../../services/apiService';
import { useAuthStore } from '../../store/zustand';

const ApiTestScreen = () => {
  const { token } = useAuthStore();
  const [isLoading, setIsLoading] = useState(false);
  const [results, setResults] = useState([]);

  const runTest = async (title, testFunction) => {
    try {
      setIsLoading(true);
      const startTime = Date.now();
      const response = await testFunction();
      const endTime = Date.now();
      
      setResults(prevResults => [
        {
          title,
          success: true,
          data: JSON.stringify(response, null, 2),
          time: `${endTime - startTime}ms`,
        },
        ...prevResults
      ]);
    } catch (err) {
      console.error(`Test error (${title}):`, err);
      
      // Safely extract error information to avoid "property doesn't exist" errors
      let errorObj = {
        message: 'Unknown error',
        status: 'Error',
        details: {},
      };
      
      // Safely extract message
      if (typeof err === 'string') {
        errorObj.message = err;
      } else if (err && typeof err === 'object') {
        if (err.message) errorObj.message = err.message;
        
        // Try various error response structures
        if (err.responseData) errorObj.details = err.responseData;
        else if (err.response && err.response.data) errorObj.details = err.response.data;
        
        if (err.status) errorObj.status = err.status;
        else if (err.response && err.response.status) errorObj.status = err.response.status;
      }
      
      setResults(prevResults => [
        {
          title,
          success: false,
          data: JSON.stringify(errorObj, null, 2),
          time: 'Failed',
        },
        ...prevResults
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  // Authentication Tests
  const testRegister = () => {
    // Using a timestamp to make the email unique on each test
    const timestamp = new Date().getTime();
    return authApi.register({
      name: 'Test User',
      email: `testuser${timestamp}@example.com`,
      password: 'password123',
      password_confirmation: 'password123'
    });
  };

  const testLogin = () => {
    // Use the same credentials that we use in the direct register test
    return authApi.login({
      email: 'testuser123@example.com',
      password: 'password123'
    });
  };

  const testLogout = () => {
    return authApi.logout();
  };

  // User Profile Tests
  const testGetProfile = () => {
    return userApi.getProfile();
  };
  
  const testUpdateProfile = () => {
    return userApi.updateProfile({
      name: 'Updated Test User',
      phone: '555-123-4567',
    });
  };
  
  const testGetStylePreferences = () => {
    return userApi.getStylePreferences();
  };
  
  const testUpdateStylePreferences = () => {
    return userApi.updateStylePreferences({
      casual: true,
      formal: true,
      business: false,
      athletic: true,
      vintage: false
    });
  };

  // Subscription Tests
  const testGetSubscriptionStatus = () => {
    return userApi.getSubscriptionStatus();
  };

  // Outfit Tests
  const testGetOutfits = () => {
    return outfitApi.getOutfits();
  };

  // Direct GET test for outfits
  const testDirectGetOutfits = async () => {
    // Test direct GET without axios
    try {
      const response = await fetch(`${API_CONFIG.BASE_URL}/outfits`, {
        method: 'GET',
        headers: { 
          'Accept': 'application/json',
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        }
      });
      
      if (!response.ok) {
        if (response.status === 401) {
          return { 
            error: "Unauthorized - Authentication required. Please login first.",
            status: response.status
          };
        }
        return { 
          error: `Request failed with status: ${response.status}`,
          status: response.status
        };
      }
      
      return await response.json();
    } catch (error) {
      return { error: error.message };
    }
  };

  // Connection Tests
  const testPing = () => {
    return ApiService.ping();
  };
  
  // Add specific route tests that match your backend
  const testAuthEndpoint = () => {
    // Just test if the auth endpoints exist without actually logging in
    return fetch(`${API_CONFIG.BASE_URL}/auth/login`, {
      method: 'OPTIONS',
      headers: { 'Accept': 'application/json' }
    }).then(res => ({ 
      status: res.status, 
      statusText: res.statusText,
      method: 'OPTIONS'
    }));
  };
  
  const testOutfitsEndpoint = () => {
    // Test if the outfits endpoint is accessible
    return fetch(`${API_CONFIG.BASE_URL}/outfits`, {
      method: 'OPTIONS',
      headers: { 'Accept': 'application/json' }
    }).then(res => ({ 
      status: res.status, 
      statusText: res.statusText,
      method: 'OPTIONS'
    }));
  };
  
  // Debug route to show all available API routes
  const testDebugRoutes = () => {
    return fetch(`${API_CONFIG.BASE_URL}/debug/routes`, {
      method: 'GET',
      headers: { 'Accept': 'application/json' }
    }).then(res => res.json());
  };

  // Add a direct register test without going through authApi
  const testDirectRegister = async () => {
    // Using consistent credentials that will be used for login tests
    const userData = {
      name: 'Test User',
      email: 'testuser123@example.com', // Use a consistent email
      password: 'password123',
      password_confirmation: 'password123'
    };
    
    try {
      const response = await fetch(`${API_CONFIG.BASE_URL}/auth/register`, {
        method: 'POST',
        headers: { 
          'Accept': 'application/json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(userData)
      });
      
      const responseText = await response.text();
      let data;
      
      try {
        // Try to parse as JSON
        data = JSON.parse(responseText);
      } catch (e) {
        // If not JSON, return the raw text
        data = { raw: responseText };
      }
      
      return {
        status: response.status,
        statusText: response.statusText,
        data: data,
        headers: Object.fromEntries([...response.headers])
      };
    } catch (error) {
      return { error: error.message };
    }
  };

  // Add a direct login test without going through authApi
  const testDirectLogin = async () => {
    const credentials = {
      email: 'testuser123@example.com', // Match the email used in the direct register test
      password: 'password123'
    };
    
    try {
      const response = await fetch(`${API_CONFIG.BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 
          'Accept': 'application/json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(credentials)
      });
      
      const responseText = await response.text();
      let data;
      
      try {
        // Try to parse as JSON
        data = JSON.parse(responseText);
      } catch (e) {
        // If not JSON, return the raw text
        data = { raw: responseText };
      }
      
      return {
        status: response.status,
        statusText: response.statusText,
        data: data,
        headers: Object.fromEntries([...response.headers])
      };
    } catch (error) {
      return { error: error.message };
    }
  };

  const renderTestButton = (title, testFunction) => (
    <TouchableOpacity 
      style={styles.testButton}
      onPress={() => runTest(title, testFunction)}
      disabled={isLoading}
    >
      <Text style={styles.testButtonText}>{title}</Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>API Endpoint Tests</Text>
        {isLoading && <ActivityIndicator size="small" color={COLORS.white} />}
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Connection Tests</Text>
          <View style={styles.buttonGroup}>
            {renderTestButton('Ping API', testPing)}
            {renderTestButton('Test Auth Endpoint', testAuthEndpoint)}
            {renderTestButton('Test Outfits Endpoint', testOutfitsEndpoint)}
            {renderTestButton('Debug Routes', testDebugRoutes)}
            {renderTestButton('Direct Register Test', testDirectRegister)}
            {renderTestButton('Direct Login Test', testDirectLogin)}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Authentication Tests</Text>
          <View style={styles.buttonGroup}>
            {renderTestButton('Register User', testRegister)}
            {renderTestButton('Login User', testLogin)}
            {renderTestButton('Logout User', testLogout)}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>User Profile Tests</Text>
          <View style={styles.buttonGroup}>
            {renderTestButton('Get Profile', testGetProfile)}
            {renderTestButton('Update Profile', testUpdateProfile)}
            {renderTestButton('Get Style Preferences', testGetStylePreferences)}
            {renderTestButton('Update Style Preferences', testUpdateStylePreferences)}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Subscription Tests</Text>
          <View style={styles.buttonGroup}>
            {renderTestButton('Get Subscription Status', testGetSubscriptionStatus)}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Outfit Tests</Text>
          <View style={styles.buttonGroup}>
            {renderTestButton('Get Outfits', testGetOutfits)}
            {renderTestButton('Direct GET Outfits', testDirectGetOutfits)}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Test Results</Text>
          {results.length === 0 ? (
            <Text style={styles.noResults}>No tests run yet</Text>
          ) : (
            results.map((result, index) => (
              <View 
                key={index} 
                style={[
                  styles.resultCard,
                  { backgroundColor: result.success ? '#E8F5E9' : '#FFEBEE' }
                ]}
              >
                <View style={styles.resultHeader}>
                  <Text style={styles.resultTitle}>{result.title}</Text>
                  <Text style={styles.resultTime}>{result.time}</Text>
                </View>
                <Text style={styles.resultStatus}>
                  {result.success ? '✅ Success' : '❌ Failed'}
                </Text>
                <View style={styles.resultData}>
                  <Text style={styles.resultDataText}>{result.data}</Text>
                </View>
              </View>
            ))
          )}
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
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    paddingVertical: 16,
    paddingHorizontal: 20,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: COLORS.white,
  },
  content: {
    padding: 16,
  },
  section: {
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 12,
    color: COLORS.text.primary,
  },
  buttonGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -4,
  },
  testButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    margin: 4,
    flex: 1,
    minWidth: '45%',
    alignItems: 'center',
  },
  testButtonText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '500',
  },
  noResults: {
    textAlign: 'center',
    color: COLORS.text.secondary,
    marginVertical: 16,
  },
  resultCard: {
    borderRadius: 8,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  resultHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  resultTitle: {
    fontWeight: '600',
    fontSize: 16,
    color: COLORS.text.primary,
  },
  resultTime: {
    fontSize: 12,
    color: COLORS.text.secondary,
  },
  resultStatus: {
    fontSize: 14,
    marginBottom: 8,
  },
  resultData: {
    backgroundColor: COLORS.white,
    borderRadius: 4,
    padding: 8,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  resultDataText: {
    fontFamily: 'monospace',
    fontSize: 12,
  },
});

export default ApiTestScreen;