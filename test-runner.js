#!/usr/bin/env node

/**
 * Test Runner Script
 * This script coordinates running both backend and frontend tests.
 * 
 * Usage:
 *   npm run test           - Run all tests
 *   npm run test:backend   - Run only backend tests
 *   npm run test:frontend  - Run only frontend integration tests
 */

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

// Get current working directory 
const projectRoot = path.resolve(__dirname, '..');
const backendDir = path.join(projectRoot, 'backend');
const frontendDir = path.join(projectRoot, 'frontend');

// Ensure MongoDB is running before tests
const checkMongoDB = () => {
  return new Promise((resolve, reject) => {
    const mongoCheck = spawn('mongod', ['--version']);
    
    mongoCheck.on('close', (code) => {
      if (code === 0) {
        console.log('✅ MongoDB is available');
        resolve(true);
      } else {
        console.error('❌ MongoDB is not available. Please ensure MongoDB is installed and running.');
        reject(new Error('MongoDB not available'));
      }
    });
    
    mongoCheck.on('error', () => {
      console.error('❌ MongoDB is not available. Please ensure MongoDB is installed and running.');
      reject(new Error('MongoDB not available'));
    });
  });
};

// Run backend tests
const runBackendTests = () => {
  return new Promise((resolve, reject) => {
    console.log('\n🧪 Running Backend Tests...');
    console.log('==========================');
    
    const testProcess = spawn('npm', ['test'], { 
      cwd: backendDir,
      stdio: 'inherit',
      shell: true
    });
    
    testProcess.on('close', (code) => {
      if (code === 0) {
        console.log('✅ Backend tests completed successfully');
        resolve(true);
      } else {
        console.error(`❌ Backend tests failed with code ${code}`);
        reject(new Error('Backend tests failed'));
      }
    });
  });
};

// Start backend server for frontend integration tests
const startBackendServer = () => {
  console.log('\n🚀 Starting backend server for integration tests...');
  
  return new Promise((resolve) => {
    const serverProcess = spawn('npm', ['run', 'dev'], { 
      cwd: backendDir,
      shell: true
    });
    
    let started = false;
    
    serverProcess.stdout.on('data', (data) => {
      const output = data.toString();
      if (!started && output.includes('Server running')) {
        console.log('✅ Backend server started successfully');
        started = true;
        
        // Give the server a moment to initialize fully
        setTimeout(() => resolve(serverProcess), 1000);
      }
    });
    
    // Fallback if we don't see the expected output
    setTimeout(() => {
      if (!started) {
        console.log('⚠️ Backend server may have started, but startup message was not detected');
        resolve(serverProcess);
      }
    }, 5000);
  });
};

// Run frontend integration tests
const runFrontendTests = () => {
  return new Promise((resolve, reject) => {
    console.log('\n🧪 Running Frontend Integration Tests...');
    console.log('======================================');
    
    // Create a test runner file in the frontend directory if it doesn't exist
    const testRunnerPath = path.join(frontendDir, 'runConnectionTest.js');
    
    if (!fs.existsSync(testRunnerPath)) {
      fs.writeFileSync(testRunnerPath, `
import runIntegrationTest from './src/utils/tests/connectionTest';

// Run the integration tests
(async () => {
  try {
    await runIntegrationTest();
    process.exit(0); // Success
  } catch (error) {
    console.error('Test runner failed:', error);
    process.exit(1); // Failure
  }
})();
      `);
    }
    
    const testProcess = spawn('node', ['-r', 'babel-register', testRunnerPath], { 
      cwd: frontendDir,
      stdio: 'inherit',
      shell: true
    });
    
    testProcess.on('close', (code) => {
      if (code === 0) {
        console.log('✅ Frontend integration tests completed successfully');
        resolve(true);
      } else {
        console.error(`❌ Frontend integration tests failed with code ${code}`);
        reject(new Error('Frontend integration tests failed'));
      }
    });
  });
};

// Main function to run the tests
const runTests = async () => {
  try {
    // Determine which tests to run
    const args = process.argv.slice(2);
    const runBackend = !args.includes('frontend');
    const runFrontend = !args.includes('backend');
    
    console.log('🔍 Fashion Insight App Test Runner');
    console.log('=================================');
    
    // Check MongoDB is available
    await checkMongoDB();
    
    // Run backend tests
    if (runBackend) {
      await runBackendTests();
    }
    
    // Run frontend tests
    if (runFrontend) {
      // Start backend server
      const serverProcess = await startBackendServer();
      
      try {
        // Run frontend tests
        await runFrontendTests();
      } finally {
        // Kill server process when done
        console.log('\n🛑 Stopping backend server...');
        serverProcess.kill();
      }
    }
    
    console.log('\n🎉 All tests completed successfully!');
    process.exit(0);
    
  } catch (error) {
    console.error(`\n❌ Tests failed: ${error.message}`);
    process.exit(1);
  }
};

// Run the tests
runTests();