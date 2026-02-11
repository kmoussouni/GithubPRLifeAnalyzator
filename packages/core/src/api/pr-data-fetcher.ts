import { GitHubClient } from './github-client.js';
import type { PRFullData, PRReference } from '../types/index.js';

export class PRDataFetcher {
  private client: GitHubClient;

  constructor(token: string) {
    this.client = new GitHubClient(token);
  }

  async fetchAll(ref: PRReference): Promise<PRFullData> {
    // Fetch all data in parallel for efficiency
    const [pullRequest, timeline, reviews, comments, commits] = await Promise.all([
      this.client.getPullRequest(ref),
      this.client.getTimeline(ref),
      this.client.getReviews(ref),
      this.client.getComments(ref),
      this.client.getCommits(ref),
    ]);

    return {
      pullRequest,
      timeline,
      reviews,
      comments,
      commits,
    };
  }

  getClient(): GitHubClient {
    return this.client;
  }

  static parsePRUrl(url: string): PRReference {
    // Parse URLs like: https://github.com/owner/repo/pull/123
    const match = url.match(/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/);
    if (!match) {
      throw new Error(`Invalid GitHub PR URL: ${url}`);
    }

    return {
      owner: match[1],
      repo: match[2],
      number: parseInt(match[3], 10),
    };
  }

  static parseRepoRef(ref: string): { owner: string; repo: string } {
    // Parse refs like: owner/repo
    const match = ref.match(/^([^/]+)\/([^/]+)$/);
    if (!match) {
      throw new Error(`Invalid repository reference: ${ref}. Expected format: owner/repo`);
    }

    return {
      owner: match[1],
      repo: match[2],
    };
  }
}
