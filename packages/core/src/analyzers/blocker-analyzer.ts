import type {
  PRFullData,
  BlockerMetrics,
  BlockerPeriod,
  BlockerType,
} from '../types/index.js';

export class BlockerAnalyzer {
  analyze(data: PRFullData): BlockerMetrics {
    const periods = this.identifyBlockerPeriods(data);

    const totalWaitingForReview = this.sumDuration(periods, 'waiting_for_review');
    const totalWaitingForAuthor = this.sumDuration(periods, 'waiting_for_author');
    const totalCITime = this.sumDuration(periods, 'ci_running');
    const totalConflictResolution = this.sumDuration(periods, 'merge_conflicts');

    const mainBottleneck = this.identifyMainBottleneck(periods);

    return {
      periods,
      totalWaitingForReview,
      totalWaitingForAuthor,
      totalCITime,
      totalConflictResolution,
      mainBottleneck,
    };
  }

  private identifyBlockerPeriods(data: PRFullData): BlockerPeriod[] {
    const periods: BlockerPeriod[] = [];
    const { pullRequest, timeline, reviews, commits, comments } = data;
    const author = pullRequest.user.login;

    // Sort all events chronologically
    const events = this.collectAllEvents(data);
    events.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());

    let currentState: 'waiting_for_review' | 'waiting_for_author' | 'working' | null = null;
    let stateStartTime: Date | null = null;

    // Start with waiting_for_review if PR wasn't draft
    if (!pullRequest.draft) {
      currentState = 'waiting_for_review';
      stateStartTime = new Date(pullRequest.created_at);
    }

    for (const event of events) {
      const newState = this.determineNewState(event, author, currentState);

      if (newState !== currentState && stateStartTime) {
        // Close current period
        if (currentState === 'waiting_for_review' || currentState === 'waiting_for_author') {
          const duration = event.timestamp.getTime() - stateStartTime.getTime();
          periods.push({
            type: currentState,
            startTime: stateStartTime.toISOString(),
            endTime: event.timestamp.toISOString(),
            duration,
            description: this.getBlockerDescription(currentState, duration),
          });
        }
      }

      if (newState !== currentState) {
        currentState = newState;
        stateStartTime = event.timestamp;
      }
    }

    // Close any open period at PR end
    const endTime = pullRequest.merged_at
      ? new Date(pullRequest.merged_at)
      : pullRequest.closed_at
        ? new Date(pullRequest.closed_at)
        : new Date();

    if (
      (currentState === 'waiting_for_review' || currentState === 'waiting_for_author') &&
      stateStartTime
    ) {
      const duration = endTime.getTime() - stateStartTime.getTime();
      periods.push({
        type: currentState,
        startTime: stateStartTime.toISOString(),
        endTime: endTime.toISOString(),
        duration,
        description: this.getBlockerDescription(currentState, duration),
      });
    }

    return periods;
  }

  private collectAllEvents(data: PRFullData): Array<{
    timestamp: Date;
    type: string;
    actor: string;
  }> {
    const { timeline, reviews, commits, comments, pullRequest } = data;
    const events: Array<{ timestamp: Date; type: string; actor: string }> = [];

    // Timeline events
    for (const event of timeline) {
      events.push({
        timestamp: new Date(event.created_at),
        type: event.event,
        actor: event.actor?.login ?? 'unknown',
      });
    }

    // Reviews
    for (const review of reviews) {
      if (review.state !== 'PENDING') {
        events.push({
          timestamp: new Date(review.submitted_at),
          type: `review_${review.state.toLowerCase()}`,
          actor: review.user.login,
        });
      }
    }

    // Commits
    for (const commit of commits) {
      events.push({
        timestamp: new Date(commit.commit.author.date),
        type: 'commit',
        actor: commit.author?.login ?? pullRequest.user.login,
      });
    }

    // Comments
    for (const comment of comments) {
      events.push({
        timestamp: new Date(comment.created_at),
        type: 'comment',
        actor: comment.user.login,
      });
    }

    return events;
  }

  private determineNewState(
    event: { type: string; actor: string },
    author: string,
    currentState: string | null
  ): 'waiting_for_review' | 'waiting_for_author' | 'working' | null {
    const isAuthor = event.actor === author;

    switch (event.type) {
      case 'ready_for_review':
        return 'waiting_for_review';

      case 'convert_to_draft':
        return 'working';

      case 'review_changes_requested':
        return 'waiting_for_author';

      case 'review_approved':
        return 'working'; // Ready to merge

      case 'review_commented':
        // Comment from reviewer puts ball back in author's court
        if (!isAuthor) {
          return 'waiting_for_author';
        }
        return currentState as 'waiting_for_review' | 'waiting_for_author' | 'working' | null;

      case 'commit':
        // Author pushed code, now waiting for review
        if (isAuthor) {
          return 'waiting_for_review';
        }
        return currentState as 'waiting_for_review' | 'waiting_for_author' | 'working' | null;

      case 'comment':
        // Comment changes who's waiting
        if (isAuthor) {
          return 'waiting_for_review';
        } else {
          return 'waiting_for_author';
        }

      default:
        return currentState as 'waiting_for_review' | 'waiting_for_author' | 'working' | null;
    }
  }

  private getBlockerDescription(type: BlockerType, duration: number): string {
    const hours = Math.round(duration / (1000 * 60 * 60));
    const days = Math.round(hours / 24);

    const timeStr = days > 0 ? `${days}d` : `${hours}h`;

    switch (type) {
      case 'waiting_for_review':
        return `Waiting for reviewer feedback for ${timeStr}`;
      case 'waiting_for_author':
        return `Waiting for author response for ${timeStr}`;
      case 'ci_running':
        return `CI/CD pipeline running for ${timeStr}`;
      case 'merge_conflicts':
        return `Merge conflicts unresolved for ${timeStr}`;
      case 'waiting_for_approval':
        return `Waiting for final approval for ${timeStr}`;
      default:
        return `Blocked for ${timeStr}`;
    }
  }

  private sumDuration(periods: BlockerPeriod[], type: BlockerType): number {
    return periods
      .filter(p => p.type === type)
      .reduce((sum, p) => sum + p.duration, 0);
  }

  private identifyMainBottleneck(periods: BlockerPeriod[]): BlockerType | null {
    if (periods.length === 0) {
      return null;
    }

    const durations: Record<BlockerType, number> = {
      waiting_for_review: 0,
      waiting_for_author: 0,
      ci_running: 0,
      merge_conflicts: 0,
      waiting_for_approval: 0,
    };

    for (const period of periods) {
      durations[period.type] += period.duration;
    }

    let maxDuration = 0;
    let mainBottleneck: BlockerType | null = null;

    for (const [type, duration] of Object.entries(durations)) {
      if (duration > maxDuration) {
        maxDuration = duration;
        mainBottleneck = type as BlockerType;
      }
    }

    return mainBottleneck;
  }
}
