import React, { useState, useEffect } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  TouchableOpacity, 
  ScrollView, 
  ActivityIndicator,
  Platform,
  TextInput
} from 'react-native';
import { COLORS } from '../constants/colors';
import axios from 'axios';

// Updated URLs to test in order, including the 8888 port
const DEFAULT_ENDPOINTS = [
  { name: 'Status API (8888)', url: 'http://localhost:8888/api/status' },
  { name: 'Status API (8000)', url: 'http://localhost:8000/api/status' },
  { name: 'Ping API (8888)', url: 'http://localhost:8888/api/ping' },
  { name: 'Mirror Mirror API', url: 'https://mirror.dubaigulfwork.com/api/status' },
  { name: 'Google (External Test)', url: 'https://www.google.com' },
  { name: 'Android Localhost (10.0.2.2)', url: 'http://10.0.2.2:8888/api/status' },
];

const ConnectionTestScreen = () => {
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [customUrl, setCustomUrl] = useState('');
  const [endpoints, setEndpoints] = useState(DEFAULT_ENDPOINTS);
  
  const addCustomEndpoint = () => {
    if (customUrl && customUrl.trim()) {
      const newEndpoint = {
        name: `Custom URL ${endpoints.length + 1}`,
        url: customUrl.trim()
      };
      setEndpoints([...endpoints, newEndpoint]);
      setCustomUrl('');
    }
  };
  
  const runTests = async () => {
    setLoading(true);
    setResults([]);
    
    // Test connectivity to different backend endpoints
    for (const endpoint of endpoints) {
      try {
        console.log(`Testing connection to ${endpoint.url}...`);
        const startTime = Date.now();
        const response = await axios.get(endpoint.url, { 
          timeout: 10000,
          validateStatus: () => true, // Accept any status code as successful response
          headers: {
            'Accept': 'application/json, text/plain, */*',
            'Cache-Control': 'no-cache'
          }
        });
        const endTime = Date.now();
        
        console.log(`Response for ${endpoint.url}:`, response.status);
        
        // Get response body safely
        let responseBody = '';
        try {
          if (typeof response.data === 'object') {
            responseBody = JSON.stringify(response.data).substring(0, 100) + '...';
          } else if (typeof response.data === 'string') {
            responseBody = response.data.substring(0, 100) + '...';
          }
        } catch (e) {
          responseBody = 'Could not parse response';
        }
        
        setResults(prev => [...prev, {
          name: endpoint.name,
          url: endpoint.url,
          success: response.status >= 200 && response.status < 300,
          status: response.status,
          time: endTime - startTime,
          message: `Status: ${response.status}`,
          response: responseBody
        }]);
      } catch (error) {
        console.log(`Error testing ${endpoint.url}:`, error.message);
        setResults(prev => [...prev, {
          name: endpoint.name,
          url: endpoint.url,
          success: false,
          status: 0,
          time: 0,
          message: error.message || 'Unknown error',
          response: null
        }]);
      }
    }
    
    // Now check your database connection via the backend
    try {
      const dbCheckUrl = `http://localhost:8888/api/status`;
      const dbResponse = await axios.get(dbCheckUrl, { timeout: 10000 });
      
      // Add database check result
      if (dbResponse.data && dbResponse.data.database) {
        setResults(prev => [...prev, {
          name: 'Database Connection',
          url: dbCheckUrl,
          success: true,
          status: 200,
          message: `Connected to: ${dbResponse.data.database}`,
          response: JSON.stringify(dbResponse.data)
        }]);
      }
    } catch (error) {
      // Database check failed
      setResults(prev => [...prev, {
        name: 'Database Connection',
        url: 'via API',
        success: false,
        status: 0,
        message: 'Database connection check failed',
        response: null
      }]);
    }
    
    // Collect device info to help with debugging
    const deviceInfo = {
      name: 'Device Information',
      url: 'N/A',
      success: true,
      status: 200,
      message: 'Current device details',
      response: `Platform: ${Platform.OS} ${Platform.Version}`,
      deviceDetails: {
        os: Platform.OS,
        version: Platform.Version,
        isEmulator: Platform.OS === 'android' ? Platform.constants.isEmulator : false
      }
    };
    
    setResults(prev => [...prev, deviceInfo]);
    setLoading(false);
  };

  useEffect(() => {
    runTests();
  }, []);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Network Diagnostic Tool</Text>
      
      <View style={styles.customUrlContainer}>
        <TextInput
          style={styles.input}
          value={customUrl}
          onChangeText={setCustomUrl}
          placeholder="Enter custom URL to test"
          placeholderTextColor="#999"
        />
        <TouchableOpacity 
          style={styles.addButton}
          onPress={addCustomEndpoint}
        >
          <Text style={styles.addButtonText}>Add</Text>
        </TouchableOpacity>
      </View>
      
      <ScrollView style={styles.resultsContainer}>
        {results.map((result, index) => (
          <View 
            key={index} 
            style={[
              styles.resultItem,
              { backgroundColor: result.success ? '#E8F5E9' : '#FFEBEE' }
            ]}
          >
            <Text style={styles.resultName}>{result.name}</Text>
            <Text style={styles.resultUrl}>{result.url}</Text>
            <Text style={[
              styles.resultStatus,
              { color: result.success ? '#2E7D32' : '#C62828' }
            ]}>
              {result.success ? 'SUCCESS' : 'FAILED'} 
              {result.time > 0 ? ` (${result.time}ms)` : ''}
            </Text>
            <Text style={styles.resultMessage}>{result.message}</Text>
            {result.response && (
              <Text style={styles.resultResponse}>Response: {result.response}</Text>
            )}
            {result.deviceDetails && (
              <View style={styles.deviceInfo}>
                <Text>OS: {result.deviceDetails.os} {result.deviceDetails.version}</Text>
                {result.deviceDetails.isEmulator !== undefined && (
                  <Text>Emulator: {result.deviceDetails.isEmulator ? 'Yes' : 'No'}</Text>
                )}
              </View>
            )}
          </View>
        ))}
        
        {results.length === 0 && !loading && (
          <Text style={styles.noResults}>No results yet. Tap "Run Tests" to begin.</Text>
        )}
        
        {loading && (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={COLORS.primary} />
            <Text style={styles.loadingText}>Testing connections...</Text>
          </View>
        )}
      </ScrollView>
      
      <TouchableOpacity 
        style={styles.button}
        onPress={runTests}
        disabled={loading}
      >
        <Text style={styles.buttonText}>
          {loading ? 'Testing...' : 'Run Tests Again'}
        </Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    padding: 16,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 16,
    marginTop: 40,
  },
  customUrlContainer: {
    flexDirection: 'row',
    marginBottom: 16,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 4,
    padding: 10,
    marginRight: 8,
    backgroundColor: '#fff',
  },
  addButton: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 16,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 4,
  },
  addButtonText: {
    color: '#fff',
    fontWeight: 'bold',
  },
  resultsContainer: {
    flex: 1,
    marginBottom: 16,
  },
  resultItem: {
    padding: 16,
    borderRadius: 8,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  resultName: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 4,
  },
  resultUrl: {
    fontSize: 14,
    color: COLORS.text.secondary,
    marginBottom: 8,
  },
  resultStatus: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 4,
  },
  resultMessage: {
    fontSize: 14,
    color: COLORS.text.secondary,
  },
  resultResponse: {
    fontSize: 12,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    color: '#555',
    marginTop: 8,
    padding: 8,
    backgroundColor: 'rgba(0,0,0,0.05)',
    borderRadius: 4,
  },
  deviceInfo: {
    marginTop: 8,
    padding: 8,
    backgroundColor: 'rgba(0,0,0,0.05)',
    borderRadius: 4,
  },
  button: {
    backgroundColor: COLORS.primary,
    paddingVertical: 16,
    borderRadius: 8,
    alignItems: 'center',
    marginBottom: 20,
  },
  buttonText: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: '600',
  },
  loadingContainer: {
    padding: 20,
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 12,
    fontSize: 16,
    color: COLORS.text.secondary,
  },
  noResults: {
    textAlign: 'center',
    fontSize: 16,
    color: COLORS.text.secondary,
    marginTop: 40,
  },
});

export default ConnectionTestScreen;