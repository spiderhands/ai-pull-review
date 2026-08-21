#!/usr/bin/env node

/**
 * Test script for the parse-output.js functionality
 * This creates sample output and tests the parser
 */

const { parseAnalysisOutput } = require('./parse-output');
const fs = require('fs');
const path = require('path');

// Sample output that mimics what ai-pull-review would produce
const sampleOutput = `
Some initial output from the tool...
Debug information here...
=== Analysis Results ===
# Code Review Analysis

## Summary
This pull request introduces several improvements to the authentication system.

## Key Changes
- Enhanced password validation
- Added rate limiting for login attempts
- Improved error handling

## Recommendations
1. Consider adding unit tests for the new validation logic
2. The rate limiting could be made configurable
3. Error messages should be user-friendly

## Code Quality
- ✅ Good separation of concerns
- ✅ Proper error handling
- ⚠️ Missing documentation for new functions

## Security Considerations
- ✅ Password hashing is properly implemented
- ✅ Rate limiting prevents brute force attacks
- ⚠️ Consider adding CSRF protection

Overall, this is a solid improvement to the codebase.
=======================
Some additional output after the analysis...
Cleanup messages...
`;

// Test the parser function
console.log('🧪 Testing parser functionality...\n');

const parsedContent = parseAnalysisOutput(sampleOutput);

console.log('📄 Parsed Content:');
console.log('==================');
console.log(parsedContent);
console.log('==================\n');

// Test writing to a file
const testOutputFile = path.join(__dirname, '..', 'test-analysis-output.md');

try {
  fs.writeFileSync(testOutputFile, parsedContent, 'utf8');
  console.log(`✅ Test file created: ${testOutputFile}`);
  console.log(`📊 Content length: ${parsedContent.length} characters`);

  // Clean up test file
  fs.unlinkSync(testOutputFile);
  console.log('🧹 Test file cleaned up');
} catch (error) {
  console.error('❌ Error during file test:', error.message);
}

console.log('\n🎉 Parser test completed successfully!');
console.log('\n📖 Usage Examples:');
console.log('  # Pipe ai-pull-review output to parser:');
console.log('  ai-pull-review-cli --mode localgit | node scripts/parse-output.js');
console.log('');
console.log('  # Save to specific file:');
console.log('  ai-pull-review-cli --mode localgit | node scripts/parse-output.js my-analysis.md');
console.log('');
console.log('  # Use default timestamped filename:');
console.log('  ai-pull-review-cli --mode localgit | node scripts/parse-output.js');
