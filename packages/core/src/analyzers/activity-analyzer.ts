import type { PRFullData, ActivityMetrics } from '../types/index.js';

export class ActivityAnalyzer {
  analyze(data: PRFullData): ActivityMetrics {
    const { commits, reviews, comments, pullRequest } = data;
    const author = pullRequest.user.login;

    const totalCommits = commits.length;
    const { beforeFirstReview, afterFirstReview } = this.splitCommitsByFirstReview(data);
    const averageTimeBetweenCommits = this.calculateAverageTimeBetweenCommits(commits);
    const { responseTimes, averageResponseTime } = this.calculateAuthorResponseTimes(data);

    return {
      totalCommits,
      commitsBeforeFirstReview: beforeFirstReview,
      commitsAfterFirstReview: afterFirstReview,
      averageTimeBetweenCommits,
      authorResponseTimes: responseTimes,
      averageAuthorResponseTime: averageResponseTime,
    };
  }

  private splitCommitsByFirstReview(data: PRFullData): {
    beforeFirstReview: number;
    afterFirstReview: number;
  } {
    const { commits, reviews } = data;

    // Find first non-pending review
    const firstReview = reviews
      .filter(r => r.state !== 'PENDING')
      .sort((a, b) => new Date(a.submitted_at).getTime() - new Date(b.submitted_at).getTime())[0];

    if (!firstReview) {
      return {
        beforeFirstReview: commits.length,
        afterFirstReview: 0,
      };
    }

    const firstReviewTime = new Date(firstReview.submitted_at);

    let beforeFirstReview = 0;
    let afterFirstReview = 0;

    for (const commit of commits) {
      const commitTime = new Date(commit.commit.author.date);
      if (commitTime < firstReviewTime) {
        beforeFirstReview++;
      } else {
        afterFirstReview++;
      }
    }

    return { beforeFirstReview, afterFirstReview };
  }

  private calculateAverageTimeBetweenCommits(
    commits: PRFullData['commits']
  ): number | null {
    if (commits.length < 2) {
      return null;
    }

    const sortedCommits = [...commits].sort(
      (a, b) =>
        new Date(a.commit.author.date).getTime() -
        new Date(b.commit.author.date).getTime()
    );

    let totalTime = 0;
    for (let i = 1; i < sortedCommits.length; i++) {
      const prev = new Date(sortedCommits[i - 1].commit.author.date);
      const curr = new Date(sortedCommits[i].commit.author.date);
      totalTime += curr.getTime() - prev.getTime();
    }

    return totalTime / (sortedCommits.length - 1);
  }

  private calculateAuthorResponseTimes(data: PRFullData): {
    responseTimes: number[];
    averageResponseTime: number | null;
  } {
    const { commits, reviews, comments, pullRequest } = data;
    const author = pullRequest.user.login;

    // Get all reviewer activities (comments, reviews requesting changes)
    const reviewerActivities: Array<{ timestamp: Date; type: string }> = [];

    for (const review of reviews) {
      if (review.user.login !== author && review.state === 'CHANGES_REQUESTED') {
        reviewerActivities.push({
          timestamp: new Date(review.submitted_at),
          type: 'changes_requested',
        });
      }
    }

    for (const comment of comments) {
      if (comment.user.login !== author) {
        reviewerActivities.push({
          timestamp: new Date(comment.created_at),
          type: 'comment',
        });
      }
    }

    // Sort by timestamp
    reviewerActivities.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());

    // Get all author responses (commits after reviewer activity)
    const authorCommits = commits
      .filter(c => c.author?.login === author)
      .map(c => new Date(c.commit.author.date))
      .sort((a, b) => a.getTime() - b.getTime());

    const responseTimes: number[] = [];

    for (const activity of reviewerActivities) {
      // Find the first author commit after this activity
      const responseCommit = authorCommits.find(
        commitTime => commitTime > activity.timestamp
      );

      if (responseCommit) {
        responseTimes.push(responseCommit.getTime() - activity.timestamp.getTime());
      }
    }

    const averageResponseTime =
      responseTimes.length > 0
        ? responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length
        : null;

    return { responseTimes, averageResponseTime };
  }
}
