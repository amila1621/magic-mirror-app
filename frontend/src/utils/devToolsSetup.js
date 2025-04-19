/**
 * React Native DevTools setup file
 * This file helps ensure proper connection to React DevTools
 */

// Only run in development mode
if (__DEV__) {
  const connectToDevTools = () => {
    try {
      // Ensure WebSocket is properly set up
      const originalWebSocket = global.WebSocket;
      const originalXMLHttpRequest = global.XMLHttpRequest;
      
      // Set up global objects needed for DevTools
      global.originalXMLHttpRequest = originalXMLHttpRequest;
      global.originalWebSocket = originalWebSocket;
      
      // Restore original implementations to avoid conflicts
      global.WebSocket = originalWebSocket;
      global.XMLHttpRequest = originalXMLHttpRequest;
      
      console.log('DevTools connection setup complete');
    } catch (e) {
      console.error('Failed to set up DevTools connection:', e);
    }
  };

  // Try to connect immediately
  connectToDevTools();
  
  // Also try again after a delay (helps with timing issues)
  setTimeout(connectToDevTools, 1000);
}

export {};