# Ultra-compact bash one-liner for CI/CD (embed directly in .yml)
# Usage in CI: ai-pull-review-cli --mode localgit | bash -c "input=\$(cat); content=\$(echo \"\$input\" | sed -n '/=== Analysis Results ===/,/=======================/p' | sed '1d;\$d' | sed '/^[[:space:]]*$/d'); [ -z \"\$content\" ] && echo 'No analysis found' >&2 && exit 1; echo \"\$content\" > analysis-results.md; echo \"✅ Saved to analysis-results.md\""

#!/bin/bash
# For testing the one-liner concept
input=$(cat)
content=$(echo "$input" | sed -n '/=== Analysis Results ===/,/=======================/p' | sed '1d;$d' | sed '/^[[:space:]]*$/d')
[ -z "$content" ] && echo 'No analysis found' >&2 && exit 1
echo "$content" > analysis-results.md
echo "✅ Saved to analysis-results.md"
