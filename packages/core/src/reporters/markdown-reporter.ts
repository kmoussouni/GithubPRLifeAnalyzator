import type { PRAnalysisResult } from '../types/index.js';
import {
  formatDuration,
  formatBlockerType,
  getHealthScoreEmoji,
  getHealthScoreLabel,
} from './utils.js';

export class MarkdownReporter {
  generate(result: PRAnalysisResult): string {
    const sections: string[] = [];

    sections.push(this.header(result));
    sections.push(this.summary(result));
    sections.push(this.timeline(result));
    sections.push(this.detailedTimeline(result));
    sections.push(this.stateTiming(result));
    sections.push(this.reviewMetrics(result));
    sections.push(this.activityMetrics(result));
    sections.push(this.blockerMetrics(result));

    if (result.reviews.reviewers.length > 0) {
      sections.push(this.reviewerStats(result));
    }

    sections.push(this.footer());

    return sections.join('\n\n');
  }

  private header(result: PRAnalysisResult): string {
    return `# PR #${result.pr.number} Analysis Report

**${result.pr.title}**

| Property | Value |
|----------|-------|
| Author | @${result.pr.author} |
| State | ${result.pr.state} |
| URL | ${result.pr.url} |`;
  }

  private summary(result: PRAnalysisResult): string {
    const emoji = getHealthScoreEmoji(result.healthScore);
    const label = getHealthScoreLabel(result.healthScore);
    const bottleneck = result.blockers.mainBottleneck
      ? formatBlockerType(result.blockers.mainBottleneck)
      : 'None';

    return `## Summary

| Metric | Value |
|--------|-------|
| ${emoji} Health Score | **${result.healthScore}/100** (${label}) |
| Total Lifetime | ${formatDuration(result.timing.totalLifetime)} |
| Efficiency | ${result.efficiency}% |
| Review Cycles | ${result.reviews.reviewCycles} |
| Main Bottleneck | ${bottleneck} |`;
  }

  private timeline(result: PRAnalysisResult): string {
    const { stateTransitions, timing } = result;

    if (stateTransitions.length < 2) {
      return '';
    }

    const mermaidLines = [
      '## Timeline',
      '',
      '```mermaid',
      'gantt',
      '    title PR Lifecycle',
      '    dateFormat YYYY-MM-DD HH:mm',
      '    axisFormat %m/%d %H:%M',
    ];

    // Group by sections
    const sections: Record<string, Array<{ task: string; start: string; end: string }>> = {
      'Development': [],
      'Review': [],
      'Completion': [],
    };

    for (let i = 0; i < stateTransitions.length - 1; i++) {
      const current = stateTransitions[i];
      const next = stateTransitions[i + 1];
      const start = new Date(current.timestamp);
      const end = new Date(next.timestamp);

      const section = this.getTimelineSection(current.to);
      const taskName = this.getStateName(current.to);

      sections[section].push({
        task: taskName,
        start: this.formatMermaidDate(start),
        end: this.formatMermaidDate(end),
      });
    }

    for (const [sectionName, tasks] of Object.entries(sections)) {
      if (tasks.length === 0) continue;

      mermaidLines.push(`    section ${sectionName}`);
      for (const task of tasks) {
        mermaidLines.push(`    ${task.task} :${task.start}, ${task.end}`);
      }
    }

    mermaidLines.push('```');

    return mermaidLines.join('\n');
  }

  private getTimelineSection(state: string): string {
    switch (state) {
      case 'draft':
      case 'ready':
        return 'Development';
      case 'review':
      case 'changes_requested':
      case 'approved':
        return 'Review';
      case 'merged':
      case 'closed':
        return 'Completion';
      default:
        return 'Development';
    }
  }

  private getStateName(state: string): string {
    const names: Record<string, string> = {
      draft: 'Draft',
      ready: 'Ready for Review',
      review: 'In Review',
      changes_requested: 'Changes Requested',
      approved: 'Approved',
      merged: 'Merged',
      closed: 'Closed',
    };
    return names[state] ?? state;
  }

  private formatMermaidDate(date: Date): string {
    return date.toISOString().slice(0, 16).replace('T', ' ');
  }

