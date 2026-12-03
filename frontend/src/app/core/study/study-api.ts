import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { CardSource } from '../decks/decks-api';

/**
 * `quiz` asks the due cards and moves them between the Leitner boxes; `practice` asks random
 * cards, due or not, and moves nothing.
 */
export type StudyMode = 'quiz' | 'practice';

export interface StudySummary {
  /** Quiz answers given today. */
  reviewedToday: number;
  /** Cards the quiz still asks today, in every deck. */
  dueCount: number;
  /** How many cards each box holds, from box 1 to box 5. */
  boxes: number[];
  /** The learner's usual time on a card, to estimate a session. */
  secondsPerCard: number;
  /** Days in a row with a quiz answer, up to today or yesterday. */
  currentStreak: number;
}

export interface DayActivity {
  /** `yyyy-MM-dd`, the learner's day. */
  day: string;
  /** Quiz answers that day. */
  reviews: number;
  /** Answers "I knew" among them. */
  known: number;
}

/** The learner's whole progress. */
export interface StudyStats {
  currentStreak: number;
  bestStreak: number;
  studiedToday: boolean;
  /** Days with at least one quiz answer. */
  studyDays: number;
  totalReviews: number;
  /** Known answers of the last 30 days in percent; `null` without any. */
  successRate: number | null;
  cardCount: number;
  /** Cards in box 4 or 5. */
  masteredCount: number;
  /** The last 14 days, oldest first, today last. */
  lastDays: DayActivity[];
  secondsPerCard: number;
  milestones: Milestones;
}

/** The figures behind the badges. None of them ever goes down, so a badge once earned stays. */
export interface Milestones {
  /** Quiz answers that moved a card into box 5; a card that climbs back counts again. */
  reachedLastBox: number;
  /** The longest run of quiz answers "I knew" in a row. */
  bestKnownRun: number;
  /** Quiz answers from 5:00 to 6:59, device time. */
  earlyAnswers: number;
  /** Quiz answers from 23:00 to 3:59, device time. */
  lateAnswers: number;
  /** Decks the learner created; copies do not count. */
  decksCreated: number;
  cardsWritten: number;
  decksPublished: number;
  /** Other learners who tested or copied one of the learner's public decks. */
  learnersReached: number;
  /** Other authors' public decks the learner tested or copied. */
  publicDecksUsed: number;
}

export interface DeckStats {
  /** How many of the deck's cards each box holds, from box 1 to box 5. */
  boxes: number[];
  /** Quiz answers about the deck's current cards. */
  totalReviews: number;
  /** Known answers of the last 30 days in percent; `null` without any. */
  successRate: number | null;
  /** `yyyy-MM-dd`; `null` when never asked in a quiz. */
  lastStudiedOn: string | null;
  secondsPerCard: number;
}

export interface StudyCard {
  id: string;
  deckId: string;
  deckName: string;
  front: string;
  back: string;
  box: number;
  /** The public card a copied card follows (see `Card.source`). */
  source: CardSource | null;
}

/** Which cards a session asks. Every deck, at the API's default size, when empty. */
export interface StudyFilter {
  deckId?: string;
  /** 1 to {@link MAX_SESSION_SIZE}. */
  count?: number;
  /** Practice only: the cards of this box. */
  box?: number;
  /** Practice only: the cards whose last quiz answer was "I did not know". */
  failed?: boolean;
}

export interface AnswerResult {
  box: number;
  /** The learner's day the card comes back, as `yyyy-MM-dd`. */
  dueOn: string;
}

@Injectable({ providedIn: 'root' })
export class StudyApi {
  private readonly http = inject(HttpClient);

  summary(): Observable<StudySummary> {
    return this.http.get<StudySummary>('/api/study/summary');
  }

  stats(): Observable<StudyStats> {
    return this.http.get<StudyStats>('/api/study/stats');
  }

  /** Fails with 404 when the deck is not the learner's. */
  deckStats(deckId: string): Observable<DeckStats> {
    return this.http.get<DeckStats>(`/api/study/decks/${encodeURIComponent(deckId)}/stats`);
  }

  /**
   * The most urgent due cards for a quiz, random ones for practice: by default 50 and 20.
   * Fails with 404 when the deck is not the learner's.
   */
  cards(mode: StudyMode, filter: StudyFilter = {}): Observable<StudyCard[]> {
    let params = new HttpParams();
    if (filter.deckId !== undefined) params = params.set('deckId', filter.deckId);
    if (filter.count !== undefined) params = params.set('count', filter.count);
    if (mode === 'practice' && filter.box !== undefined) params = params.set('box', filter.box);
    if (mode === 'practice' && filter.failed) params = params.set('failed', true);
    return this.http.get<StudyCard[]>(`/api/study/${mode}`, { params });
  }

  /** A quiz answer. Fails with 409 when the card was already answered, e.g. in another tab. */
  answer(cardId: string, knew: boolean): Observable<AnswerResult> {
    return this.http.post<AnswerResult>('/api/study/answers', { cardId, knew });
  }
}

/** Which side a session asks: the front (the default), the back, or either, card by card. */
export type CardDirection = 'front' | 'back' | 'mixed';

/** The most due cards a quiz asks by default; the learner can then go on with the next ones. */
export const QUIZ_SIZE = 50;

/** The most cards one session can ask (the API's limit): a whole deck. */
export const MAX_SESSION_SIZE = 2000;

/** The sizes a learner picks from; `all` asks {@link MAX_SESSION_SIZE}. */
export const SESSION_SIZES = [10, 20, 50, 100, 'all'] as const;
export type SessionSize = (typeof SESSION_SIZES)[number];
