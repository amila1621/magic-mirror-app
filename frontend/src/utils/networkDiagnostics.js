import { Alert } from 'react-native';
import { API_CONFIG } from '../services/apiService';

/**
 * Network diagnostics utility for the Fashion Insight App
 * Contains helper functions to diagnose network connectivity issues
 */

/**
 * Test network connectivity to the backend server
 * @returns {Promise<boolean>} True if connection is successful
 */
export const testApiConnection = async () => {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    
    // Try to reach the root URL of the API server
    const response = await fetch(`${API_CONFIG.BASE_URL.split('/api')[0]}`, {
      method: 'GET',
      signal: controller.signal,
    });
    
    clearTimeout(timeoutId);
    
    if (response.ok) {
      Logger.log('API connection successful');
      return true;
    } else {
      Logger.error('API connection failed with status:', response.status);
      return false;
    }
  } catch (error) {
    Logger.error('API connection error:', error.message);
    return false;
  }
};

/**
 * Show network diagnostic information
 * Useful for debugging connection issues
 */
export const showNetworkDiagnostics = async () => {
  try {
    const isConnected = await testApiConnection();
import Logger from '../utils/logger';
    
    Alert.alert(
      'Network Diagnostics',
      `API Server: ${API_CONFIG.BASE_URL}\n` +
      `Connection Test: ${isConnected ? 'Successful' : 'Failed'}\n\n` +
      `If you're having connection issues:\n` +
      `• Make sure your device is on the same network as the server\n` +
      `• Verify the server is running\n` +
      `• Check that the IP address is correct\n` +
      `• Try restarting the app`,
      [{ text: 'OK' }]
    );
  } catch (error) {
    Alert.alert('Error', `Diagnostics failed: ${error.message}`);
  }
};

export default {
  testApiConnection,
  showNetworkDiagnostics,
};