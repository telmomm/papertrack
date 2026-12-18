import type { NormalizedEventType } from '@papertrack/domain';

export type StatusTone = 'neutral' | 'progress' | 'attention' | 'success' | 'negative';

/** Human-readable label and colour tone of every normalized event type. */
export const STATUS_META: Record<NormalizedEventType, { label: string; tone: StatusTone }> = {
  submission_received: { label: 'Submission received', tone: 'neutral' },
  technical_check_started: { label: 'Technical check started', tone: 'neutral' },
  technical_check_completed: { label: 'Technical check completed', tone: 'neutral' },
  technical_check_failed: { label: 'Technical check failed', tone: 'attention' },
  editor_assigned: { label: 'Editor assigned', tone: 'progress' },
  reviewers_invited: { label: 'Reviewers invited', tone: 'progress' },
  under_review: { label: 'Under review', tone: 'progress' },
  reviewer_invitation_accepted: { label: 'Reviewer accepted invitation', tone: 'progress' },
  reviewer_invitation_declined: { label: 'Reviewer declined invitation', tone: 'progress' },
  review_report_received: { label: 'Review report received', tone: 'progress' },
  review_round_completed: { label: 'Review round completed', tone: 'progress' },
  decision_pending: { label: 'Decision pending', tone: 'progress' },
  minor_revision_requested: { label: 'Minor revision requested', tone: 'attention' },
  major_revision_requested: { label: 'Major revision requested', tone: 'attention' },
  revision_submitted: { label: 'Revision submitted', tone: 'progress' },
  accepted: { label: 'Accepted', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'negative' },
  withdrawn: { label: 'Withdrawn', tone: 'negative' },
  production_started: { label: 'In production', tone: 'success' },
  proof_received: { label: 'Proofs received', tone: 'success' },
  published_online: { label: 'Published online', tone: 'success' },
  published_in_issue: { label: 'Published in issue', tone: 'success' },
};

/** Event types grouped by editorial phase, for pickers. */
export const STATUS_GROUPS: readonly { label: string; types: readonly NormalizedEventType[] }[] = [
  {
    label: 'Submission and checks',
    types: [
      'submission_received',
      'technical_check_started',
      'technical_check_completed',
      'technical_check_failed',
    ],
  },
  {
    label: 'Peer review',
    types: [
      'editor_assigned',
      'reviewers_invited',
      'under_review',
      'reviewer_invitation_accepted',
      'reviewer_invitation_declined',
      'review_report_received',
      'review_round_completed',
      'decision_pending',
    ],
  },
  {
    label: 'Decision and revision',
    types: [
      'minor_revision_requested',
      'major_revision_requested',
      'revision_submitted',
      'accepted',
      'rejected',
      'withdrawn',
    ],
  },
  {
    label: 'Production',
    types: ['production_started', 'proof_received', 'published_online', 'published_in_issue'],
  },
];

export const TONE_CLASSES: Record<StatusTone | 'unknown', string> = {
  neutral: 'bg-slate-100 text-slate-700 ring-slate-200',
  progress: 'bg-brand-light-blue text-brand-navy ring-[#a9dcea]',
  attention: 'bg-amber-50 text-amber-800 ring-amber-200',
  success: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  negative: 'bg-red-50 text-red-800 ring-red-200',
  unknown: 'bg-white text-slate-600 ring-slate-300',
};
