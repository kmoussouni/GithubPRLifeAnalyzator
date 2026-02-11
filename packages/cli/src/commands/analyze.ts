import { writeFileSync } from 'fs';
import {
  PRDataFetcher,
  MetricsCalculator,
  TerminalReporter,
  MarkdownReporter,
  JsonReporter,
} from '@pr-analyzer/core';

interface AnalyzeOptions {
  format: 'terminal' | 'markdown' | 'json';
  token?: string;
  quiet?: boolean;
  output?: boolean;
}

function generateFilename(prNumber: number, extension: string): string {
  const now = new Date();
  const date = now.toISOString().split('T')[0]; // YYYY-MM-DD
  const time = now.toTimeString().split(' ')[0].replace(/:/g, '-'); // HH-MM-SS
  return `pr-${prNumber}_${date}_${time}.${extension}`;
}

export async function analyzeCommand(
  prUrl: string,
  options: AnalyzeOptions
): Promise<void> {
  const token = options.token || process.env.GITHUB_TOKEN;
  const log = options.quiet ? () => {} : (msg: string) => console.error(msg);

  if (!token) {
    console.error('Error: GitHub token is required.');
    console.error('Provide it via --token option or GITHUB_TOKEN environment variable.');
    process.exit(1);
  }

  try {
    // Parse PR URL
    const prRef = PRDataFetcher.parsePRUrl(prUrl);

    log(`Analyzing PR #${prRef.number} from ${prRef.owner}/${prRef.repo}...`);

    // Fetch data
    const fetcher = new PRDataFetcher(token);
    const data = await fetcher.fetchAll(prRef);

    // Analyze
    const calculator = new MetricsCalculator();
    const result = calculator.analyze(data);

    // Generate terminal report
    const terminalOutput = new TerminalReporter().generate(result);
    console.log(terminalOutput);

    // Save markdown file if --output is set
    if (options.output) {
      const markdownOutput = new MarkdownReporter().generate(result);
      const filename = generateFilename(prRef.number, 'md');
      writeFileSync(filename, markdownOutput, 'utf-8');
      log(`\nReport saved to ${filename}`);
    }

    // Also output in requested format if different from terminal
    if (options.format === 'markdown') {
      console.log('\n--- Markdown Output ---\n');
      console.log(new MarkdownReporter().generate(result));
    } else if (options.format === 'json') {
      console.log('\n--- JSON Output ---\n');
      console.log(new JsonReporter().generate(result));
    }
  } catch (error) {
    if (error instanceof Error) {
      console.error(`Error: ${error.message}`);
    } else {
      console.error('An unexpected error occurred');
    }
    process.exit(1);
  }
}
