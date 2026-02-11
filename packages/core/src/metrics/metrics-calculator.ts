import { StateAnalyzer } from '../analyzers/state-analyzer.js';
import { ReviewAnalyzer } from '../analyzers/review-analyzer.js';
import { ActivityAnalyzer } from '../analyzers/activity-analyzer.js';
import { BlockerAnalyzer } from '../analyzers/blocker-analyzer.js';
import type { PRFullData, PRAnalysisResult, TimelineEventDisplay } from '../types/index.js';

export class MetricsCalculator {
  private stateAnalyzer: StateAnalyzer;
  private reviewAnalyzer: ReviewAnalyzer;
  private activityAnalyzer: ActivityAnalyzer;
  private blockerAnalyzer: BlockerAnalyzer;

  constructor() {
    this.stateAnalyzer = new StateAnalyzer();
    this.reviewAnalyzer = new ReviewAnalyzer();
    this.activityAnalyzer = new ActivityAnalyzer();
    this.blockerAnalyzer = new BlockerAnalyzer();
  }

  analyze(data: PRFullData): PRAnalysisResult {
    const { transitions, timing } = this.stateAnalyzer.analyze(data);
    const reviews = this.reviewAnalyzer.analyze(data);
    const activity = this.activityAnalyzer.analyze(data);
    const blockers = this.blockerAnalyzer.analyze(data);
    const timelineEvents = this.buildTimelineEvents(data);

    const healthScore = this.calculateHealthScore(timing, reviews, blockers);
    const efficiency = this.calculateEfficiency(timing, blockers);

    return {
      pr: {
        number: data.pullRequest.number,
        title: data.pullRequest.title,
        url: data.pullRequest.html_url,
        author: data.pullRequest.user.login,
        state: data.pullRequest.merged_at ? 'merged' : data.pullRequest.state,
      },
      timing,
      reviews,
      activity,
      blockers,
      stateTransitions: transitions,
      timelineEvents,
      healthScore,
      efficiency,
    };
  }

  private buildTimelineEvents(data: PRFullData): TimelineEventDisplay[] {
    const events: TimelineEventDisplay[] = [];
    const { pullRequest, reviews, comments, commits, timeline } = data;

    // PR created
    events.push({
      timestamp: pullRequest.created_at,
      type: 'created',
      actor: pullRequest.user.login,
      description: 'PR created',
    });

    // Ready for review from timeline
    for (const event of timeline) {
      if (event.event === 'ready_for_review') {
        events.push({
          timestamp: event.created_at,
          type: 'ready_for_review',
          actor: event.actor?.login ?? pullRequest.user.login,
          description: 'Marked ready for review',
        });
      }
    }

    // Commits
    for (const commit of commits) {
      events.push({
        timestamp: commit.commit.author.date,
        type: 'commit',
        actor: commit.author?.login ?? commit.commit.author.name,
        description: commit.commit.message.split('\n')[0].substring(0, 60),
      });
    }

    // Reviews
    for (const review of reviews) {
      if (review.state === 'PENDING') continue;

      let type: TimelineEventDisplay['type'] = 'review';
      let description = 'Reviewed';

      if (review.state === 'APPROVED') {
        type = 'approved';
        description = 'Approved';
      } else if (review.state === 'CHANGES_REQUESTED') {
        type = 'changes_requested';
        description = 'Requested changes';
      } else if (review.state === 'COMMENTED') {
        description = 'Commented';
      }

      events.push({
        timestamp: review.submitted_at,
        type,
        actor: review.user.login,
        description,
        body: review.body?.substring(0, 100) || undefined,
      });
    }

    // Comments
    for (const comment of comments) {
      events.push({
        timestamp: comment.created_at,
        type: 'comment',
        actor: comment.user.login,
        description: comment.path ? `Comment on ${comment.path}` : 'Comment',
        body: comment.body.substring(0, 100),
      });
    }

    // Merged/Closed
    if (pullRequest.merged_at) {
      events.push({
        timestamp: pullRequest.merged_at,
        type: 'merged',
        actor: pullRequest.user.login,
        description: 'PR merged',
      });
    } else if (pullRequest.closed_at) {
      events.push({
        timestamp: pullRequest.closed_at,
        type: 'closed',
        actor: pullRequest.user.login,
        description: 'PR closed',
      });
    }

    // Sort by timestamp
    return events.sort(
      (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );
  }

  private calculateHealthScore(
    timing: PRAnalysisResult['timing'],
    reviews: PRAnalysisResult['reviews'],
    blockers: PRAnalysisResult['blockers']
  ): number {
    let score = 100;

    // Penalize long total lifetime (target: < 2 days)
    const lifetimeDays = timing.totalLifetime / (1000 * 60 * 60 * 24);
    if (lifetimeDays > 7) {
      score -= 30;
    } else if (lifetimeDays > 3) {
      score -= 15;
    } else if (lifetimeDays > 2) {
      score -= 5;
    }

    // Penalize slow first review (target: < 4 hours)
    if (timing.readyToFirstReview !== null) {
      const hoursToFirstReview = timing.readyToFirstReview / (1000 * 60 * 60);
      if (hoursToFirstReview > 24) {
        score -= 20;
      } else if (hoursToFirstReview > 8) {
        score -= 10;
      } else if (hoursToFirstReview > 4) {
        score -= 5;
      }
    }

    // Penalize many review cycles (target: <= 2)
    if (reviews.reviewCycles > 4) {
      score -= 15;
    } else if (reviews.reviewCycles > 3) {
      score -= 10;
    } else if (reviews.reviewCycles > 2) {
      score -= 5;
    }

    // Penalize many changes requested
    if (reviews.changesRequested > 3) {
      score -= 10;
    } else if (reviews.changesRequested > 1) {
      score -= 5;
    }

    // Penalize long wait times
    const totalWaitTime = blockers.totalWaitingForReview + blockers.totalWaitingForAuthor;
    const waitPercentage = totalWaitTime / timing.totalLifetime;
    if (waitPercentage > 0.8) {
      score -= 15;
    } else if (waitPercentage > 0.6) {
      score -= 10;
    } else if (waitPercentage > 0.4) {
      score -= 5;
    }

    // Bonus for having approvals
    if (reviews.approvals > 0) {
      score += 5;
    }

    return Math.max(0, Math.min(100, score));
  }

  private calculateEfficiency(
    timing: PRAnalysisResult['timing'],
    blockers: PRAnalysisResult['blockers']
  ): number {
    if (timing.totalLifetime === 0) {
      return 100;
    }

    const totalBlockedTime =
      blockers.totalWaitingForReview +
      blockers.totalWaitingForAuthor +
      blockers.totalCITime +
      blockers.totalConflictResolution;

    const activeTime = timing.totalLifetime - totalBlockedTime;
    const efficiency = (activeTime / timing.totalLifetime) * 100;

    return Math.max(0, Math.min(100, Math.round(efficiency)));
  }
}
