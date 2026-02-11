import { describe, it, expect } from 'vitest';
import { StateAnalyzer } from './state-analyzer.js';
import type { PRFullData } from '../types/index.js';

describe('StateAnalyzer', () => {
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

  it('should detect initial state as ready when not draft', () => {
    const analyzer = new StateAnalyzer();
    const data = createMockData();

    const { transitions } = analyzer.analyze(data);

    expect(transitions[0].to).toBe('ready');
  });

  it('should detect initial state as draft when created as draft', () => {
    const analyzer = new StateAnalyzer();
    const data = createMockData({
      pullRequest: {
        ...createMockData().pullRequest,
        draft: true,
      },
    });

    const { transitions } = analyzer.analyze(data);

    expect(transitions[0].to).toBe('draft');
  });

  it('should track ready_for_review event', () => {
    const analyzer = new StateAnalyzer();
    const data = createMockData({
      pullRequest: {
        ...createMockData().pullRequest,
        draft: true,
      },
      timeline: [
        {
          event: 'ready_for_review',
          created_at: '2024-01-01T12:00:00Z',
          actor: { login: 'author', id: 1 },
        },
      ],
    });

    const { transitions } = analyzer.analyze(data);

    const readyTransition = transitions.find(t => t.to === 'ready');
    expect(readyTransition).toBeDefined();
    expect(readyTransition?.timestamp).toBe('2024-01-01T12:00:00Z');
  });

  it('should track review states', () => {
    const analyzer = new StateAnalyzer();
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

    const { transitions } = analyzer.analyze(data);

    const approvedTransition = transitions.find(t => t.to === 'approved');
    expect(approvedTransition).toBeDefined();
  });

  it('should calculate total lifetime correctly', () => {
    const analyzer = new StateAnalyzer();
    const data = createMockData();

    const { timing } = analyzer.analyze(data);

    // 2 days in milliseconds
    const expectedLifetime = 2 * 24 * 60 * 60 * 1000;
    expect(timing.totalLifetime).toBe(expectedLifetime);
  });

  it('should calculate time to first review', () => {
    const analyzer = new StateAnalyzer();
    const data = createMockData({
      reviews: [
        {
          id: 1,
          user: { login: 'reviewer', id: 2 },
          body: 'Comment',
          state: 'COMMENTED',
          submitted_at: '2024-01-01T14:00:00Z',
          commit_id: 'abc',
        },
      ],
    });

    const { timing } = analyzer.analyze(data);

    // 4 hours in milliseconds
    const expectedTime = 4 * 60 * 60 * 1000;
    expect(timing.readyToFirstReview).toBe(expectedTime);
  });
});
