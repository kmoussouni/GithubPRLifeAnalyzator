import type {
  PRFullData,
  ReviewMetrics,
  ReviewerStats,
} from '../types/index.js';

export class ReviewAnalyzer {
  analyze(data: PRFullData): ReviewMetrics {
    const { reviews, comments, pullRequest } = data;

    // Filter out pending reviews
    const submittedReviews = reviews.filter(r => r.state !== 'PENDING');

    const approvals = submittedReviews.filter(r => r.state === 'APPROVED').length;
    const changesRequested = submittedReviews.filter(r => r.state === 'CHANGES_REQUESTED').length;
    const reviewComments = submittedReviews.filter(r => r.state === 'COMMENTED').length;
    const dismissed = submittedReviews.filter(r => r.state === 'DISMISSED').length;

    const timeToFirstComment = this.calculateTimeToFirstComment(data);
    const averageTimeBetweenReviews = this.calculateAverageTimeBetweenReviews(submittedReviews);
    const reviewers = this.calculateReviewerStats(data);
    const reviewCycles = this.calculateReviewCycles(submittedReviews);

    return {
      totalReviews: submittedReviews.length,
      approvals,
      changesRequested,
      comments: reviewComments + comments.length,
      dismissed,
      timeToFirstComment,
      averageTimeBetweenReviews,
      reviewers,
      reviewCycles,
    };
  }

  private calculateTimeToFirstComment(data: PRFullData): number | null {
    const { reviews, comments, pullRequest } = data;
    const prCreatedAt = new Date(pullRequest.created_at);
    const author = pullRequest.user.login;

    // Find first activity from non-authors
    const allActivities: Date[] = [];

    // Reviews from others
    for (const review of reviews) {
      if (review.user.login !== author && review.state !== 'PENDING') {
        allActivities.push(new Date(review.submitted_at));
      }
    }

    // Comments from others
    for (const comment of comments) {
      if (comment.user.login !== author) {
        allActivities.push(new Date(comment.created_at));
      }
    }

    if (allActivities.length === 0) {
      return null;
    }

    const firstActivity = allActivities.sort((a, b) => a.getTime() - b.getTime())[0];
    return firstActivity.getTime() - prCreatedAt.getTime();
  }

  private calculateAverageTimeBetweenReviews(
    reviews: PRFullData['reviews']
  ): number | null {
    if (reviews.length < 2) {
      return null;
    }

    const sortedReviews = [...reviews].sort(
      (a, b) => new Date(a.submitted_at).getTime() - new Date(b.submitted_at).getTime()
    );

    let totalTime = 0;
    for (let i = 1; i < sortedReviews.length; i++) {
      const prev = new Date(sortedReviews[i - 1].submitted_at);
      const curr = new Date(sortedReviews[i].submitted_at);
      totalTime += curr.getTime() - prev.getTime();
    }

    return totalTime / (sortedReviews.length - 1);
  }

  private calculateReviewerStats(data: PRFullData): ReviewerStats[] {
    const { reviews, comments, pullRequest } = data;
    const author = pullRequest.user.login;
    const reviewerMap = new Map<string, ReviewerStats>();

    // Process reviews
    for (const review of reviews) {
      if (review.user.login === author || review.state === 'PENDING') {
        continue;
      }

      const login = review.user.login;
      if (!reviewerMap.has(login)) {
        reviewerMap.set(login, {
          login,
          reviewCount: 0,
          approvals: 0,
          changesRequested: 0,
          comments: 0,
          averageResponseTime: null,
        });
      }

      const stats = reviewerMap.get(login)!;
      stats.reviewCount++;

      switch (review.state) {
        case 'APPROVED':
          stats.approvals++;
          break;
        case 'CHANGES_REQUESTED':
          stats.changesRequested++;
          break;
        case 'COMMENTED':
          stats.comments++;
          break;
      }
    }

    // Process comments
    for (const comment of comments) {
      if (comment.user.login === author) {
        continue;
      }

      const login = comment.user.login;
      if (!reviewerMap.has(login)) {
        reviewerMap.set(login, {
          login,
          reviewCount: 0,
          approvals: 0,
          changesRequested: 0,
          comments: 0,
          averageResponseTime: null,
        });
      }

      reviewerMap.get(login)!.comments++;
    }

    // Calculate average response times for each reviewer
    for (const [login, stats] of reviewerMap) {
      stats.averageResponseTime = this.calculateReviewerResponseTime(
        login,
        data
      );
    }

    return Array.from(reviewerMap.values()).sort(
      (a, b) => b.reviewCount - a.reviewCount
    );
  }

  private calculateReviewerResponseTime(
    reviewer: string,
    data: PRFullData
  ): number | null {
    const { reviews, comments, pullRequest } = data;
    const prCreatedAt = new Date(pullRequest.created_at);

    // Get all activities from this reviewer
    const activities: Date[] = [];

    for (const review of reviews) {
      if (review.user.login === reviewer && review.state !== 'PENDING') {
        activities.push(new Date(review.submitted_at));
      }
    }

    for (const comment of comments) {
      if (comment.user.login === reviewer) {
        activities.push(new Date(comment.created_at));
      }
    }

    if (activities.length === 0) {
      return null;
    }

    // For simplicity, return time to first activity
    const firstActivity = activities.sort((a, b) => a.getTime() - b.getTime())[0];
    return firstActivity.getTime() - prCreatedAt.getTime();
  }

  private calculateReviewCycles(reviews: PRFullData['reviews']): number {
    // A review cycle is counted when changes are requested and then addressed
    // (followed by another review)
    let cycles = 0;
    let changesRequested = false;

    const sortedReviews = [...reviews].sort(
      (a, b) => new Date(a.submitted_at).getTime() - new Date(b.submitted_at).getTime()
    );

    for (const review of sortedReviews) {
      if (review.state === 'CHANGES_REQUESTED') {
        changesRequested = true;
      } else if (changesRequested && (review.state === 'APPROVED' || review.state === 'COMMENTED')) {
        cycles++;
        changesRequested = false;
      }
    }

    // At minimum, we have 1 cycle if there's any review activity
    return Math.max(cycles, reviews.length > 0 ? 1 : 0);
  }
}