  private detailedTimeline(result: PRAnalysisResult): string {
    const { timelineEvents } = result;

    if (!timelineEvents || timelineEvents.length === 0) {
      return '';
    }

    const lines = ['## Detailed Timeline', ''];

    for (const event of timelineEvents) {
      const date = new Date(event.timestamp);
      const dateStr = date.toLocaleDateString('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });

      const icon = this.getEventIcon(event.type);
      lines.push(`- ${icon} **${dateStr}** — **@${event.actor}**: ${event.description}`);

      if (event.body) {
        const bodyPreview = event.body.replace(/\n/g, ' ').substring(0, 80);
        lines.push(`  > ${bodyPreview}${event.body.length > 80 ? '...' : ''}`);
      }
    }

    return lines.join('\n');
  }

  private getEventIcon(type: string): string {
    const icons: Record<string, string> = {
      created: '🆕',
      ready_for_review: '👀',
      commit: '📝',
      comment: '💬',
      review: '🔍',
      approved: '✅',
      changes_requested: '🔄',
      merged: '🎉',
      closed: '🚫',
    };
    return icons[type] ?? '○';
  }

  private stateTiming(result: PRAnalysisResult): string {
    const { timing } = result;

    return `## State Timing

| Transition | Duration |
|------------|----------|
| Draft → Ready | ${this.formatWithIndicator(timing.draftToReady)} |
| Ready → First Review | ${this.formatWithIndicator(timing.readyToFirstReview)} |
| Review → Approved | ${this.formatWithIndicator(timing.reviewToApproved)} |
| Approved → Merged | ${this.formatWithIndicator(timing.approvedToMerged)} |`;
  }

  private formatWithIndicator(value: number | null): string {
    if (value === null) {
      return 'N/A';
    }

    const formatted = formatDuration(value);
    const hours = value / (1000 * 60 * 60);

    if (hours > 24) {
      return `🔴 ${formatted}`;
    } else if (hours > 8) {
      return `🟡 ${formatted}`;
    }
    return `🟢 ${formatted}`;
  }

  private reviewMetrics(result: PRAnalysisResult): string {
    const { reviews } = result;

    return `## Review Metrics

| Metric | Value |
|--------|-------|
| Total Reviews | ${reviews.totalReviews} |
| Approvals | ${reviews.approvals} |
| Changes Requested | ${reviews.changesRequested} |
| Comments | ${reviews.comments} |
| Time to First Comment | ${this.formatWithIndicator(reviews.timeToFirstComment)} |
| Avg Time Between Reviews | ${formatDuration(reviews.averageTimeBetweenReviews)} |`;
  }

  private activityMetrics(result: PRAnalysisResult): string {
    const { activity } = result;

    return `## Activity Metrics

| Metric | Value |
|--------|-------|
| Total Commits | ${activity.totalCommits} |
| Commits Before Review | ${activity.commitsBeforeFirstReview} |
| Commits After Review | ${activity.commitsAfterFirstReview} |
| Avg Time Between Commits | ${formatDuration(activity.averageTimeBetweenCommits)} |
| Avg Author Response Time | ${formatDuration(activity.averageAuthorResponseTime)} |`;
  }

  private blockerMetrics(result: PRAnalysisResult): string {
    const { blockers, timing } = result;

    const reviewPct = timing.totalLifetime > 0
      ? Math.round((blockers.totalWaitingForReview / timing.totalLifetime) * 100)
      : 0;
    const authorPct = timing.totalLifetime > 0
      ? Math.round((blockers.totalWaitingForAuthor / timing.totalLifetime) * 100)
      : 0;

    return `## Blocker Analysis

| Blocker Type | Duration | % of Total |
|--------------|----------|------------|
| Waiting for Review | ${formatDuration(blockers.totalWaitingForReview)} | ${reviewPct}% |
| Waiting for Author | ${formatDuration(blockers.totalWaitingForAuthor)} | ${authorPct}% |
| CI/CD Time | ${formatDuration(blockers.totalCITime || null)} | - |
| Conflict Resolution | ${formatDuration(blockers.totalConflictResolution || null)} | - |`;
  }

  private reviewerStats(result: PRAnalysisResult): string {
    const { reviewers } = result.reviews;

    const rows = reviewers.slice(0, 10).map(r => {
      const status = r.approvals > 0 ? '✅' : r.changesRequested > 0 ? '⚠️' : '💬';
      return `| ${status} @${r.login} | ${r.reviewCount} | ${r.approvals} | ${r.changesRequested} | ${r.comments} |`;
    });

    return `## Reviewer Stats

| Reviewer | Reviews | Approvals | Changes Requested | Comments |
|----------|---------|-----------|-------------------|----------|
${rows.join('\n')}`;
  }

  private footer(): string {
    return `---

*Generated by [PR Life Analyzer](https://github.com/your-org/pr-life-analyzer)*`;
  }
}
