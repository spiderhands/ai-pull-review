# Output Parser Scripts

This directory contains scripts for parsing and saving ai-pull-review analysis results.

## parse-output.js

A Node.js script that parses the stdout output from ai-pull-review and extracts the analysis results, saving them to a file.

### Features

- **Automatic Parsing**: Detects the analysis results section between `=== Analysis Results ===` and `=======================` markers
- **Flexible Output**: Save to a specific file or use an automatically generated timestamped filename
- **Clean Extraction**: Removes header/footer markers and trims whitespace
- **Error Handling**: Provides clear error messages if the expected format is not found

### Usage

#### Basic Usage (timestamped file)

```bash
ai-pull-review-cli --mode localgit | node scripts/parse-output.js
```

#### Save to Specific File

```bash
ai-pull-review-cli --mode localgit | node scripts/parse-output.js analysis-results.md
```

#### Save to Directory

```bash
ai-pull-review-cli --mode localgit | node scripts/parse-output.js ./results/pr-analysis.md
```

### Output Format

The script expects input in this format:

```
=== Analysis Results ===
[Your analysis content here]
=======================
```

And extracts just the analysis content, saving it as clean markdown.

### Testing

Run the test script to verify functionality:

```bash
node scripts/test-parser.js
```

This will test the parser with sample data and show usage examples.

### Integration with CI/CD

You can integrate this with your CI/CD pipeline:

```yaml
# Example GitHub Actions step
- name: Run AI Code Review
  run: |
    ai-pull-review-cli --mode localgit | node scripts/parse-output.js

- name: Upload Analysis Results
  uses: actions/upload-artifact@v3
  with:
    name: ai-analysis-results
    path: analysis-results-*.md
```
