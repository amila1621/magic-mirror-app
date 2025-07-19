const axios = require('axios');

// Test API connection to production server
const API_URL = 'https://mirror.dubaigulfwork.com/api';

async function testAPIConnection() {
  console.log('=€ Testing Fashion Insight API connection...\n');
  
  try {
    // Test 1: Basic connectivity
    console.log('1ã Testing basic connectivity...');
    const healthResponse = await axios.get(`${API_URL}/chat/starter/1`, {
      timeout: 10000,
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      }
    });
    
    console.log(' Basic connectivity: SUCCESS');
    console.log('=Ê Status:', healthResponse.status);
    console.log('=Ý Response:', healthResponse.data);
    
  } catch (error) {
    if (error.response) {
      console.log('  API responded with:', error.response.status, error.response.data);
      if (error.response.status === 401) {
        console.log(' API is working! (401 is expected for unauthenticated requests)');
      }
    } else if (error.code === 'ECONNREFUSED') {
      console.log('L Connection refused - server might be down');
    } else if (error.code === 'ENOTFOUND') {
      console.log('L Cannot resolve hostname - check URL');
    } else {
      console.log('L Connection error:', error.message);
    }
  }
  
  try {
    // Test 2: Check if we can reach any API endpoint
    console.log('\n2ã Testing root endpoint...');
    const rootResponse = await axios.get(`https://mirror.dubaigulfwork.com/`, {
      timeout: 5000
    });
    console.log(' Root endpoint accessible');
    
  } catch (error) {
    console.log('  Root endpoint issue:', error.response?.status || error.message);
  }
  
  console.log('\n<Á API connection test completed!');
}

testAPIConnection();