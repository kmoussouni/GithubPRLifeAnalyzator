import type { PRAnalysisResult } from '../types/index.js';
import {
  formatDuration,
  formatBlockerType,
  getHealthScoreEmoji,
  getHealthScoreLabel,
} from './utils.js';

// ANSI color codes
const colors = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
};

export class TerminalReporter {
  private useColors: boolean;

  constructor(useColors = true) {
    this.useColors = useColors;
  }

  generate(result: PRAnalysisResult): string {
    const lines: string[] = [];

    lines.push(this.header(result));
    lines.push('');
    lines.push(this.summary(result));
    lines.push('');
    lines.push(this.stateTiming(result));
    lines.push('');
    lines.push(this.reviewMetrics(result));
    lines.push('');
    lines.push(this.activityMetrics(result));
    lines.push('');
    lines.push(this.blockerMetrics(result));

    if (result.reviews.reviewers.length > 0) {
      lines.push('');
      lines.push(this.reviewerStats(result));
    }

    lines.push('');
    lines.push(this.timeline(result));

    lines.push('');
    lines.push(this.footer());

    return lines.join('\n');
  }

  private c(color: keyof typeof colors, text: string): string {
    if (!this.useColors) {
      return text;
    }
    return `${colors[color]}${text}${colors.reset}`;
  }

  private header(result: PRAnalysisResult): string {
    const line = '═'.repeat(62);
    const title = `  PR #${result.pr.number} Analysis Report`;

    return [
      this.c('cyan', line),
      this.c('bold', title),
      this.c('dim', `  ${result.pr.title.substring(0, 56)}`),
      this.c('cyan', line),
    ].join('\n');
  }

  private summary(result: PRAnalysisResult): string {
    const emoji = getHealthScoreEmoji(result.healthScore);
    const label = getHealthScoreLabel(result.healthScore);
    const bottleneck = result.blockers.mainBottleneck
      ? formatBlockerType(result.blockers.mainBottleneck)
      : 'None';

    return [
      this.c('bold', '📊 Summary'),
      this.c('dim', '─'.repeat(40)),
      `  ${emoji} Health Score: ${this.c('bold', `${result.healthScore}/100`)} (${label})`,
      `  ⏱️  Total Lifetime: ${this.c('cyan', formatDuration(result.timing.totalLifetime))}`,
      `  ⚡ Efficiency: ${this.c('cyan', `${result.efficiency}%`)}`,
      `  🔄 Review Cycles: ${this.c('cyan', String(result.reviews.reviewCycles))}`,
      `  🚧 Main Bottleneck: ${this.c('yellow', bottleneck)}`,
    ].join('\n');
  }

  private stateTiming(result: PRAnalysisResult): string {
    const { timing } = result;

    return [
      this.c('bold', '⏰ State Timing'),
      this.c('dim', '─'.repeat(40)),
      `  Draft → Ready:        ${this.formatTimingValue(timing.draftToReady)}`,
      `  Ready → First Review: ${this.formatTimingValue(timing.readyToFirstReview)}`,
      `  Review → Approved:    ${this.formatTimingValue(timing.reviewToApproved)}`,
      `  Approved → Merged:    ${this.formatTimingValue(timing.approvedToMerged)}`,
    ].join('\n');
  }

  private formatTimingValue(value: number | null): string {
    if (value === null) {
      return this.c('dim', 'N/A');
    }

    const formatted = formatDuration(value);
    const hours = value / (1000 * 60 * 60);

    if (hours > 24) {
      return this.c('red', formatted);
    } else if (hours > 8) {
      return this.c('yellow', formatted);
    }
    return this.c('green', formatted);
  }

  private reviewMetrics(result: PRAnalysisResult): string {
    const { reviews } = result;

    return [
      this.c('bold', '👀 Review Metrics'),
      this.c('dim', '─'.repeat(40)),
      `  Total Reviews: ${this.c('cyan', String(reviews.totalReviews))}`,
      `  Approvals: ${this.c('green', String(reviews.approvals))}`,
      `  Changes Requested: ${this.c('yellow', String(reviews.changesRequested))}`,
      `  Comments: ${this.c('cyan', String(reviews.comments))}`,
      `  Time to First Comment: ${this.formatTimingValue(reviews.timeToFirstComment)}`,
      `  Avg Time Between Reviews: ${this.formatTimingValue(reviews.averageTimeBetweenReviews)}`,
    ].join('\n');
  }

