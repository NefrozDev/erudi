import { Milestones, StudyStats } from '../../core/study/study-api';

/** What a badge counts: only figures that never go down, so a badge once earned stays. */
type BadgeMetric = 'totalReviews' | 'bestStreak' | 'studyDays' | keyof Milestones;

/** The headings the badges are shown under, in this order. */
export const BADGE_GROUPS = ['answers', 'regularity', 'memory', 'creation', 'explorer'] as const;

export type BadgeGroup = (typeof BADGE_GROUPS)[number];

interface BadgeRule {
  id: string;
  group: BadgeGroup;
  metric: BadgeMetric;
  goal: number;
}

export interface Badge {
  id: string;
  group: BadgeGroup;
  earned: boolean;
  /** Where the learner stands, capped at the goal. */
  current: number;
  goal: number;
}

const RULES: readonly BadgeRule[] = [
  { id: 'firstAnswer', group: 'answers', metric: 'totalReviews', goal: 1 },
  { id: 'answers100', group: 'answers', metric: 'totalReviews', goal: 100 },
  { id: 'answers500', group: 'answers', metric: 'totalReviews', goal: 500 },
  { id: 'answers1000', group: 'answers', metric: 'totalReviews', goal: 1000 },
  { id: 'answers5000', group: 'answers', metric: 'totalReviews', goal: 5000 },
  { id: 'perfectRun', group: 'answers', metric: 'bestKnownRun', goal: 10 },
  { id: 'earlyBird', group: 'answers', metric: 'earlyAnswers', goal: 1 },
  { id: 'nightOwl', group: 'answers', metric: 'lateAnswers', goal: 1 },
  { id: 'streak3', group: 'regularity', metric: 'bestStreak', goal: 3 },
  { id: 'streak7', group: 'regularity', metric: 'bestStreak', goal: 7 },
  { id: 'streak14', group: 'regularity', metric: 'bestStreak', goal: 14 },
  { id: 'streak30', group: 'regularity', metric: 'bestStreak', goal: 30 },
  { id: 'streak100', group: 'regularity', metric: 'bestStreak', goal: 100 },
  { id: 'days10', group: 'regularity', metric: 'studyDays', goal: 10 },
  { id: 'days25', group: 'regularity', metric: 'studyDays', goal: 25 },
  { id: 'days50', group: 'regularity', metric: 'studyDays', goal: 50 },
  { id: 'days100', group: 'regularity', metric: 'studyDays', goal: 100 },
  { id: 'lastBox1', group: 'memory', metric: 'reachedLastBox', goal: 1 },
  { id: 'lastBox50', group: 'memory', metric: 'reachedLastBox', goal: 50 },
  { id: 'lastBox250', group: 'memory', metric: 'reachedLastBox', goal: 250 },
  { id: 'firstDeck', group: 'creation', metric: 'decksCreated', goal: 1 },
  { id: 'cards100', group: 'creation', metric: 'cardsWritten', goal: 100 },
  { id: 'firstPublication', group: 'explorer', metric: 'decksPublished', goal: 1 },
  { id: 'reached10', group: 'explorer', metric: 'learnersReached', goal: 10 },
  { id: 'reached100', group: 'explorer', metric: 'learnersReached', goal: 100 },
  { id: 'explorer5', group: 'explorer', metric: 'publicDecksUsed', goal: 5 },
];

/** Every badge, earned or not, by group, then in the order they are usually earned. */
export function badgesOf(stats: StudyStats): Badge[] {
  return RULES.map(({ id, group, metric, goal }) => {
    const value = valueOf(stats, metric);
    return { id, group, earned: value >= goal, current: Math.min(value, goal), goal };
  });
}

function valueOf(stats: StudyStats, metric: BadgeMetric): number {
  switch (metric) {
    case 'totalReviews':
    case 'bestStreak':
    case 'studyDays':
      return stats[metric];
    default:
      return stats.milestones[metric];
  }
}
