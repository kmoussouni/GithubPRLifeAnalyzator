import type {
  PRFullData,
  PRState,
  StateTransition,
  TimingMetrics,
} from '../types/index.js';

export class StateAnalyzer {
  analyze(data: PRFullData): {
    transitions: StateTransition[];
    timing: TimingMetrics;
  } {
    const transitions = this.extractTransitions(data);
    const timing = this.calculateTiming(data, transitions);

    return { transitions, timing };
  }

  private extractTransitions(data: PRFullData): StateTransition[] {
    const transitions: StateTransition[] = [];
    const { pullRequest, timeline, reviews } = data;

    // Initial state based on whether PR was created as draft
    let currentState: PRState = pullRequest.draft ? 'draft' : 'ready';
    let lastTimestamp = pullRequest.created_at;

    // Initial transition
    transitions.push({
      from: 'draft',
      to: currentState,
      timestamp: pullRequest.created_at,
      actor: pullRequest.user.login,
    });

    // Sort all events chronologically
    const events = this.mergeAndSortEvents(timeline, reviews);

    for (const event of events) {
      const newState = this.getStateFromEvent(event, currentState);
      if (newState && newState !== currentState) {
        const duration = new Date(event.timestamp).getTime() - new Date(lastTimestamp).getTime();
        transitions.push({
          from: currentState,
          to: newState,
          timestamp: event.timestamp,
          actor: event.actor,
          duration,
        });
        currentState = newState;
        lastTimestamp = event.timestamp;
      }
    }

    // Handle final merged/closed state
    if (pullRequest.merged_at) {
      const duration = new Date(pullRequest.merged_at).getTime() - new Date(lastTimestamp).getTime();
      transitions.push({
        from: currentState,
        to: 'merged',
        timestamp: pullRequest.merged_at,
        duration,
      });
    } else if (pullRequest.closed_at && pullRequest.state === 'closed') {
      const duration = new Date(pullRequest.closed_at).getTime() - new Date(lastTimestamp).getTime();
      transitions.push({
        from: currentState,
        to: 'closed',
        timestamp: pullRequest.closed_at,
        duration,
      });
    }

    return transitions;
  }

  private mergeAndSortEvents(
    timeline: PRFullData['timeline'],
    reviews: PRFullData['reviews']
  ): Array<{ type: string; timestamp: string; actor?: string; state?: string }> {
    const events: Array<{ type: string; timestamp: string; actor?: string; state?: string }> = [];

    for (const event of timeline) {
      events.push({
        type: event.event,
        timestamp: event.created_at,
        actor: event.actor?.login,
        state: event.state,
      });
    }

    for (const review of reviews) {
      events.push({
        type: 'review',
        timestamp: review.submitted_at,
        actor: review.user.login,
        state: review.state,
      });
    }

    return events.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  }

  private getStateFromEvent(
    event: { type: string; state?: string },
    currentState: PRState
  ): PRState | null {
    switch (event.type) {
      case 'ready_for_review':
        return 'ready';

      case 'convert_to_draft':
        return 'draft';

      case 'review':
      case 'reviewed':
        if (event.state === 'APPROVED') {
          return 'approved';
        } else if (event.state === 'CHANGES_REQUESTED') {
          return 'changes_requested';
        } else if (event.state === 'COMMENTED' && currentState === 'ready') {
          return 'review';
        }
        break;

      case 'merged':
        return 'merged';

      case 'closed':
        return 'closed';

      case 'reopened':
        return 'ready';
    }

    return null;
  }

  private calculateTiming(data: PRFullData, transitions: StateTransition[]): TimingMetrics {
    const { pullRequest } = data;
    const createdAt = new Date(pullRequest.created_at);
    const endTime = pullRequest.merged_at
      ? new Date(pullRequest.merged_at)
      : pullRequest.closed_at
        ? new Date(pullRequest.closed_at)
        : new Date();

    const totalLifetime = endTime.getTime() - createdAt.getTime();

    // Find specific transition times
    const draftToReady = this.findTransitionDuration(transitions, 'draft', 'ready');
    const readyToFirstReview = this.findTimeToFirstReview(data, transitions);
    const reviewToApproved = this.findTransitionDuration(transitions, 'review', 'approved')
      ?? this.findTransitionDuration(transitions, 'changes_requested', 'approved')
      ?? this.findTransitionDuration(transitions, 'ready', 'approved');
    const approvedToMerged = this.findTransitionDuration(transitions, 'approved', 'merged');

    return {
      draftToReady,
      readyToFirstReview,
      reviewToApproved,
      approvedToMerged,
      totalLifetime,
      createdAt: pullRequest.created_at,
      mergedAt: pullRequest.merged_at,
      closedAt: pullRequest.closed_at,
    };
  }

  private findTransitionDuration(
    transitions: StateTransition[],
    from: PRState,
    to: PRState
  ): number | null {
    const transition = transitions.find(t => t.from === from && t.to === to);
    return transition?.duration ?? null;
  }

  private findTimeToFirstReview(data: PRFullData, transitions: StateTransition[]): number | null {
    const { reviews, pullRequest } = data;

    // Find when PR became ready for review
    const readyTransition = transitions.find(t => t.to === 'ready');
    const readyTime = readyTransition
      ? new Date(readyTransition.timestamp)
      : new Date(pullRequest.created_at);

    // Find first non-pending review
    const firstReview = reviews
      .filter(r => r.state !== 'PENDING')
      .sort((a, b) => new Date(a.submitted_at).getTime() - new Date(b.submitted_at).getTime())[0];

    if (!firstReview) {
      return null;
    }

    const reviewTime = new Date(firstReview.submitted_at);
    if (reviewTime < readyTime) {
      return null;
    }

    return reviewTime.getTime() - readyTime.getTime();
  }
}