  private activityMetrics(result: PRAnalysisResult): string {
    const { activity } = result;

    return [
      this.c('bold', '💻 Activity Metrics'),
      this.c('dim', '─'.repeat(40)),
      `  Total Commits: ${this.c('cyan', String(activity.totalCommits))}`,
      `  Commits Before Review: ${this.c('cyan', String(activity.commitsBeforeFirstReview))}`,
      `  Commits After Review: ${this.c('cyan', String(activity.commitsAfterFirstReview))}`,
      `  Avg Time Between Commits: ${this.formatTimingValue(activity.averageTimeBetweenCommits)}`,
      `  Avg Author Response Time: ${this.formatTimingValue(activity.averageAuthorResponseTime)}`,
    ].join('\n');
  }

  private blockerMetrics(result: PRAnalysisResult): string {
    const { blockers } = result;

    return [
      this.c('bold', '🚧 Blocker Analysis'),
      this.c('dim', '─'.repeat(40)),
      `  Waiting for Review: ${this.formatTimingValue(blockers.totalWaitingForReview)}`,
      `  Waiting for Author: ${this.formatTimingValue(blockers.totalWaitingForAuthor)}`,
      `  CI/CD Time: ${this.formatTimingValue(blockers.totalCITime || null)}`,
      `  Conflict Resolution: ${this.formatTimingValue(blockers.totalConflictResolution || null)}`,
    ].join('\n');
  }

  private reviewerStats(result: PRAnalysisResult): string {
    const { reviewers } = result.reviews;

    const lines = [
      this.c('bold', '👥 Reviewer Stats'),
      this.c('dim', '─'.repeat(40)),
    ];

    for (const reviewer of reviewers.slice(0, 5)) {
      const status = reviewer.approvals > 0
        ? this.c('green', '✓')
        : reviewer.changesRequested > 0
          ? this.c('yellow', '!')
          : this.c('dim', '○');

      lines.push(
        `  ${status} ${reviewer.login}: ${reviewer.reviewCount} review(s), ` +
        `${reviewer.approvals} approval(s), ${reviewer.changesRequested} change request(s)`
      );
    }

    return lines.join('\n');
  }

  private timeline(result: PRAnalysisResult): string {
    const { timelineEvents } = result;
    const lines: string[] = [
      this.c('bold', '📅 Timeline'),
      this.c('dim', '─'.repeat(62)),
    ];

    for (let i = 0; i < timelineEvents.length; i++) {
      const event = timelineEvents[i];
      const isLast = i === timelineEvents.length - 1;
      const connector = isLast ? '└' : '├';
      const line = isLast ? ' ' : '│';

      // Format timestamp
      const date = new Date(event.timestamp);
      const dateStr = date.toLocaleDateString('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      });

      // Icon and color based on type
      const { icon, color } = this.getEventStyle(event.type);

      // Main event line
      lines.push(
        `  ${this.c('dim', connector)}─${icon} ${this.c(color, dateStr)} ` +
        `${this.c('cyan', event.actor.padEnd(15))} ${event.description}`
      );

      // Show body/comment if present (truncated)
      if (event.body) {
        const bodyPreview = event.body.replace(/\n/g, ' ').substring(0, 50);
        lines.push(
          `  ${this.c('dim', line)}   ${this.c('dim', `"${bodyPreview}${event.body.length > 50 ? '...' : ''}"`)}`
        );
      }
    }

    return lines.join('\n');
  }

  private getEventStyle(type: string): { icon: string; color: keyof typeof colors } {
    const styles: Record<string, { icon: string; color: keyof typeof colors }> = {
      created: { icon: '🆕', color: 'cyan' },
      ready_for_review: { icon: '👀', color: 'blue' },
      commit: { icon: '📝', color: 'white' },
      comment: { icon: '💬', color: 'yellow' },
      review: { icon: '🔍', color: 'magenta' },
      approved: { icon: '✅', color: 'green' },
      changes_requested: { icon: '🔄', color: 'yellow' },
      merged: { icon: '🎉', color: 'green' },
      closed: { icon: '🚫', color: 'red' },
    };

    return styles[type] ?? { icon: '○', color: 'dim' };
  }

  private footer(): string {
    return this.c('dim', '─'.repeat(62) + '\n  Generated by PR Life Analyzer');
  }
}
