import { describe, it, expect } from 'vitest';
import { ReviewAnalyzer } from './review-analyzer.js';
import type { PRFullData } from '../types/index.js';

describe('ReviewAnalyzer', () => {
  const createMockData = (overrides: Partial<PRFullData> = {}): PRFullData => ({
    pullRequest: {
      number: 1,
      title: 'Test PR',
      state: 'closed',
      draft: false,
      user: { login: 'author', id: 1 },
      created_at: '2024-01-01T10:00:00Z',
      updated_at: '2024-01-03T10:00:00Z',
      closed_at: '2024-01-03T10:00:00Z',
      merged_at: '2024-01-03T10:00:00Z',
      merge_commit_sha: 'abc123',
      additions: 100,
      deletions: 50,
      changed_files: 5,
      head: { ref: 'feature', sha: 'head123' },
      base: { ref: 'main', sha: 'base123' },
      html_url: 'https://github.com/test/repo/pull/1',
    },
    timeline: [],
    reviews: [],
    comments: [],
    commits: [],
    ...overrides,
  });

  it('should count reviews correctly', () => {
    const analyzer = new ReviewAnalyzer();
    const data = createMockData({
      reviews: [
        { id: 1, user: { login: 'r1', id: 2 }, body: '', state: 'COMMENTED', submitted_at: '2024-01-01T12:00:00Z', commit_id: 'a' },
        { id: 2, user: { login: 'r1', id: 2 }, body: '', state: 'CHANGES_REQUESTED', submitted_at: '2024-01-01T14:00:00Z', commit_id: 'b' },
        { id: 3, user: { login: 'r2', id: 3 }, body: '', state: 'APPROVED', submitted_at: '2024-01-02T10:00:00Z', commit_id: 'c' },
      ],
    });

    const metrics = analyzer.analyze(data);

    expect(metrics.totalReviews).toBe(3);
    expect(metrics.approvals).toBe(1);
    expect(metrics.changesRequested).toBe(1);
  });

  it('should filter out pending reviews', () => {
    const analyzer = new ReviewAnalyzer();
    const data = createMockData({
      reviews: [
        { id: 1, user: { login: 'r1', id: 2 }, body: '', state: 'PENDING', submitted_at: '2024-01-01T12:00:00Z', commit_id: 'a' },
        { id: 2, user: { login: 'r1', id: 2 }, body: '', state: 'APPROVED', submitted_at: '2024-01-01T14:00:00Z', commit_id: 'b' },
      ],
    });

    const metrics = analyzer.analyze(data);

    expect(metrics.totalReviews).toBe(1);
  });

  it('should calculate reviewer stats', () => {
    const analyzer = new ReviewAnalyzer();
    const data = createMockData({
      reviews: [
        { id: 1, user: { login: 'reviewer1', id: 2 }, body: '', state: 'COMMENTED', submitted_at: '2024-01-01T12:00:00Z', commit_id: 'a' },
        { id: 2, user: { login: 'reviewer1', id: 2 }, body: '', state: 'APPROVED', submitted_at: '2024-01-02T10:00:00Z', commit_id: 'b' },
        { id: 3, user: { login: 'reviewer2', id: 3 }, body: '', state: 'APPROVED', submitted_at: '2024-01-02T12:00:00Z', commit_id: 'c' },
      ],
    });

    const metrics = analyzer.analyze(data);

    expect(metrics.reviewers.length).toBe(2);

    const reviewer1 = metrics.reviewers.find(r => r.login === 'reviewer1');
    expect(reviewer1?.reviewCount).toBe(2);
    expect(reviewer1?.approvals).toBe(1);
  });

  it('should calculate review cycles', () => {
    const analyzer = new ReviewAnalyzer();
    const data = createMockData({
      reviews: [
        { id: 1, user: { login: 'r1', id: 2 }, body: '', state: 'CHANGES_REQUESTED', submitted_at: '2024-01-01T12:00:00Z', commit_id: 'a' },
        { id: 2, user: { login: 'r1', id: 2 }, body: '', state: 'COMMENTED', submitted_at: '2024-01-01T16:00:00Z', commit_id: 'b' },
        { id: 3, user: { login: 'r1', id: 2 }, body: '', state: 'CHANGES_REQUESTED', submitted_at: '2024-01-02T10:00:00Z', commit_id: 'c' },
        { id: 4, user: { login: 'r1', id: 2 }, body: '', state: 'APPROVED', submitted_at: '2024-01-02T14:00:00Z', commit_id: 'd' },
      ],
    });

    const metrics = analyzer.analyze(data);

    // 2 cycles: CR -> COMMENTED, CR -> APPROVED
    expect(metrics.reviewCycles).toBe(2);
  });

  it('should exclude author from reviewers', () => {
    const analyzer = new ReviewAnalyzer();
    const data = createMockData({
      reviews: [
        { id: 1, user: { login: 'author', id: 1 }, body: '', state: 'COMMENTED', submitted_at: '2024-01-01T12:00:00Z', commit_id: 'a' },
        { id: 2, user: { login: 'reviewer', id: 2 }, body: '', state: 'APPROVED', submitted_at: '2024-01-02T10:00:00Z', commit_id: 'b' },
      ],
    });

    const metrics = analyzer.analyze(data);

    expect(metrics.reviewers.length).toBe(1);
    expect(metrics.reviewers[0].login).toBe('reviewer');
  });
});
