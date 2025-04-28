/**
 * Connection Test Script
 * This script validates the connection between the frontend and backend
 * by performing a series of operations that test the full app flow.
 */

import {
  registerTestUser,
  loginUser,
  createTestOutfit,
  generateInsights,
  cleanupTestData
} from './apiTestHelper';

// Configuration - can be modified for different test scenarios
const config = {
  testUserEmail: `test-${Date.now()}@example.com`,
  testUserPassword: 'TestPassword123!',
  outfitTitle: 'Test Fashion Outfit',
  outfitTags: ['casual', 'summer', 'test']
};

/**
 * Run the full integration test
 */
const runIntegrationTest = async () => {
  let token, outfitId;

  try {
    console.log('🔍 Starting Frontend-Backend Integration Test');
    console.log('-----------------------------------------------');
    
    // Step 1: Register a new user
    console.log('Step 1: Registering test user...');
    const registerResult = await registerTestUser({
      name: 'Test User',
      email: config.testUserEmail,
      password: config.testUserPassword
    });
    
    if (!registerResult.success) {
      throw new Error(`Registration failed: ${registerResult.message}`);
    }
    
    console.log('✅ User registration successful');
    console.log(`   User ID: ${registerResult.data._id}`);
    token = registerResult.data.token;
    
    // Step 2: Upload a test outfit
    console.log('\nStep 2: Uploading test outfit...');
    const outfitResult = await createTestOutfit(token, {
      title: config.outfitTitle,
      description: 'A test outfit to verify backend integration',
      tags: config.outfitTags
    });
    
    if (!outfitResult.success) {
      throw new Error(`Outfit creation failed: ${outfitResult.message}`);
    }
    
    console.log('✅ Outfit upload successful');
    console.log(`   Outfit ID: ${outfitResult.data._id}`);
    outfitId = outfitResult.data._id;
    
    // Step 3: Generate insights for the outfit
    console.log('\nStep 3: Generating AI insights...');
    const insightResult = await generateInsights(token, outfitId);
    
    if (!insightResult.success) {
      throw new Error(`Insight generation failed: ${insightResult.message}`);
    }
    
    console.log('✅ Insight generation successful');
    console.log(`   Generated ${insightResult.count} insights`);
    console.log('   Sample insights:');
    insightResult.data.forEach((insight, index) => {
      console.log(`   ${index + 1}. ${insight.title} (${insight.category}) - Confidence: ${insight.confidence}%`);
    });
    
    console.log('\n🎉 Integration Test Passed! Frontend can communicate with backend.');
    
  } catch (error) {
    console.error('\n❌ Integration Test Failed!');
    console.error(`   Error: ${error.message}`);
  } finally {
    // Clean up test data
    if (token && outfitId) {
      try {
        console.log('\nCleaning up test data...');
        await cleanupTestData(token, outfitId);
        console.log('✅ Test data cleaned up successfully');
      } catch (cleanupError) {
        console.error(`❌ Cleanup failed: ${cleanupError.message}`);
      }
    }
  }
};

export default runIntegrationTest;