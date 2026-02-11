#!/usr/bin/env node

import { Command } from 'commander';
import { analyzeCommand } from './commands/analyze.js';
import { batchCommand } from './commands/batch.js';

const program = new Command();

program
  .name('pr-analyzer')
  .description('Analyze GitHub PR lifecycle to identify bottlenecks and improve delivery')
  .version('1.0.0');

program
  .command('analyze <pr-url>')
  .description('Analyze a single PR')
  .option('-f, --format <format>', 'Output format: terminal, markdown, json', 'terminal')
  .option('-t, --token <token>', 'GitHub token (or set GITHUB_TOKEN env var)')
  .option('-q, --quiet', 'Suppress progress messages, only output the report')
  .option('-o, --output', 'Save report as markdown file (pr-{number}_{date}_{time}.md)')
  .action(async (prUrl: string, options: { format: string; token?: string; quiet?: boolean; output?: boolean }) => {
    await analyzeCommand(prUrl, {
      format: options.format as 'terminal' | 'markdown' | 'json',
      token: options.token,
      quiet: options.quiet,
      output: options.output,
    });
  });

program
  .command('batch <repo>')
  .description('Analyze multiple PRs from a repository')
  .option('-s, --state <state>', 'PR state: open, closed, merged, all', 'merged')
  .option('-l, --limit <number>', 'Number of PRs to analyze', '10')
  .option('-f, --format <format>', 'Output format: terminal, markdown, json', 'terminal')
  .option('-t, --token <token>', 'GitHub token (or set GITHUB_TOKEN env var)')
  .option('-q, --quiet', 'Suppress progress messages, only output the report')
  .action(async (repo: string, options: { state: string; limit: string; format: string; token?: string; quiet?: boolean }) => {
    await batchCommand(repo, {
      state: options.state as 'open' | 'closed' | 'merged' | 'all',
      limit: parseInt(options.limit, 10),
      format: options.format as 'terminal' | 'markdown' | 'json',
      token: options.token,
      quiet: options.quiet,
    });
  });

program.parse();
