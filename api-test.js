// API Connection Test - Debug Network Issues
console.log('Starting API connection test...');

// Test API endpoints
const testEndpoints = [
  'http://localhost:8000/api/status',
  'http://192.168.121.94:8000/api/status',
  'http://10.0.2.2:8000/api/status'
];

async function testConnection(url) {
  try {
    console.log(`Testing: ${url}`);
    
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      },
      timeout: 10000
    });
    
    const data = await response.json();
    console.log(`✅ SUCCESS: ${url}`, data);
    return { url, success: true, data };
    
  } catch (error) {
    console.log(`❌ FAILED: ${url}`, error.message);
    return { url, success: false, error: error.message };
  }
}

// Test all endpoints
async function runTests() {
  console.log('='.repeat(50));
  console.log('API CONNECTION DIAGNOSTIC');
  console.log('='.repeat(50));
  
  for (const url of testEndpoints) {
    await testConnection(url);
    console.log('-'.repeat(30));
  }
  
  // Test the analyze endpoint if we find a working URL
  console.log('Testing outfit analyze endpoint...');
  
  try {
    const testUrl = 'http://192.168.121.94:8000/api/outfits/analyze';
    console.log(`Testing POST: ${testUrl}`);
    
    // Create a simple test request (without image for now)
    const response = await fetch(testUrl, {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': 'Bearer test-token' // We'll get a 401 but it should still respond
      },
      body: JSON.stringify({
        test: 'data'
      })
    });
    
    console.log(`Response status: ${response.status}`);
    const text = await response.text();
    console.log('Response:', text);
    
  } catch (error) {
    console.log('❌ Analyze endpoint error:', error.message);
  }
}

// Run the tests
runTests().then(() => {
  console.log('Test completed');
}).catch(error => {
  console.error('Test failed:', error);
});
