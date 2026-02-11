import * as core from '@actions/core';
import * as github from '@actions/github';
import {
  PRDataFetcher,
  MetricsCalculator,
  MarkdownReporter,
  formatBlockerType,
} from '@pr-analyzer/core';

async function run(): Promise<void> {
  try {
    // Get inputs
    const token = core.getInput('github-token', { required: true });
    const prNumberInput = core.getInput('pr-number');
    const postComment = core.getInput('post-comment') === 'true';
    const failThreshold = parseInt(core.getInput('fail-on-low-score'), 10);

    // Get context
    const { context } = github;
    const { owner, repo } = context.repo;

    // Determine PR number
    let prNumber: number;

    if (prNumberInput) {
      prNumber = parseInt(prNumberInput, 10);
    } else if (context.payload.pull_request) {
      prNumber = context.payload.pull_request.number;
    } else {
      throw new Error(
        'Could not determine PR number. Either provide pr-number input or run on a pull_request event.'
      );
    }

    core.info(`Analyzing PR #${prNumber} from ${owner}/${repo}...`);

    // Fetch and analyze PR data
    const fetcher = new PRDataFetcher(token);
    const data = await fetcher.fetchAll({ owner, repo, number: prNumber });

    const calculator = new MetricsCalculator();
    const result = calculator.analyze(data);

    // Generate report
    const reporter = new MarkdownReporter();
    const markdown = reporter.generate(result);

    // Set outputs
    core.setOutput('health-score', result.healthScore);
    core.setOutput('efficiency', result.efficiency);
    core.setOutput('total-lifetime', result.timing.totalLifetime);
    core.setOutput(
      'main-bottleneck',
      result.blockers.mainBottleneck
        ? formatBlockerType(result.blockers.mainBottleneck)
        : 'None'
    );
    core.setOutput('report-markdown', markdown);

    // Write job summary
    await core.summary
      .addHeading(`PR #${prNumber} Analysis`)
      .addRaw(markdown)
      .write();

    // Post comment if requested
    if (postComment) {
      core.info('Posting analysis comment to PR...');

      const octokit = github.getOctokit(token);

      // Check for existing comment to update
      const comments = await octokit.rest.issues.listComments({
        owner,
        repo,
        issue_number: prNumber,
      });

      const botComment = comments.data.find(
        (comment) =>
          comment.user?.type === 'Bot' &&
          comment.body?.includes('PR Life Analyzer')
      );

      const commentBody = `## PR Analysis Report\n\n${markdown}`;

      if (botComment) {
        await octokit.rest.issues.updateComment({
          owner,
          repo,
          comment_id: botComment.id,
          body: commentBody,
        });
        core.info('Updated existing analysis comment');
      } else {
        await octokit.rest.issues.createComment({
          owner,
          repo,
          issue_number: prNumber,
          body: commentBody,
        });
        core.info('Created new analysis comment');
      }
    }

    // Log summary
    core.info('');
    core.info('=== Analysis Summary ===');
    core.info(`Health Score: ${result.healthScore}/100`);
    core.info(`Efficiency: ${result.efficiency}%`);
    core.info(`Review Cycles: ${result.reviews.reviewCycles}`);
    core.info(
      `Main Bottleneck: ${
        result.blockers.mainBottleneck
          ? formatBlockerType(result.blockers.mainBottleneck)
          : 'None'
      }`
    );

    // Fail if below threshold
    if (failThreshold > 0 && result.healthScore < failThreshold) {
      core.setFailed(
        `PR health score (${result.healthScore}) is below threshold (${failThreshold})`
      );
    }
  } catch (error) {
    if (error instanceof Error) {
      core.setFailed(error.message);
    } else {
      core.setFailed('An unexpected error occurred');
    }
  }
}

run();
