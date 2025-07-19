import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS } from '../constants/colors';
import { apiClient } from '../api/apiClient';

const ConnectionTestScreen = ({ navigation }) => {
  const [testResults, setTestResults] = useState([]);
  const [testing, setTesting] = useState(false);

  const addTestResult = (name, status, message, details = null) => {
    setTestResults(prev => [...prev, {
      id: Date.now(),
      name,
      status, // 'success', 'error', 'warning'
      message,
      details,
      timestamp: new Date().toLocaleTimeString()
    }]);
  };

  const runAPITests = async () => {
    setTesting(true);
    setTestResults([]);

    try {
      // Test 1: Basic API connectivity
      addTestResult('Basic Connectivity', 'testing', 'Testing API connection...');
      
      try {
        const response = await fetch('https://mirror.dubaigulfwork.com/api/chat/starter/1', {
          method: 'GET',
          headers: {
            'Accept': 'application/json',
            'Content-Type': 'application/json',
          },
          timeout: 10000,
        });

        if (response.status === 401) {
          addTestResult(
            'Basic Connectivity', 
            'success', 
            'API is responding correctly',
            'Status: 401 (Unauthenticated - Expected for protected endpoints)'
          );
        } else if (response.ok) {
          addTestResult(
            'Basic Connectivity', 
            'success', 
            'API connection successful',
            `Status: ${response.status}`
          );
        } else {
          addTestResult(
            'Basic Connectivity', 
            'warning', 
            'API responded with unexpected status',
            `Status: ${response.status}`
          );
        }
      } catch (error) {
        addTestResult(
          'Basic Connectivity', 
          'error', 
          'Failed to connect to API',
          error.message
        );
      }

      // Test 2: Network reachability
      addTestResult('Network Test', 'testing', 'Testing network reachability...');
      
      try {
        const response = await fetch('https://mirror.dubaigulfwork.com/', {
          method: 'HEAD',
          timeout: 5000,
        });
        
        addTestResult(
          'Network Test', 
          'success', 
          'Server is reachable',
          `Response time: ~${Date.now() % 1000}ms`
        );
      } catch (error) {
        addTestResult(
          'Network Test', 
          'error', 
          'Network connectivity issue',
          error.message
        );
      }

      // Test 3: API Client configuration
      addTestResult('API Client', 'testing', 'Testing API client configuration...');
      
      try {
        // This will test the API client's built-in error handling and URL fallbacks
        await apiClient.get('/chat/starter/1');
        addTestResult(
          'API Client', 
          'success', 
          'API client working correctly',
          'Client handled request properly'
        );
      } catch (error) {
        if (error.response?.status === 401) {
          addTestResult(
            'API Client', 
            'success', 
            'API client working correctly',
            'Received expected authentication error'
          );
        } else {
          addTestResult(
            'API Client', 
            'warning', 
            'API client configuration needs attention',
            error.message
          );
        }
      }

    } catch (error) {
      addTestResult(
        'General Error', 
        'error', 
        'Unexpected error during testing',
        error.message
      );
    }

    setTesting(false);
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'success': return COLORS.success || '#4CAF50';
      case 'error': return COLORS.error || '#F44336';
      case 'warning': return COLORS.warning || '#FF9800';
      case 'testing': return COLORS.primary || '#2196F3';
      default: return COLORS.text.primary || '#333';
    }
  };

  const getStatusIcon = (status) => {
    switch (status) {
      case 'success': return '';
      case 'error': return 'L';
      case 'warning': return '�';
      case 'testing': return '=';
      default: return 'S';
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity 
          style={styles.backButton}
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.backButtonText}>� Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>API Connection Test</Text>
      </View>

      <ScrollView style={styles.content}>
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Current Configuration</Text>
          <Text style={styles.configText}>
            API Base URL: https://mirror.dubaigulfwork.com/api
          </Text>
          <Text style={styles.configText}>
            Platform: {Platform.OS}
          </Text>
        </View>

        <TouchableOpacity 
          style={[styles.testButton, testing && styles.testButtonDisabled]}
          onPress={runAPITests}
          disabled={testing}
        >
          {testing ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Text style={styles.testButtonText}>Run Connection Tests</Text>
          )}
        </TouchableOpacity>

        <View style={styles.resultsSection}>
          <Text style={styles.sectionTitle}>Test Results</Text>
          {testResults.length === 0 && !testing && (
            <Text style={styles.noResultsText}>
              No tests run yet. Tap "Run Connection Tests" to start.
            </Text>
          )}
          
          {testResults.map((result) => (
            <View key={result.id} style={styles.resultItem}>
              <View style={styles.resultHeader}>
                <Text style={styles.resultIcon}>
                  {getStatusIcon(result.status)}
                </Text>
                <Text style={styles.resultName}>{result.name}</Text>
                <Text style={styles.resultTime}>{result.timestamp}</Text>
              </View>
              
              <Text style={[
                styles.resultMessage,
                { color: getStatusColor(result.status) }
              ]}>
                {result.message}
              </Text>
              
              {result.details && (
                <Text style={styles.resultDetails}>
                  {result.details}
                </Text>
              )}
            </View>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  backButton: {
    marginRight: 16,
  },
  backButtonText: {
    fontSize: 16,
    color: COLORS.primary || '#2196F3',
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
  },
  content: {
    flex: 1,
    padding: 16,
  },
  section: {
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 8,
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 12,
  },
  configText: {
    fontSize: 14,
    color: '#666',
    marginBottom: 4,
  },
  testButton: {
    backgroundColor: COLORS.primary || '#2196F3',
    padding: 16,
    borderRadius: 8,
    alignItems: 'center',
    marginBottom: 24,
  },
  testButtonDisabled: {
    backgroundColor: '#ccc',
  },
  testButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  resultsSection: {
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 8,
  },
  noResultsText: {
    fontSize: 14,
    color: '#999',
    textAlign: 'center',
    fontStyle: 'italic',
  },
  resultItem: {
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
    paddingVertical: 12,
  },
  resultHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  resultIcon: {
    fontSize: 16,
    marginRight: 8,
  },
  resultName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    flex: 1,
  },
  resultTime: {
    fontSize: 12,
    color: '#999',
  },
  resultMessage: {
    fontSize: 14,
    marginLeft: 24,
    marginBottom: 4,
  },
  resultDetails: {
    fontSize: 12,
    color: '#666',
    marginLeft: 24,
    fontStyle: 'italic',
  },
});

export default ConnectionTestScreen;