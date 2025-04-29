import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, ScrollView } from 'react-native';
import { API_CONFIG } from '../services/apiService';

const ConnectionTestScreen = () => {
  const [testResults, setTestResults] = useState([]);
  const [loading, setLoading] = useState(false);
  
  // Test endpoints to check
  const endpoints = [
    { name: 'Base API', url: API_CONFIG.BASE_URL.replace('/api', '') },
    { name: 'API Ping', url: `${API_CONFIG.BASE_URL}/ping` },
    { name: 'Auth Login API', url: `${API_CONFIG.BASE_URL}/auth/login` },
    { name: 'Auth Register API', url: `${API_CONFIG.BASE_URL}/auth/register` },
    { name: 'Outfits API', url: `${API_CONFIG.BASE_URL}/outfits` }
  ];

  const runConnectionTests = async () => {
    setLoading(true);
    setTestResults([]);
    
    const results = [];
    
    // Test each endpoint
    for (const endpoint of endpoints) {
      try {
        const startTime = Date.now();
        const response = await fetch(endpoint.url, {
          method: 'GET',
          headers: {
            'Accept': 'application/json',
            'Content-Type': 'application/json'
          },
        });
        
        const endTime = Date.now();
        const responseTime = endTime - startTime;
        
        // Try to parse response as JSON
        let data;
        let isJson = false;
        try {
          data = await response.json();
          isJson = true;
        } catch (e) {
          data = await response.text();
        }
        
        results.push({
          endpoint: endpoint.name,
          url: endpoint.url,
          status: response.status,
          success: response.ok,
          data: isJson ? JSON.stringify(data) : data,
          responseTime: `${responseTime}ms`
        });
      } catch (error) {
        results.push({
          endpoint: endpoint.name,
          url: endpoint.url,
          status: 'Error',
          success: false,
          data: error.message,
          responseTime: 'N/A'
        });
      }
    }
    
    setTestResults(results);
    setLoading(false);
  };
  
  useEffect(() => {
    // Run tests when component mounts
    runConnectionTests();
  }, []);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Backend Connection Test</Text>
      <Text style={styles.subtitle}>Testing connection to: {API_CONFIG.BASE_URL}</Text>
      
      <TouchableOpacity 
        style={styles.testButton} 
        onPress={runConnectionTests}
        disabled={loading}
      >
        <Text style={styles.testButtonText}>
          {loading ? 'Testing...' : 'Run Tests Again'}
        </Text>
      </TouchableOpacity>
      
      {loading ? (
        <ActivityIndicator size="large" color="#007AFF" style={styles.loader} />
      ) : (
        <ScrollView style={styles.resultsContainer}>
          {testResults.map((result, index) => (
            <View 
              key={index} 
              style={[
                styles.resultItem, 
                { backgroundColor: result.success ? '#E8F5E9' : '#FFEBEE' }
              ]}
            >
              <Text style={styles.endpointName}>
                {result.endpoint} ({result.status})
              </Text>
              <Text style={styles.endpointUrl}>{result.url}</Text>
              <Text style={styles.responseTime}>Response time: {result.responseTime}</Text>
              <Text style={styles.responseLabel}>Response:</Text>
              <View style={styles.responseData}>
                <Text style={styles.responseText}>{result.data}</Text>
              </View>
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 16,
    backgroundColor: '#F8F8F8',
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
  testButton: {
    backgroundColor: '#007AFF',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
    alignItems: 'center',
    marginBottom: 16,
  },
  testButtonText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 16,
  },
  loader: {
    marginTop: 32,
  },
  resultsContainer: {
    flex: 1,
  },
  resultItem: {
    borderRadius: 8,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  endpointName: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 8,
  },
  endpointUrl: {
    fontSize: 14,
    color: '#666',
    marginBottom: 8,
  },
  responseTime: {
    fontSize: 14,
    color: '#666',
    marginBottom: 8,
  },
  responseLabel: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 4,
  },
  responseData: {
    backgroundColor: '#FFFFFF',
    padding: 8,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  responseText: {
    fontSize: 14,
    color: '#333',
    fontFamily: 'monospace',
  },
});

export default ConnectionTestScreen;