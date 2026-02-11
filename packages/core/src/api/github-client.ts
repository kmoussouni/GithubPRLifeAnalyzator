import { Octokit } from '@octokit/rest';
import type {
  PullRequestData,
  TimelineEvent,
  ReviewData,
  CommentData,
  CommitData,
  PRReference,
} from '../types/index.js';

export class GitHubClient {
  private octokit: Octokit;

  constructor(token: string) {
    this.octokit = new Octokit({ auth: token });
  }

  async getPullRequest(ref: PRReference): Promise<PullRequestData> {
    const { data } = await this.octokit.pulls.get({
      owner: ref.owner,
      repo: ref.repo,
      pull_number: ref.number,
    });

    return {
      number: data.number,
      title: data.title,
      state: data.state,
      draft: data.draft ?? false,
      user: {
        login: data.user?.login ?? 'unknown',
        id: data.user?.id ?? 0,
      },
      created_at: data.created_at,
      updated_at: data.updated_at,
      closed_at: data.closed_at,
      merged_at: data.merged_at,
      merge_commit_sha: data.merge_commit_sha,
      additions: data.additions,
      deletions: data.deletions,
      changed_files: data.changed_files,
      head: {
        ref: data.head.ref,
        sha: data.head.sha,
      },
      base: {
        ref: data.base.ref,
        sha: data.base.sha,
      },
      html_url: data.html_url,
    };
  }

  async getTimeline(ref: PRReference): Promise<TimelineEvent[]> {
    const events: TimelineEvent[] = [];

    for await (const response of this.octokit.paginate.iterator(
      this.octokit.issues.listEventsForTimeline,
      {
        owner: ref.owner,
        repo: ref.repo,
        issue_number: ref.number,
        per_page: 100,
      }
    )) {
      for (const event of response.data) {
        const e = event as Record<string, unknown>;
        events.push({
          event: e.event as string,
          created_at: (e.created_at as string) ?? new Date().toISOString(),
          actor: e.actor ? {
            login: (e.actor as Record<string, unknown>).login as string,
            id: (e.actor as Record<string, unknown>).id as number,
          } : undefined,
          state: e.state as string | undefined,
          body: e.body as string | undefined,
          submitted_at: e.submitted_at as string | undefined,
          commit_id: e.commit_id as string | undefined,
          rename: e.rename as { from: string; to: string } | undefined,
        });
      }
    }

    return events;
  }

  async getReviews(ref: PRReference): Promise<ReviewData[]> {
    const reviews: ReviewData[] = [];

    for await (const response of this.octokit.paginate.iterator(
      this.octokit.pulls.listReviews,
      {
        owner: ref.owner,
        repo: ref.repo,
        pull_number: ref.number,
        per_page: 100,
      }
    )) {
      for (const review of response.data) {
        reviews.push({
          id: review.id,
          user: {
            login: review.user?.login ?? 'unknown',
            id: review.user?.id ?? 0,
          },
          body: review.body,
          state: review.state as ReviewData['state'],
          submitted_at: review.submitted_at ?? new Date().toISOString(),
          commit_id: review.commit_id ?? '',
        });
      }
    }

    return reviews;
  }

  async getComments(ref: PRReference): Promise<CommentData[]> {
    const comments: CommentData[] = [];

    // Get review comments (inline comments on code)
    for await (const response of this.octokit.paginate.iterator(
      this.octokit.pulls.listReviewComments,
      {
        owner: ref.owner,
        repo: ref.repo,
        pull_number: ref.number,
        per_page: 100,
      }
    )) {
      for (const comment of response.data) {
        comments.push({
          id: comment.id,
          user: {
            login: comment.user?.login ?? 'unknown',
            id: comment.user?.id ?? 0,
          },
          body: comment.body,
          created_at: comment.created_at,
          updated_at: comment.updated_at,
          path: comment.path,
          position: comment.position ?? undefined,
          in_reply_to_id: comment.in_reply_to_id,
        });
      }
    }

    // Get issue comments (general PR comments)
    for await (const response of this.octokit.paginate.iterator(
      this.octokit.issues.listComments,
      {
        owner: ref.owner,
        repo: ref.repo,
        issue_number: ref.number,
        per_page: 100,
      }
    )) {
      for (const comment of response.data) {
        comments.push({
          id: comment.id,
          user: {
            login: comment.user?.login ?? 'unknown',
            id: comment.user?.id ?? 0,
          },
          body: comment.body ?? '',
          created_at: comment.created_at,
          updated_at: comment.updated_at,
        });
      }
    }

    // Sort by creation date
    return comments.sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );
  }

  async getCommits(ref: PRReference): Promise<CommitData[]> {
    const commits: CommitData[] = [];

    for await (const response of this.octokit.paginate.iterator(
      this.octokit.pulls.listCommits,
      {
        owner: ref.owner,
        repo: ref.repo,
        pull_number: ref.number,
        per_page: 100,
      }
    )) {
      for (const commit of response.data) {
        commits.push({
          sha: commit.sha,
          commit: {
            author: {
              name: commit.commit.author?.name ?? 'unknown',
              email: commit.commit.author?.email ?? 'unknown',
              date: commit.commit.author?.date ?? new Date().toISOString(),
            },
            committer: {
              name: commit.commit.committer?.name ?? 'unknown',
              email: commit.commit.committer?.email ?? 'unknown',
              date: commit.commit.committer?.date ?? new Date().toISOString(),
            },
            message: commit.commit.message,
          },
          author: commit.author ? {
            login: commit.author.login,
            id: commit.author.id,
          } : null,
        });
      }
    }

    return commits;
  }

  async listPullRequests(
    owner: string,
    repo: string,
    options: {
      state?: 'open' | 'closed' | 'all';
      sort?: 'created' | 'updated' | 'popularity' | 'long-running';
      direction?: 'asc' | 'desc';
      limit?: number;
    } = {}
  ): Promise<PullRequestData[]> {
    const { state = 'all', sort = 'updated', direction = 'desc', limit = 10 } = options;

    const { data } = await this.octokit.pulls.list({
      owner,
      repo,
      state,
      sort,
      direction,
      per_page: Math.min(limit, 100),
    });

    return data.slice(0, limit).map(pr => ({
      number: pr.number,
      title: pr.title,
      state: pr.state as 'open' | 'closed',
      draft: pr.draft ?? false,
      user: {
        login: pr.user?.login ?? 'unknown',
        id: pr.user?.id ?? 0,
      },
      created_at: pr.created_at,
      updated_at: pr.updated_at,
      closed_at: pr.closed_at,
      merged_at: pr.merged_at,
      merge_commit_sha: pr.merge_commit_sha,
      additions: 0, // Not available in list endpoint
      deletions: 0,
      changed_files: 0,
      head: {
        ref: pr.head.ref,
        sha: pr.head.sha,
      },
      base: {
        ref: pr.base.ref,
        sha: pr.base.sha,
      },
      html_url: pr.html_url,
    }));
  }

  async createComment(ref: PRReference, body: string): Promise<void> {
    await this.octokit.issues.createComment({
      owner: ref.owner,
      repo: ref.repo,
      issue_number: ref.number,
      body,
    });
  }
}
