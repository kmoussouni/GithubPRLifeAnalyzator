# GitHub PR Life Analyzer

Analyze GitHub Pull Request lifecycles to identify bottlenecks and improve delivery processes.

## Features

- **Comprehensive Analysis**: Track PR state transitions, review metrics, activity patterns, and blockers
- **Health Score**: Get a 0-100 score indicating PR health based on multiple factors
- **Multiple Output Formats**: Terminal (colored), Markdown (with Mermaid diagrams), JSON
- **CLI Tool**: Analyze individual PRs or batch analyze multiple PRs
- **GitHub Action**: Automatic analysis with PR comments and job summaries

## Installation

### CLI

```bash
# Using npx (recommended)
npx pr-analyzer analyze https://github.com/owner/repo/pull/123

# Or install globally
npm install -g pr-analyzer
pr-analyzer analyze https://github.com/owner/repo/pull/123
```

### GitHub Action

```yaml
name: PR Analysis
on:
  pull_request:
    types: [closed]

jobs:
  analyze:
    runs-on: ubuntu-latest
    steps:
      - uses: your-org/pr-life-analyzer@v1
        with:
          github-token: ${{ secrets.GITHUB_TOKEN }}
          post-comment: true
```

## CLI Usage

### Analyze a Single PR

```bash
# Basic usage (requires GITHUB_TOKEN env var)
pr-analyzer analyze https://github.com/owner/repo/pull/123

# With explicit token
pr-analyzer analyze https://github.com/owner/repo/pull/123 --token ghp_xxxxx

# Output as Markdown
pr-analyzer analyze https://github.com/owner/repo/pull/123 --format markdown

# Output as JSON
pr-analyzer analyze https://github.com/owner/repo/pull/123 --format json
```

### Batch Analyze PRs

```bash
# Analyze last 10 merged PRs
pr-analyzer batch owner/repo --state merged --limit 10

# Analyze open PRs
pr-analyzer batch owner/repo --state open --limit 5

# Output as Markdown
pr-analyzer batch owner/repo --format markdown
```

## GitHub Action Inputs

| Input | Description | Required | Default |
|-------|-------------|----------|---------|
| `github-token` | GitHub token for API access | Yes | `${{ github.token }}` |
| `pr-number` | PR number to analyze | No | Current PR |
| `post-comment` | Post analysis as PR comment | No | `true` |
| `fail-on-low-score` | Fail if score below threshold | No | `0` |

## GitHub Action Outputs

| Output | Description |
|--------|-------------|
| `health-score` | Health score (0-100) |
| `efficiency` | Efficiency percentage |
| `total-lifetime` | Total PR lifetime in ms |
| `main-bottleneck` | Primary bottleneck identified |
| `report-markdown` | Full report in Markdown |

## Metrics Analyzed

### State Timing
- Draft → Ready for Review
- Ready → First Review
- Review → Approved
- Approved → Merged

### Review Metrics
- Total reviews, approvals, change requests
- Time to first comment
- Average time between reviews
- Review cycles count
- Per-reviewer statistics

### Activity Metrics
- Total commits
- Commits before/after first review
- Average time between commits
- Author response times

### Blocker Analysis
- Time waiting for review
- Time waiting for author
- CI/CD time
- Conflict resolution time
- Main bottleneck identification

## Example Output

### Terminal

```
══════════════════════════════════════════════════════════════
  PR #123 Analysis Report
  Add user authentication feature
══════════════════════════════════════════════════════════════

📊 Summary
────────────────────────────────────────
  🟢 Health Score: 85/100 (Excellent)
  ⏱️  Total Lifetime: 2d 4h
  ⚡ Efficiency: 72%
  🔄 Review Cycles: 2
  🚧 Main Bottleneck: Waiting for Review

⏰ State Timing
────────────────────────────────────────
  Draft → Ready:        1h 30m
  Ready → First Review: 4h 15m
  Review → Approved:    1d 2h
  Approved → Merged:    45m
```

## Development

### Setup

```bash
# Clone and install
git clone https://github.com/your-org/pr-life-analyzer
cd pr-life-analyzer
npm install

# Build all packages
npm run build

# Run tests
npm test
```

### Project Structure

```
├── packages/
│   ├── core/           # Shared library
│   │   ├── api/        # GitHub API client
│   │   ├── analyzers/  # State, Review, Activity, Blocker analyzers
│   │   ├── metrics/    # Metrics calculator
│   │   └── reporters/  # Terminal, Markdown, JSON reporters
│   ├── cli/            # Command-line tool
│   └── action/         # GitHub Action
```

## License

MIT
