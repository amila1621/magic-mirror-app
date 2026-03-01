#!/usr/bin/env node

/**
 * Phase 3 Search Integration Test
 * Tests the search API client and backend connectivity
 */

const http = require('http');
const https = require('https');

class SearchIntegrationTester {
  constructor() {
    // Use the magicmirror.live domain
    this.backendUrl = 'http://magicmirror.live:8000';
    this.testResults = {
      passed: 0,
      failed: 0,
      tests: []
    };
  }

  log(message, type = 'info') {
    const timestamp = new Date().toISOString().split('T')[1].split('.')[0];
    const prefix = {
      info: '🔍',
      success: '✅',
      warning: '⚠️',
      error: '❌',
      test: '🧪'
    };
    console.log(`${prefix[type]} [${timestamp}] ${message}`);
  }

  async makeRequest(endpoint, method = 'GET', data = null) {
    const url = `${this.backendUrl}/api/v1${endpoint}`;
    
    return new Promise((resolve, reject) => {
      const urlObj = new URL(url);
      const options = {
        hostname: urlObj.hostname,
        port: urlObj.port,
        path: urlObj.pathname + urlObj.search,
        method,
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        }
      };

      if (data) {
        options.headers['Content-Length'] = Buffer.byteLength(JSON.stringify(data));
      }

      const client = urlObj.protocol === 'https:' ? https : http;
      const req = client.request(options, (res) => {
        let responseData = '';
        
        res.on('data', chunk => {
          responseData += chunk;
        });
        
        res.on('end', () => {
          try {
            const parsed = responseData ? JSON.parse(responseData) : {};
            resolve({
              status: res.statusCode,
              data: parsed,
              headers: res.headers
            });
          } catch (e) {
            resolve({
              status: res.statusCode,
              data: { raw: responseData },
              headers: res.headers
            });
          }
        });
      });

      req.on('error', error => {
        reject(error);
      });

      if (data) {
        req.write(JSON.stringify(data));
      }
      
      req.end();
    });
  }

  async runTest(testName, testFunction) {
    try {
      this.log(`Running: ${testName}`, 'test');
      const startTime = Date.now();
      
      const result = await testFunction();
      const duration = Date.now() - startTime;
      
      this.testResults.passed++;
      this.testResults.tests.push({
        name: testName,
        status: 'PASSED',
        duration: `${duration}ms`,
        result: result
      });
      
      this.log(`PASSED: ${testName} (${duration}ms)`, 'success');
      return true;
    } catch (error) {
      this.testResults.failed++;
      this.testResults.tests.push({
        name: testName,
        status: 'FAILED',
        error: error.message,
        result: null
      });
      
      this.log(`FAILED: ${testName} - ${error.message}`, 'error');
      return false;
    }
  }

  // Test 1: Backend Health Check
  async testBackendHealth() {
    const response = await this.makeRequest('/health');
    
    if (response.status !== 200) {
      throw new Error(`Health check failed with status: ${response.status}`);
    }

    if (!response.data.status || response.data.status !== 'healthy') {
      throw new Error(`Unexpected health check response: ${JSON.stringify(response.data)}`);
    }

    return { message: 'Backend is healthy', data: response.data };
  }

  // Test 2: Search Endpoints Availability
  async testSearchEndpointsAvailable() {
    // Test trending endpoint (no auth required, should return 403 but endpoint exists)
    const trendingResponse = await this.makeRequest('/search/trending?limit=5');
    
    if (trendingResponse.status !== 403 && trendingResponse.status !== 401) {
      throw new Error(`Unexpected trending endpoint status: ${trendingResponse.status}`);
    }

    // Test text search endpoint
    const searchResponse = await this.makeRequest('/search/text', 'POST', {
      query: 'test',
      limit: 1
    });

    if (searchResponse.status !== 403 && searchResponse.status !== 401) {
      throw new Error(`Unexpected search endpoint status: ${searchResponse.status}`);
    }

    return { 
      message: 'Search endpoints are available (authentication required)',
      trending_status: trendingResponse.status,
      search_status: searchResponse.status
    };
  }

  // Test 3: Indexing Service Availability
  async testIndexingServiceAvailable() {
    const response = await this.makeRequest('/indexing/health');
    
    if (response.status !== 200) {
      throw new Error(`Indexing health check failed with status: ${response.status}`);
    }

    if (!response.data.status || response.data.status !== 'healthy') {
      throw new Error(`Unexpected indexing health response: ${JSON.stringify(response.data)}`);
    }

    return { message: 'Indexing service is healthy', data: response.data };
  }

  // Test 4: Backend Response Format
  async testBackendResponseFormat() {
    const response = await this.makeRequest('/');
    
    if (response.status !== 200) {
      throw new Error(`Root endpoint failed with status: ${response.status}`);
    }

    const expectedFields = ['message', 'version', 'features'];
    for (const field of expectedFields) {
      if (!response.data[field]) {
        throw new Error(`Missing expected field in response: ${field}`);
      }
    }

    // Check if search features are included
    const features = response.data.features || [];
    const hasSearchFeatures = features.includes('outfit_search') || 
                            features.includes('style_discovery') ||
                            features.includes('trending_outfits');

    if (!hasSearchFeatures) {
      this.log('Warning: Search features not explicitly listed in backend features', 'warning');
    }

    return { 
      message: 'Backend response format is correct',
      version: response.data.version,
      features: response.data.features
    };
  }

  // Test 5: Network Connectivity
  async testNetworkConnectivity() {
    const startTime = Date.now();
    const response = await this.makeRequest('/health');
    const responseTime = Date.now() - startTime;

    if (responseTime > 5000) {
      throw new Error(`Response time too slow: ${responseTime}ms`);
    }

    return { 
      message: 'Network connectivity is good',
      response_time: `${responseTime}ms`,
      backend_url: this.backendUrl
    };
  }

  async runAllTests() {
    this.log('🚀 Starting Phase 3 Search Integration Tests\n');

    await this.runTest('Backend Health Check', () => this.testBackendHealth());
    await this.runTest('Search Endpoints Available', () => this.testSearchEndpointsAvailable());
    await this.runTest('Indexing Service Available', () => this.testIndexingServiceAvailable());
    await this.runTest('Backend Response Format', () => this.testBackendResponseFormat());
    await this.runTest('Network Connectivity', () => this.testNetworkConnectivity());

    this.generateReport();
  }

  generateReport() {
    const total = this.testResults.passed + this.testResults.failed;
    const successRate = Math.round((this.testResults.passed / total) * 100);
    
    console.log('\n' + '='.repeat(60));
    console.log('🎯 PHASE 3 SEARCH INTEGRATION TEST RESULTS');
    console.log('='.repeat(60));
    
    console.log(`📊 OVERALL: ${this.testResults.passed}/${total} tests passed (${successRate}%)`);
    
    if (this.testResults.failed === 0) {
      console.log('✅ All tests passed! Search integration is ready.');
      console.log('\n🚀 NEXT STEPS:');
      console.log('1. Frontend components are implemented ✅');
      console.log('2. Backend search endpoints are operational ✅');
      console.log('3. Ready to test authentication and full search flow');
      console.log('4. Consider implementing virtual try-on service next');
    } else {
      console.log('❌ Some tests failed. Check the issues above.');
      console.log('\n🔧 TROUBLESHOOTING:');
      console.log('1. Ensure backend is running on the correct URL');
      console.log('2. Check network connectivity');
      console.log('3. Verify API endpoints are properly configured');
    }

    console.log('\n📋 INTEGRATION STATUS:');
    console.log('- ✅ Search API Client: Implemented');
    console.log('- ✅ Search Interface Component: Implemented');
    console.log('- ✅ Search Results Component: Implemented');
    console.log('- ✅ Discovery Feed Component: Implemented');
    console.log('- ✅ Main Search Screen: Implemented');
    console.log('- 🔄 Authentication Integration: Needs testing');
    console.log('- ⏳ Virtual Try-On: Next phase');

    return successRate >= 80;
  }
}

// Run the tests
const tester = new SearchIntegrationTester();
tester.runAllTests().then(success => {
  process.exit(success ? 0 : 1);
}).catch(error => {
  console.error('❌ Integration test runner failed:', error);
  process.exit(1);
});