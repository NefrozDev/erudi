import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { countKey } from '../../../shared/i18n/count-key';

/** Where an answer sent a card: its box before, and the one it is in now. */
export interface BoxMove {
  from: number;
  to: number;
}

const BOXES = [1, 2, 3, 4, 5] as const;

/** At most this many cards fly; the counts still cover them all. */
export const MAX_FLIGHTS = 15;
/** Seconds between two cards taking off, and the length of a flight. */
export const FLIGHT_STAGGER = 0.15;
export const FLIGHT_SECONDS = 0.9;

/**
 * The end of a quiz (Réviser): the five boxes, and the session's cards flying from their old box
 * to their new one, up in green, down in coral. Then each box shows how many of them it holds.
 * Every flight is over in about three seconds (WCAG 2.2.2), none with reduced motion; the
 * counts are text, so screen readers read where the cards went.
 */
@Component({
  selector: 'app-box-moves',
  imports: [TranslocoPipe],
  templateUrl: './box-moves.html',
  styleUrl: './box-moves.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BoxMoves {
  readonly moves = input.required<readonly BoxMove[]>();

  protected readonly boxes = computed(() =>
    BOXES.map((box) => {
      const count = this.moves().filter((move) => move.to === box).length;
      return { number: box, count, countKey: countKey('study.done.moves.cards', count) };
    }),
  );

  protected readonly flights = computed(() =>
    this.moves()
      .slice(0, MAX_FLIGHTS)
      .map((move, index) => ({
        ...move,
        direction: move.to > move.from ? 'up' : move.to < move.from ? 'down' : 'stay',
        delay: `${(index * FLIGHT_STAGGER).toFixed(2)}s`,
        // Every other card turns the other way, so a stream of them looks less mechanical.
        spin: `${index % 2 === 0 ? -14 : 14}deg`,
      })),
  );

  /** The counts show once the last card has landed. */
  protected readonly revealAt = computed(() => {
    const flights = this.flights().length;
    return `${flights === 0 ? 0 : ((flights - 1) * FLIGHT_STAGGER + FLIGHT_SECONDS).toFixed(2)}s`;
  });
}
