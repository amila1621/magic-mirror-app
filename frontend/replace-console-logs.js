#!/usr/bin/env node

/**
 * Script to replace console.log statements with production-safe Logger calls
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

// Files to process (those with the most console.log usage)
const filesToProcess = [
  'src/api/apiClient.js',
  'src/api/authApi.js',
  'src/api/outfitApi.js',
  'src/components/ErrorBoundary.js',
  'src/screens/HomeScreen.js',
  'src/screens/auth/LoginScreen.js',
  'src/utils/errorHandler.js',
  'src/utils/networkDiagnostics.js',
  'src/services/localPhotoStorage.js',
  'src/services/notificationService.js',
  'src/services/googleSignInService.js'
];

// Replacement patterns
const replacements = [
  // Debug/info logging
  {
    pattern: /console\.log\((['"`])🔍([^'"`]*)\1([^)]*)\)/g,
    replacement: "Logger.debug('$2'$3)"
  },
  {
    pattern: /console\.log\((['"`])✅([^'"`]*)\1([^)]*)\)/g,
    replacement: "Logger.debug('$2'$3)"
  },
  {
    pattern: /console\.log\((['"`])📤([^'"`]*)\1([^)]*)\)/g,
    replacement: "Logger.network('$2'$3)"
  },
  {
    pattern: /console\.log\((['"`])🌐([^'"`]*)\1([^)]*)\)/g,
    replacement: "Logger.network('$2'$3)"
  },
  // Auth related logging
  {
    pattern: /console\.log\((['"`])🔐([^'"`]*)\1([^)]*)\)/g,
    replacement: "Logger.auth('$2'$3)"
  },
  {
    pattern: /console\.log\((['"`])🔵([^'"`]*)\1([^)]*)\)/g,
    replacement: "Logger.auth('$2'$3)"
  },
  // Warning logs
  {
    pattern: /console\.log\((['"`])⚠️([^'"`]*)\1([^)]*)\)/g,
    replacement: "Logger.warn('$2'$3)"
  },
  // General debug logs
  {
    pattern: /console\.log\(/g,
    replacement: "Logger.log("
  },
  // Error logs (keep these but sanitize)
  {
    pattern: /console\.error\(/g,
    replacement: "Logger.error("
  },
  // Warn logs
  {
    pattern: /console\.warn\(/g,
    replacement: "Logger.warn("
  },
  // Info logs
  {
    pattern: /console\.info\(/g,
    replacement: "Logger.info("
  }
];

function addLoggerImport(filePath, content) {
  // Check if Logger import already exists
  if (content.includes("import Logger from")) {
    return content;
  }
  
  // Find the last import statement
  const lines = content.split('\n');
  let lastImportIndex = -1;
  
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim().startsWith('import ') || lines[i].trim().startsWith('const ')) {
      lastImportIndex = i;
    }
  }
  
  if (lastImportIndex >= 0) {
    // Calculate relative path to logger
    const depth = (filePath.match(/\//g) || []).length - 1; // subtract 1 for 'src'
    const relativePath = '../'.repeat(depth) + 'utils/logger';
    
    lines.splice(lastImportIndex + 1, 0, `import Logger from '${relativePath}';`);
    return lines.join('\n');
  }
  
  return content;
}

function processFile(filePath) {
  const fullPath = path.join(process.cwd(), filePath);
  
  if (!fs.existsSync(fullPath)) {
    console.log(`⚠️  File not found: ${filePath}`);
    return;
  }
  
  console.log(`📝 Processing: ${filePath}`);
  
  let content = fs.readFileSync(fullPath, 'utf8');
  let changed = false;
  
  // Apply replacements
  for (const { pattern, replacement } of replacements) {
    const newContent = content.replace(pattern, replacement);
    if (newContent !== content) {
      content = newContent;
      changed = true;
    }
  }
  
  // Add Logger import if we made changes
  if (changed) {
    content = addLoggerImport(filePath, content);
    fs.writeFileSync(fullPath, content, 'utf8');
    console.log(`✅ Updated: ${filePath}`);
  } else {
    console.log(`⏭️  No changes: ${filePath}`);
  }
}

// Main execution
console.log('🔄 Starting console.log replacement...\n');

filesToProcess.forEach(processFile);

console.log('\n✅ Console.log replacement complete!');
console.log('\n📋 Next steps:');
console.log('1. Review the changes in each file');
console.log('2. Test the application functionality'); 
console.log('3. Commit the changes');