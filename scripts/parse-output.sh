#!/bin/bash

# Minimal bash script to parse ai-pull-review output and save to file
# Usage: ai-pull-review-cli --mode localgit | ./parse-output.sh [output-file]

# Default output file with timestamp if not specified
OUTPUT_FILE="${1:-analysis-results-$(date +%Y%m%d-%H%M%S).md}"

# Read all input from stdin
input=$(cat)

# Extract content between markers
analysis_content=$(echo "$input" | sed -n '/=== Analysis Results ===/,/=======================/p' | sed '1d;$d')

# Trim leading/trailing whitespace
analysis_content=$(echo "$analysis_content" | sed '/^[[:space:]]*$/d')

# Check if we got any content
if [ -z "$analysis_content" ]; then
    echo "Error: No analysis results found in input" >&2
    echo "Expected format:" >&2
    echo "=== Analysis Results ===" >&2
    echo "[analysis content]" >&2
    echo "=======================" >&2
    exit 1
fi

# Ensure output directory exists
mkdir -p "$(dirname "$OUTPUT_FILE")"

# Write to file
echo "$analysis_content" > "$OUTPUT_FILE"

echo "✅ Analysis saved to: $OUTPUT_FILE"
echo "📊 $(echo "$analysis_content" | wc -c) characters, $(echo "$analysis_content" | wc -l) lines"
