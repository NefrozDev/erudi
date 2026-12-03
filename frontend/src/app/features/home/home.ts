import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { AuthStore } from '../../core/auth/auth-store';
import { Deck, DecksApi } from '../../core/decks/decks-api';
import { StudyApi, StudySummary } from '../../core/study/study-api';
import { countKey } from '../../shared/i18n/count-key';
import { Duration, sessionDuration } from '../../shared/i18n/duration';
import { BoxMeter } from '../../shared/ui/box-meter/box-meter';
import { DeleteConfirmation } from '../../shared/ui/delete-confirmation/delete-confirmation';
import { deleteDeck } from '../decks/deck-deletion';
import { Plic } from '../../shared/ui/plic/plic';

type DeckTone = 'violet' | 'yellow' | 'mint' | 'coral';

const TONES: readonly DeckTone[] = ['violet', 'yellow', 'mint', 'coral'];

interface DailyGoal {
  reviewed: number;
  /** Today's answers plus the cards still due. */
  goal: number;
  due: number;
  percent: number;
  progressKey: string;
  /** Without anything due: the day is done, or there was nothing to do. */
  restKey: string;
  startKey: string;
  /** How long the cards still due take at the learner's pace. */
  duration: Duration;
  streak: number;
  streakKey: string;
}

interface DeckRow {
  id: string;
  name: string;
  initial: string;
  tone: DeckTone;
  statusKey: string;
  dueCount: number;
  level: number;
  published: boolean;
  suggestionCount: number;
  suggestionKey: string;
}

/**
 * Screen 7: the daily goal, which starts the quiz, and the learner's decks. "Gérer" shows a
 * delete button under each deck.
 */
@Component({
  selector: 'app-home',
  imports: [BoxMeter, DeleteConfirmation, Plic, RouterLink, TranslocoPipe],
  templateUrl: './home.html',
  styleUrl: './home.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {
  private readonly auth = inject(AuthStore);
  private readonly decksApi = inject(DecksApi);
  private readonly studyApi = inject(StudyApi);
  private readonly injector = inject(Injector);

  protected readonly username = computed(() => this.auth.user()?.username ?? '');
  protected readonly decks = rxResource({ stream: () => this.decksApi.list() });
  // Not critical: without it the goal card stays hidden, and the decks still lead to a quiz.
  protected readonly summary = rxResource({ stream: () => this.studyApi.summary() });
  protected readonly goal = computed(() =>
    this.summary.hasValue() ? toGoal(this.summary.value()) : null,
  );
  protected readonly rows = computed(() =>
    this.decks.hasValue() ? this.decks.value().map(toRow) : [],
  );

  protected readonly managing = signal(false);
  /** The deck being deleted, then the one whose deletion failed. */
  protected readonly deletingId = signal<string | null>(null);
  protected readonly failedId = signal<string | null>(null);
  /** Read out once a deck is gone: its row disappears silently otherwise. */
  protected readonly deletedName = signal<string | null>(null);

  private readonly manageButton = viewChild<ElementRef<HTMLButtonElement>>('manageButton');

  protected toggleManaging(): void {
    this.managing.update((managing) => !managing);
    this.failedId.set(null);
    this.deletedName.set(null);
  }

  protected async delete(deck: DeckRow): Promise<void> {
    this.failedId.set(null);
    this.deletedName.set(null);
    this.deletingId.set(deck.id);
    const deleted = await deleteDeck(this.decksApi, deck.id);
    this.deletingId.set(null);
    if (!deleted) {
      this.failedId.set(deck.id);
      return;
    }

    this.deletedName.set(deck.name);
    // Its cards leave the goal and the boxes too.
    this.decks.reload();
    this.summary.reload();
    // The pressed button is gone with its row: the keyboard carries on from "Terminé".
    afterNextRender(() => this.manageButton()?.nativeElement.focus(), { injector: this.injector });
  }
}

/** Hidden until there are cards: the deck list explains how to start. */
function toGoal({
  reviewedToday,
  dueCount,
  boxes,
  secondsPerCard,
  currentStreak,
}: StudySummary): DailyGoal | null {
  if (boxes.every((count) => count === 0)) {
    return null;
  }

  const goal = reviewedToday + dueCount;
  return {
    reviewed: reviewedToday,
    goal,
    due: dueCount,
    percent: goal === 0 ? 0 : Math.round((100 * reviewedToday) / goal),
    progressKey: countKey('home.goal.progress', goal),
    restKey: reviewedToday > 0 ? 'home.goal.allDone' : 'home.goal.nothingDue',
    startKey: reviewedToday > 0 ? 'home.goal.continue' : 'home.goal.start',
    duration: sessionDuration(dueCount, secondsPerCard),
    streak: currentStreak,
    streakKey: countKey('progress.streak.days', currentStreak),
  };
}

function toRow(deck: Deck): DeckRow {
  return {
    id: deck.id,
    name: deck.name,
    // Array.from splits by code point, so a deck named with an emoji keeps it whole.
    initial: (Array.from(deck.name.trim())[0] ?? '?').toLocaleUpperCase('fr'),
    tone: toneOf(deck.id),
    statusKey: statusKey(deck),
    dueCount: deck.dueCount,
    level: deck.level,
    published: deck.published,
    suggestionCount: deck.suggestionCount,
    suggestionKey: countKey('decks.suggestionCount', deck.suggestionCount),
  };
}

function statusKey(deck: Deck): string {
  if (deck.cardCount === 0) {
    return 'home.deckStatus.empty';
  }
  return deck.dueCount === 0
    ? 'home.deckStatus.upToDate'
    : countKey('home.deckStatus.due', deck.dueCount);
}

/** Derived from the id, so a deck keeps its colour when others are added or removed. */
function toneOf(id: string): DeckTone {
  let hash = 0;
  for (const character of id) {
    hash = (hash * 31 + (character.codePointAt(0) ?? 0)) >>> 0;
  }
  return TONES[hash % TONES.length];
}
