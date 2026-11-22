import { Milestones, StudyStats } from '../../core/study/study-api';
import { BADGE_GROUPS, badgesOf } from './badges';

describe('badgesOf', () => {
  const noMilestones: Milestones = {
    reachedLastBox: 0,
    bestKnownRun: 0,
    earlyAnswers: 0,
    lateAnswers: 0,
    decksCreated: 0,
    cardsWritten: 0,
    decksPublished: 0,
    learnersReached: 0,
    publicDecksUsed: 0,
  };
  const stats = (
    overrides: Partial<StudyStats> = {},
    milestones: Partial<Milestones> = {},
  ): StudyStats => ({
    currentStreak: 0,
    bestStreak: 0,
    studiedToday: false,
    studyDays: 0,
    totalReviews: 0,
    successRate: null,
    cardCount: 0,
    masteredCount: 0,
    lastDays: [],
    secondsPerCard: 10,
    milestones: { ...noMilestones, ...milestones },
    ...overrides,
  });
  const badge = (all: ReturnType<typeof badgesOf>, id: string) => all.find((b) => b.id === id);

  it('should list every badge once, grouped in the order of the groups', () => {
    const all = badgesOf(stats());

    expect(new Set(all.map((b) => b.id)).size).toBe(all.length);
    const groupOrder = all.map((b) => BADGE_GROUPS.indexOf(b.group));
    expect(groupOrder).toEqual([...groupOrder].sort((a, b) => a - b));
    expect(all.every((b) => !b.earned && b.current === 0)).toBe(true);
  });

  it('should earn a badge exactly at its goal, not one below', () => {
    expect(badge(badgesOf(stats({}, { bestKnownRun: 9 })), 'perfectRun')).toMatchObject({
      earned: false,
      current: 9,
      goal: 10,
    });
    expect(badge(badgesOf(stats({}, { bestKnownRun: 10 })), 'perfectRun')?.earned).toBe(true);
  });

  it('should cap the progress at the goal', () => {
    expect(badge(badgesOf(stats({ totalReviews: 7400 })), 'answers5000')).toMatchObject({
      earned: true,
      current: 5000,
      goal: 5000,
    });
  });

  it('should read each milestone into its own badges', () => {
    const all = badgesOf(
      stats(
        {},
        {
          reachedLastBox: 1,
          earlyAnswers: 1,
          lateAnswers: 1,
          decksCreated: 1,
          decksPublished: 1,
          learnersReached: 10,
          publicDecksUsed: 5,
          cardsWritten: 100,
        },
      ),
    );

    expect(all.filter((b) => b.earned).map((b) => b.id)).toEqual([
      'earlyBird',
      'nightOwl',
      'lastBox1',
      'firstDeck',
      'cards100',
      'firstPublication',
      'reached10',
      'explorer5',
    ]);
    expect(badge(all, 'reached100')).toMatchObject({ earned: false, current: 10 });
  });
});
