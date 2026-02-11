import { describe, it, expect } from 'vitest';
import { BlockerAnalyzer } from './blocker-analyzer.js';
import type { PRFullData } from '../types/index.js';

describe('BlockerAnalyzer', () => {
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

  it('should identify waiting for review periods', () => {
    const analyzer = new BlockerAnalyzer();
    const data = createMockData({
      reviews: [
        {
          id: 1,
          user: { login: 'reviewer', id: 2 },
          body: 'LGTM',
          state: 'APPROVED',
          submitted_at: '2024-01-02T10:00:00Z',
          commit_id: 'abc',
        },
      ],
    });

    const metrics = analyzer.analyze(data);

    expect(metrics.totalWaitingForReview).toBeGreaterThan(0);
  });

  it('should identify waiting for author after changes requested', () => {
    const analyzer = new BlockerAnalyzer();
    const data = createMockData({
      reviews: [
        {
          id: 1,
          user: { login: 'reviewer', id: 2 },
          body: 'Please fix',
          state: 'CHANGES_REQUESTED',
          submitted_at: '2024-01-01T12:00:00Z',
          commit_id: 'abc',
        },
      ],
      commits: [
        {
          sha: 'fix123',
          commit: {
            author: { name: 'Author', email: 'a@test.com', date: '2024-01-02T10:00:00Z' },
            committer: { name: 'Author', email: 'a@test.com', date: '2024-01-02T10:00:00Z' },
            message: 'Fix requested changes',
          },
          author: { login: 'author', id: 1 },
        },
      ],
    });

    const metrics = analyzer.analyze(data);

    expect(metrics.totalWaitingForAuthor).toBeGreaterThan(0);
  });

  it('should identify main bottleneck', () => {
    const analyzer = new BlockerAnalyzer();
    const data = createMockData({
      reviews: [
        {
          id: 1,
          user: { login: 'reviewer', id: 2 },
          body: 'LGTM',
          state: 'APPROVED',
          submitted_at: '2024-01-02T20:00:00Z', // Long wait for review
          commit_id: 'abc',
        },
      ],
    });

    const metrics = analyzer.analyze(data);

    expect(metrics.mainBottleneck).toBe('waiting_for_review');
  });

  it('should handle PRs with no blockers', () => {
    const analyzer = new BlockerAnalyzer();
    const data = createMockData({
      pullRequest: {
        ...createMockData().pullRequest,
        draft: true,
        merged_at: null,
        closed_at: null,
        state: 'open',
      },
    });

    const metrics = analyzer.analyze(data);

    // Draft PRs don't start waiting for review
    expect(metrics.periods.length).toBe(0);
  });

  it('should track multiple blocker periods', () => {
    const analyzer = new BlockerAnalyzer();
    const data = createMockData({
      reviews: [
        {
          id: 1,
          user: { login: 'reviewer', id: 2 },
          body: 'Please fix',
          state: 'CHANGES_REQUESTED',
          submitted_at: '2024-01-01T14:00:00Z',
          commit_id: 'abc',
        },
        {
          id: 2,
          user: { login: 'reviewer', id: 2 },
          body: 'LGTM',
          state: 'APPROVED',
          submitted_at: '2024-01-02T14:00:00Z',
          commit_id: 'def',
        },
      ],
      commits: [
        {
          sha: 'initial',
          commit: {
            author: { name: 'Author', email: 'a@test.com', date: '2024-01-01T10:00:00Z' },
            committer: { name: 'Author', email: 'a@test.com', date: '2024-01-01T10:00:00Z' },
            message: 'Initial commit',
          },
          author: { login: 'author', id: 1 },
        },
        {
          sha: 'fix',
          commit: {
            author: { name: 'Author', email: 'a@test.com', date: '2024-01-02T10:00:00Z' },
            committer: { name: 'Author', email: 'a@test.com', date: '2024-01-02T10:00:00Z' },
            message: 'Fix requested changes',
          },
          author: { login: 'author', id: 1 },
        },
      ],
    });

    const metrics = analyzer.analyze(data);

    // Should have both waiting_for_review and waiting_for_author periods
    const reviewPeriods = metrics.periods.filter(p => p.type === 'waiting_for_review');
    const authorPeriods = metrics.periods.filter(p => p.type === 'waiting_for_author');

    expect(reviewPeriods.length).toBeGreaterThan(0);
    expect(authorPeriods.length).toBeGreaterThan(0);
  });
});
