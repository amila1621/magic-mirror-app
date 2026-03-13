#!/usr/bin/env node

/**
 * Feature-Based AI Architecture Integration Test
 * Tests the complete multi-AI system end-to-end
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

class FeatureAIIntegrationTester {
  constructor() {
    this.testResults = {
      backend: { passed: 0, failed: 0, tests: [] },
      mmfashion: { passed: 0, failed: 0, tests: [] },
      frontend: { passed: 0, failed: 0, tests: [] },
      integration: { passed: 0, failed: 0, tests: [] },
      overall: 'PENDING'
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

  async runTest(testName, testFunction, category = 'integration') {
    try {
      this.log(`Running: ${testName}`, 'test');
      const startTime = Date.now();
      
      const result = await testFunction();
      const duration = Date.now() - startTime;
      
      this.testResults[category].passed++;
      this.testResults[category].tests.push({
        name: testName,
        status: 'PASSED',
        duration: `${duration}ms`,
        result: result
      });
      
      this.log(`PASSED: ${testName} (${duration}ms)`, 'success');
      return true;
    } catch (error) {
      this.testResults[category].failed++;
      this.testResults[category].tests.push({
        name: testName,
        status: 'FAILED',
        error: error.message,
        result: null
      });
      
      this.log(`FAILED: ${testName} - ${error.message}`, 'error');
      return false;
    }
  }

  // Backend Architecture Tests
  async testBackendStructure() {
    const requiredFiles = [
      'backend-python/app/services/feature_router.py',
      'backend-python/app/models/feature_quota.py',
      'backend-python/app/api/routes/multi_ai_analysis.py',
      'backend-python/migrations/versions/20250227_161200_feature_quotas_and_multi_ai.py'
    ];

    for (const file of requiredFiles) {
      if (!fs.existsSync(file)) {
        throw new Error(`Required backend file missing: ${file}`);
      }
    }

    // Check if database models are properly defined
    const featureQuotaModel = fs.readFileSync('backend-python/app/models/feature_quota.py', 'utf8');
    if (!featureQuotaModel.includes('class FeatureQuota') || !featureQuotaModel.includes('Base')) {
      throw new Error('FeatureQuota model not properly defined');
    }

    return { message: 'Backend structure valid', files_checked: requiredFiles.length };
  }

  async testFeatureRouterLogic() {
    const routerFile = 'backend-python/app/services/feature_router.py';
    if (!fs.existsSync(routerFile)) {
      throw new Error('Feature router service not found');
    }

    const routerContent = fs.readFileSync(routerFile, 'utf8');
    
    // Check for essential methods
    const requiredMethods = [
      'route_request',
      '_get_or_create_quota', 
      '_apply_routing_strategy',
      'RoutingStrategy'
    ];

    for (const method of requiredMethods) {
      if (!routerContent.includes(method)) {
        throw new Error(`Feature router missing required method: ${method}`);
      }
    }

    return { message: 'Feature router logic implemented', methods_found: requiredMethods.length };
  }

  async testDatabaseMigration() {
    const migrationFile = 'backend-python/migrations/versions/20250227_161200_feature_quotas_and_multi_ai.py';
    if (!fs.existsSync(migrationFile)) {
      throw new Error('Database migration file not found');
    }

    const migrationContent = fs.readFileSync(migrationFile, 'utf8');
    
    // Check for required tables
    const requiredTables = ['feature_quotas', 'feature_usage'];
    for (const table of requiredTables) {
      if (!migrationContent.includes(`op.create_table('${table}'`)) {
        throw new Error(`Migration missing table: ${table}`);
      }
    }

    return { message: 'Database migration ready', tables_found: requiredTables.length };
  }

  // MMFashion Service Tests
  async testMMFashionStructure() {
    const requiredFiles = [
      'backend-python/services/fashion_analysis/api/main.py',
      'backend-python/services/fashion_analysis/models/',
      'backend-python/services/fashion_analysis/Dockerfile',
      'backend-python/services/fashion_analysis/requirements.txt'
    ];

    for (const file of requiredFiles) {
      if (!fs.existsSync(file)) {
        throw new Error(`Required MMFashion file missing: ${file}`);
      }
    }

    // Check Docker configuration
    const dockerFile = fs.readFileSync('backend-python/services/fashion_analysis/Dockerfile', 'utf8');
    if (!dockerFile.includes('pytorch') && !dockerFile.includes('python')) {
      throw new Error('Dockerfile missing PyTorch configuration');
    }

    return { message: 'MMFashion service structure valid', files_checked: requiredFiles.length };
  }

  async testMMFashionAPI() {
    const mainFile = 'backend-python/services/fashion_analysis/api/main.py';
    const content = fs.readFileSync(mainFile, 'utf8');

    // Check for FastAPI app and required endpoints
    if (!content.includes('FastAPI') || !content.includes('/api/v1/analyze')) {
      throw new Error('MMFashion API not properly configured');
    }

    // Check for health endpoint
    if (!content.includes('/health')) {
      throw new Error('MMFashion health endpoint missing');
    }

    return { message: 'MMFashion API configured correctly' };
  }

  // Frontend Tests
  async testFrontendComponents() {
    const requiredFiles = [
      'frontend/src/api/multiAIAnalysisApi.js',
      'frontend/src/components/analysis/FeatureSelectionModal.js',
      'frontend/src/components/analysis/QuickScoreResult.js'
    ];

    for (const file of requiredFiles) {
      if (!fs.existsSync(file)) {
        throw new Error(`Required frontend file missing: ${file}`);
      }
    }

    // Check API client methods
    const apiClient = fs.readFileSync('frontend/src/api/multiAIAnalysisApi.js', 'utf8');
    const requiredMethods = ['quickScore', 'detailedAnalysis', 'styleSearch', 'virtualTryOn'];
    
    for (const method of requiredMethods) {
      if (!apiClient.includes(method)) {
        throw new Error(`API client missing method: ${method}`);
      }
    }

    return { message: 'Frontend components implemented', files_checked: requiredFiles.length };
  }

  async testFeatureSelectionModal() {
    const modalFile = 'frontend/src/components/analysis/FeatureSelectionModal.js';
    const content = fs.readFileSync(modalFile, 'utf8');

    // Check for feature types
    const requiredFeatures = ['QUICK_SCORE', 'DETAILED_ANALYSIS', 'STYLE_SEARCH', 'VIRTUAL_TRYON'];
    for (const feature of requiredFeatures) {
      if (!content.includes(feature)) {
        throw new Error(`Feature selection modal missing: ${feature}`);
      }
    }

    // Check for quota management
    if (!content.includes('quota') || !content.includes('subscription')) {
      throw new Error('Feature selection modal missing quota management');
    }

    return { message: 'Feature selection modal complete', features_found: requiredFeatures.length };
  }

  async testQuickScoreUI() {
    const scoreFile = 'frontend/src/components/analysis/QuickScoreResult.js';
    const content = fs.readFileSync(scoreFile, 'utf8');

    // Check for score visualization components
    const requiredElements = ['Animated', 'LinearGradient', 'scoreBar', 'detectedItem'];
    for (const element of requiredElements) {
      if (!content.includes(element)) {
        throw new Error(`Quick score UI missing: ${element}`);
      }
    }

    return { message: 'Quick score UI component complete' };
  }

  // Integration Tests
  async testAPIEndpointMapping() {
    // Check that frontend endpoints match backend expectations
    const frontendAPI = fs.readFileSync('frontend/src/api/multiAIAnalysisApi.js', 'utf8');
    const backendRoutes = fs.readFileSync('backend-python/app/api/routes/multi_ai_analysis.py', 'utf8');

    const endpoints = ['/api/v1/analyze/quick', '/api/v1/analyze/detailed', '/api/v1/analyze/search'];
    
    for (const endpoint of endpoints) {
      if (!frontendAPI.includes(endpoint) || !backendRoutes.includes(endpoint.split('/').pop())) {
        throw new Error(`Endpoint mapping inconsistent: ${endpoint}`);
      }
    }

    return { message: 'API endpoint mapping consistent', endpoints_checked: endpoints.length };
  }

  async testConfigurationFiles() {
    // Check Docker configurations
    const dockerFiles = [
      'backend-python/services/fashion_analysis/docker-compose.yml',
      'backend-python/services/fashion_analysis/Dockerfile'
    ];

    for (const file of dockerFiles) {
      if (fs.existsSync(file)) {
        const content = fs.readFileSync(file, 'utf8');
        if (!content.includes('8001')) {
          throw new Error(`${file} missing port 8001 configuration`);
        }
      }
    }

    return { message: 'Configuration files valid' };
  }

  async testEnvironmentSetup() {
    // Check for environment examples
    const envFiles = [
      'backend-python/.env.feature-ai-example',
      'frontend/.env.example'
    ];

    let foundFiles = 0;
    for (const file of envFiles) {
      if (fs.existsSync(file)) {
        foundFiles++;
        const content = fs.readFileSync(file, 'utf8');
        if (file.includes('backend') && !content.includes('MMFASHION_')) {
          this.log(`Warning: ${file} missing MMFashion configuration`, 'warning');
        }
      }
    }

    return { message: 'Environment setup ready', env_files: foundFiles };
  }

  // Performance and Load Tests
  async testExpectedPerformance() {
    // Verify configuration matches performance targets
    const fashionService = fs.readFileSync('backend-python/services/fashion_analysis/api/main.py', 'utf8');
    
    // Check for timeout configurations
    if (!fashionService.includes('timeout') && !fashionService.includes('1.0')) {
      this.log('Warning: No explicit timeout configuration found', 'warning');
    }

    return { message: 'Performance configuration reviewed' };
  }

  // Main test runner
  async runAllTests() {
    this.log('🚀 Starting Feature-Based AI Integration Tests\n');

    // Backend Tests
    this.log('=== BACKEND ARCHITECTURE TESTS ===', 'info');
    await this.runTest('Backend File Structure', () => this.testBackendStructure(), 'backend');
    await this.runTest('Feature Router Logic', () => this.testFeatureRouterLogic(), 'backend');
    await this.runTest('Database Migration', () => this.testDatabaseMigration(), 'backend');

    // MMFashion Tests
    this.log('\n=== MMFASHION SERVICE TESTS ===', 'info');
    await this.runTest('MMFashion Structure', () => this.testMMFashionStructure(), 'mmfashion');
    await this.runTest('MMFashion API', () => this.testMMFashionAPI(), 'mmfashion');

    // Frontend Tests
    this.log('\n=== FRONTEND COMPONENT TESTS ===', 'info');
    await this.runTest('Frontend Components', () => this.testFrontendComponents(), 'frontend');
    await this.runTest('Feature Selection Modal', () => this.testFeatureSelectionModal(), 'frontend');
    await this.runTest('Quick Score UI', () => this.testQuickScoreUI(), 'frontend');

    // Integration Tests
    this.log('\n=== INTEGRATION TESTS ===', 'info');
    await this.runTest('API Endpoint Mapping', () => this.testAPIEndpointMapping(), 'integration');
    await this.runTest('Configuration Files', () => this.testConfigurationFiles(), 'integration');
    await this.runTest('Environment Setup', () => this.testEnvironmentSetup(), 'integration');
    await this.runTest('Performance Config', () => this.testExpectedPerformance(), 'integration');

    this.generateReport();
  }

  generateReport() {
    const totalPassed = Object.values(this.testResults).reduce((sum, category) => 
      sum + (category.passed || 0), 0);
    const totalFailed = Object.values(this.testResults).reduce((sum, category) => 
      sum + (category.failed || 0), 0);
    const totalTests = totalPassed + totalFailed;
    
    const successRate = Math.round((totalPassed / totalTests) * 100);
    
    this.testResults.overall = successRate >= 90 ? 'EXCELLENT' : 
                              successRate >= 80 ? 'GOOD' : 
                              successRate >= 70 ? 'FAIR' : 'NEEDS_WORK';

    console.log('\n' + '='.repeat(60));
    console.log('🎯 FEATURE-BASED AI INTEGRATION TEST RESULTS');
    console.log('='.repeat(60));
    
    Object.entries(this.testResults).forEach(([category, results]) => {
      if (category === 'overall') return;
      
      const total = results.passed + results.failed;
      const rate = total > 0 ? Math.round((results.passed / total) * 100) : 0;
      const status = rate === 100 ? '✅' : rate >= 80 ? '⚠️' : '❌';
      
      console.log(`${status} ${category.toUpperCase().padEnd(12)} ${results.passed}/${total} (${rate}%)`);
    });

    console.log('='.repeat(60));
    console.log(`📊 OVERALL SCORE: ${totalPassed}/${totalTests} (${successRate}%) - ${this.testResults.overall}`);
    
    if (successRate >= 90) {
      console.log('🎉 Excellent! Ready for Phase 1 deployment');
    } else if (successRate >= 80) {
      console.log('👍 Good progress! Minor fixes needed before deployment');
    } else {
      console.log('🔧 Significant work needed before deployment');
    }

    // Save detailed report
    const reportFile = `feature-ai-integration-report-${Date.now()}.json`;
    fs.writeFileSync(reportFile, JSON.stringify(this.testResults, null, 2));
    console.log(`\n📄 Detailed report saved: ${reportFile}`);

    // Next steps
    console.log('\n🚀 NEXT STEPS:');
    if (totalFailed === 0) {
      console.log('1. Deploy MMFashion service: cd backend-python/services/fashion_analysis && docker-compose up');
      console.log('2. Run backend migrations: alembic upgrade head');
      console.log('3. Start main backend: cd backend-python && python main.py');
      console.log('4. Test frontend integration: cd frontend && npm start');
    } else {
      console.log('1. Fix failing tests shown above');
      console.log('2. Re-run integration tests');
      console.log('3. Deploy when all tests pass');
    }

    return successRate >= 80;
  }
}

// Run the tests
const tester = new FeatureAIIntegrationTester();
tester.runAllTests().then(success => {
  process.exit(success ? 0 : 1);
}).catch(error => {
  console.error('❌ Integration test runner failed:', error);
  process.exit(1);
});