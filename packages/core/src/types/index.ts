// PR State types
export type PRState = 'draft' | 'ready' | 'review' | 'changes_requested' | 'approved' | 'merged' | 'closed';

// Timeline event types from GitHub API
export interface TimelineEvent {
  event: string;
  created_at: string;
  actor?: {
    login: string;
    id: number;
  };
  // Review-specific fields
  state?: string;
  body?: string;
  submitted_at?: string;
  // Ready for review event
  // Commit reference
  commit_id?: string;
  // Renamed event
  rename?: {
    from: string;
    to: string;
  };
}

// PR data from GitHub API
export interface PullRequestData {
  number: number;
  title: string;
  state: 'open' | 'closed';
  draft: boolean;
  user: {
    login: string;
    id: number;
  };
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  merged_at: string | null;
  merge_commit_sha: string | null;
  additions: number;
  deletions: number;
  changed_files: number;
  head: {
    ref: string;
    sha: string;
  };
  base: {
    ref: string;
    sha: string;
  };
  html_url: string;
}

// Review data from GitHub API
export interface ReviewData {
  id: number;
  user: {
    login: string;
    id: number;
  };
  body: string | null;
  state: 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED' | 'DISMISSED' | 'PENDING';
  submitted_at: string;
  commit_id: string;
}

// Comment data from GitHub API
export interface CommentData {
  id: number;
  user: {
    login: string;
    id: number;
  };
  body: string;
  created_at: string;
  updated_at: string;
  path?: string;
  position?: number;
  in_reply_to_id?: number;
}

// Commit data from GitHub API
export interface CommitData {
  sha: string;
  commit: {
    author: {
      name: string;
      email: string;
      date: string;
    };
    committer: {
      name: string;
      email: string;
      date: string;
    };
    message: string;
  };
  author: {
    login: string;
    id: number;
  } | null;
}

// Aggregated PR data from all endpoints
export interface PRFullData {
  pullRequest: PullRequestData;
  timeline: TimelineEvent[];
  reviews: ReviewData[];
  comments: CommentData[];
  commits: CommitData[];
}

// State transition record
export interface StateTransition {
  from: PRState;
  to: PRState;
  timestamp: string;
  actor?: string;
  duration?: number; // milliseconds from previous state
}

// Timing metrics
export interface TimingMetrics {
  draftToReady: number | null;
  readyToFirstReview: number | null;
  reviewToApproved: number | null;
  approvedToMerged: number | null;
  totalLifetime: number;
  createdAt: string;
  mergedAt: string | null;
  closedAt: string | null;
}

// Review metrics
export interface ReviewMetrics {
  totalReviews: number;
  approvals: number;
  changesRequested: number;
  comments: number;
  dismissed: number;
  timeToFirstComment: number | null;
  averageTimeBetweenReviews: number | null;
  reviewers: ReviewerStats[];
  reviewCycles: number;
}

export interface ReviewerStats {
  login: string;
  reviewCount: number;
  approvals: number;
  changesRequested: number;
  comments: number;
  averageResponseTime: number | null;
}

// Activity metrics
export interface ActivityMetrics {
  totalCommits: number;
  commitsBeforeFirstReview: number;
  commitsAfterFirstReview: number;
  averageTimeBetweenCommits: number | null;
  authorResponseTimes: number[];
  averageAuthorResponseTime: number | null;
}

// Blocker types
export type BlockerType =
  | 'waiting_for_review'
  | 'waiting_for_author'
  | 'ci_running'
  | 'merge_conflicts'
  | 'waiting_for_approval';

export interface BlockerPeriod {
  type: BlockerType;
  startTime: string;
  endTime: string | null;
  duration: number; // milliseconds
  description: string;
}

export interface BlockerMetrics {
  periods: BlockerPeriod[];
  totalWaitingForReview: number;
  totalWaitingForAuthor: number;
  totalCITime: number;
  totalConflictResolution: number;
  mainBottleneck: BlockerType | null;
}

// Timeline event for display
export interface TimelineEventDisplay {
  timestamp: string;
  type: 'created' | 'commit' | 'comment' | 'review' | 'approved' | 'changes_requested' | 'merged' | 'closed' | 'ready_for_review';
  actor: string;
  description: string;
  body?: string;
}

// Complete analysis result
export interface PRAnalysisResult {
  pr: {
    number: number;
    title: string;
    url: string;
    author: string;
    state: string;
  };
  timing: TimingMetrics;
  reviews: ReviewMetrics;
  activity: ActivityMetrics;
  blockers: BlockerMetrics;
  stateTransitions: StateTransition[];
  timelineEvents: TimelineEventDisplay[];
  healthScore: number;
  efficiency: number;
}

// Configuration
export interface AnalyzerConfig {
  token: string;
  owner: string;
  repo: string;
}

export interface PRReference {
  owner: string;
  repo: string;
  number: number;
}

// Report options
export interface ReportOptions {
  format: 'terminal' | 'markdown' | 'json';
  verbose?: boolean;
  includeTimeline?: boolean;
}
