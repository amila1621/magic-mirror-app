import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Alert } from 'react-native';
import { apiClient } from '../api';
import useAuthStore from '../store/zustand/authStore';
import { NETWORK_TEST_URL_1, NETWORK_TEST_URL_2 } from '@env';
import Logger from '../utils/logger';

// Network diagnostic component to help debug API connection issues
export default function NetworkDiagnostic() {
  const [testResults, setTestResults] = useState([]);
  const [isRunning, setIsRunning] = useState(false);
  const { token, user, isLoggedIn } = useAuthStore();

  const testUrls = [
    'https://api.magicmirror.live/api/v1/health',
    NETWORK_TEST_URL_1,
    NETWORK_TEST_URL_2,
  ].filter(Boolean);

  const runNetworkTest = async () => {
    setIsRunning(true);
    setTestResults([]);
    
    const results = [];

    // Test each URL
    for (const url of testUrls) {
      try {
        Logger.debug(`Testing: ${url}`);
        
        const response = await fetch(url, {
          method: 'GET',
          headers: {
            'Accept': 'application/json',
            'Content-Type': 'application/json'
          },
          timeout: 5000
        });
        
        const data = await response.json();
        
        results.push({
          url,
          status: 'SUCCESS',
          message: `✅ Connected (${response.status})`,
          data: data
        });
        
      } catch (error) {
        results.push({
          url,
          status: 'FAILED',
          message: `❌ ${error.message}`,
          error: error
        });
      }
    }

    // Test authentication if we have a token
    if (token) {
      try {
        console.log('Testing authenticated request...');
        
        const response = await apiClient.get('/user/profile');
        
        results.push({
          url: 'Auth Test',
          status: 'SUCCESS', 
          message: `✅ Authentication working`,
          data: response
        });
        
      } catch (error) {
        results.push({
          url: 'Auth Test',
          status: 'FAILED',
          message: `❌ Auth failed: ${error.message}`,
          error: error
        });
      }
    } else {
      results.push({
        url: 'Auth Test',
        status: 'SKIPPED',
        message: '⚠️ No auth token found',
      });
    }

    setTestResults(results);
    setIsRunning(false);
  };

  const testOutfitAnalyze = async () => {
    if (!token) {
      Alert.alert('Error', 'Please login first to test outfit analysis');
      return;
    }

    try {
      setIsRunning(true);
      
      // Test the analyze endpoint with a minimal request
      const response = await apiClient.post('/outfits/analyze', {
        test: 'data'
      });
      
      Alert.alert('Success', 'Outfit analyze endpoint is accessible');
      
    } catch (error) {
      Alert.alert(
        'Error', 
        `Outfit analyze failed: ${error.message}\n\nDetails: ${JSON.stringify(error.responseData || error, null, 2)}`
      );
    } finally {
      setIsRunning(false);
    }
  };

  const testChatEndpoint = async () => {
    if (!token) {
      Alert.alert('Error', 'Please login first to test chat endpoint');
      return;
    }

    try {
      setIsRunning(true);
      
      // Import chatApi and test the discuss endpoint
      const { chatApi } = await import('../api');
      
      const response = await chatApi.discussOutfit(
        1, // outfit_id
        'Hello, can you help me with this outfit?',
        [], // conversation history
        null // outfit data
      );
      
      Alert.alert(
        'Success', 
        `Chat endpoint responded: ${JSON.stringify(response, null, 2)}`
      );
      
    } catch (error) {
      Alert.alert(
        'Error', 
        `Chat endpoint failed: ${error.message}\n\nStatus: ${error.status}\n\nDetails: ${JSON.stringify(error.responseData || {}, null, 2)}`
      );
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <ScrollView style={styles.container}>
      <Text style={styles.title}>Network Diagnostic</Text>
      
      <View style={styles.infoSection}>
        <Text style={styles.sectionTitle}>Current State:</Text>
        <Text>Auth Token: {token ? '✅ Present' : '❌ Missing'}</Text>
        <Text>Login Status: {isLoggedIn ? '✅ Logged In' : '❌ Not Logged In'}</Text>
        <Text>User: {user?.email || 'Not logged in'}</Text>
        <Text>API Base URL: {apiClient.defaults.baseURL}</Text>
      </View>

      <View style={styles.buttonContainer}>
        <TouchableOpacity 
          style={[styles.button, styles.primaryButton]} 
          onPress={runNetworkTest}
          disabled={isRunning}
        >
          <Text style={styles.buttonText}>
            {isRunning ? 'Testing...' : 'Run Network Test'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity 
          style={[styles.button, styles.secondaryButton]} 
          onPress={testOutfitAnalyze}
          disabled={isRunning || !token}
        >
          <Text style={styles.buttonText}>Test Outfit Analyze</Text>
        </TouchableOpacity>

        <TouchableOpacity 
          style={[styles.button, styles.secondaryButton]} 
          onPress={testChatEndpoint}
          disabled={isRunning || !token}
        >
          <Text style={styles.buttonText}>Test Chat Endpoint</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.resultsSection}>
        <Text style={styles.sectionTitle}>Test Results:</Text>
        {testResults.map((result, index) => (
          <View key={index} style={styles.resultItem}>
            <Text style={styles.resultUrl}>{result.url}</Text>
            <Text style={[
              styles.resultMessage,
              result.status === 'SUCCESS' ? styles.success : 
              result.status === 'FAILED' ? styles.error : styles.warning
            ]}>
              {result.message}
            </Text>
            {result.data && (
              <Text style={styles.resultData}>
                {JSON.stringify(result.data, null, 2)}
              </Text>
            )}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 16,
    backgroundColor: '#f5f5f5',
  },
  title: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2.5,
    marginBottom: 20,
    textAlign: 'center',
    textTransform: 'uppercase',
    color: '#1a1a1a',
  },
  infoSection: {
    backgroundColor: 'white',
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0,0,0,0.10)',
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2,
    textTransform: 'uppercase',
    color: '#1a1a1a',
    marginBottom: 8,
  },
  buttonContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: 20,
  },
  button: {
    padding: 12,
    minWidth: 120,
    alignItems: 'center',
  },
  primaryButton: {
    backgroundColor: '#007AFF',
  },
  secondaryButton: {
    backgroundColor: '#34C759',
  },
  buttonText: {
    color: 'white',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
  resultsSection: {
    backgroundColor: 'white',
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0,0,0,0.10)',
  },
  resultItem: {
    marginBottom: 16,
    padding: 12,
    backgroundColor: '#f8f8f8',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0,0,0,0.08)',
  },
  resultUrl: {
    fontWeight: 'bold',
    marginBottom: 4,
  },
  resultMessage: {
    marginBottom: 4,
  },
  resultData: {
    fontSize: 12,
    color: '#666',
    fontFamily: 'monospace',
  },
  success: {
    color: '#34C759',
  },
  error: {
    color: '#FF3B30',
  },
  warning: {
    color: '#FF9500',
  },
});
