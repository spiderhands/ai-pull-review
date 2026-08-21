#!/usr/bin/env node

/**
 * Script to parse ai-pull-review stdout output and save analysis results to a file
 *
 * Usage:
 *   node scripts/parse-output.js [output-file]
 *
 * If no output file is specified, it will use a timestamped filename in the current directory.
 * The script reads from stdin, so you can pipe the ai-pull-review output to it:
 *
 *   ai-pull-review-cli --mode localgit | node scripts/parse-output.js analysis-results.md
 */

const fs = require('fs');
const path = require('path');

function parseAnalysisOutput(stdout) {
  const lines = stdout.split('\n');

  // Find the start and end markers
  const startMarker = '=== Analysis Results ===';
  const endMarker = '=======================';

  let inAnalysisSection = false;
  const analysisLines = [];

  for (const line of lines) {
    if (line.trim() === startMarker) {
      inAnalysisSection = true;
      continue;
    }

    if (line.trim() === endMarker && inAnalysisSection) {
      inAnalysisSection = false;
      break;
    }

    if (inAnalysisSection) {
      analysisLines.push(line);
    }
  }

  // Remove leading/trailing empty lines
  while (analysisLines.length > 0 && analysisLines[0].trim() === '') {
    analysisLines.shift();
  }
  while (analysisLines.length > 0 && analysisLines[analysisLines.length - 1].trim() === '') {
    analysisLines.pop();
  }

  return analysisLines.join('\n');
}

function generateTimestampedFilename() {
  const now = new Date();
  const timestamp = now.toISOString().replace(/[:.]/g, '-').slice(0, -5); // Remove milliseconds and timezone
  return `analysis-results-${timestamp}.md`;
}

function main() {
  const outputFile = process.argv[2] || generateTimestampedFilename();

  // Read from stdin
  let inputData = '';
  process.stdin.setEncoding('utf8');

  process.stdin.on('data', (chunk) => {
    inputData += chunk;
  });

  process.stdin.on('end', () => {
    try {
      const analysisContent = parseAnalysisOutput(inputData);

      if (!analysisContent.trim()) {
        console.error(
          'Error: No analysis results found in the input. Make sure the output contains the expected format.',
        );
        console.error('Expected format:');
        console.error('=== Analysis Results ===');
        console.error('[analysis content]');
        console.error('=======================');
        process.exit(1);
      }

      // Ensure the output directory exists
      const outputDir = path.dirname(path.resolve(outputFile));
      if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
      }

      // Write the analysis to the file
      fs.writeFileSync(outputFile, analysisContent, 'utf8');

      console.log(`✅ Analysis results saved to: ${path.resolve(outputFile)}`);
      console.log(`📊 Content length: ${analysisContent.length} characters`);
      console.log(`📝 Lines: ${analysisContent.split('\n').length}`);
    } catch (error) {
      console.error('Error processing output:', error.message);
      process.exit(1);
    }
  });

  // Handle Ctrl+C gracefully
  process.on('SIGINT', () => {
    console.log('\nOperation cancelled.');
    process.exit(0);
  });
}

// If this script is run directly (not imported as a module)
if (require.main === module) {
  main();
}

module.exports = { parseAnalysisOutput };
