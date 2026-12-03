import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import { httpStatus } from '../../../core/api/api-errors';
import { DecksApi, Suggestion } from '../../../core/decks/decks-api';
import { relativeDay } from '../../../shared/i18n/relative-day';
import { Plic } from '../../../shared/ui/plic/plic';

interface SideRow {
  label: string;
  current: string;
  suggested: string;
  changed: boolean;
}

interface SuggestionRow extends Suggestion {
  when: string;
  sides: SideRow[];
}

/**
 * The corrections other learners suggested on the learner's public deck, each accepted (the
 * card takes the text and keeps its box) or refused in one click.
 */
@Component({
  selector: 'app-suggestions-page',
  imports: [Plic, RouterLink, TranslocoPipe],
  templateUrl: './suggestions-page.html',
  styleUrl: './suggestions-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SuggestionsPage {
  private readonly api = inject(DecksApi);
  private readonly language = inject(TranslocoService).getActiveLang();

  /** From the route (`decks/:deckId/suggestions`). */
  readonly deckId = input.required<string>();

  protected readonly suggestions = rxResource({
    params: () => this.deckId(),
    stream: ({ params }) => this.api.suggestions(params),
  });
  protected readonly notFound = computed(() => httpStatus(this.suggestions.error()) === 404);

  /** Accepted or refused here: they leave the list without reloading it. */
  private readonly handled = signal<ReadonlySet<string>>(new Set());
  protected readonly busyId = signal<string | null>(null);
  protected readonly failed = signal<{ id: string; message: string } | null>(null);
  /** Read out after each action, as its row disappears. */
  protected readonly announcement = signal<string | null>(null);

  protected readonly rows = computed<SuggestionRow[]>(() => {
    if (!this.suggestions.hasValue()) {
      return [];
    }
    const now = new Date();
    return this.suggestions
      .value()
      .filter((suggestion) => !this.handled().has(suggestion.id))
      .map((suggestion) => ({
        ...suggestion,
        when: relativeDay(new Date(suggestion.suggestedAt), now, this.language),
        sides: [
          side('suggestions.front', suggestion.currentFront, suggestion.front),
          side('suggestions.back', suggestion.currentBack, suggestion.back),
        ],
      }));
  });

  protected accept(suggestion: Suggestion): Promise<void> {
    return this.act(suggestion, 'suggestions.accepted', () =>
      firstValueFrom(this.api.acceptSuggestion(this.deckId(), suggestion.id)),
    );
  }

  protected refuse(suggestion: Suggestion): Promise<void> {
    return this.act(suggestion, 'suggestions.refused', () =>
      firstValueFrom(this.api.refuseSuggestion(this.deckId(), suggestion.id)),
    );
  }

  private async act(
    suggestion: Suggestion,
    done: string,
    request: () => Promise<unknown>,
  ): Promise<void> {
    if (this.busyId() !== null) {
      return;
    }
    this.busyId.set(suggestion.id);
    this.failed.set(null);
    this.announcement.set(null);
    try {
      await request();
      this.handled.update((ids) => new Set(ids).add(suggestion.id));
      this.announcement.set(done);
    } catch (error) {
      if (httpStatus(error) === 404) {
        // Already handled, or its card deleted: the list catches up.
        this.announcement.set('suggestions.gone');
        this.suggestions.reload();
      } else {
        this.failed.set({ id: suggestion.id, message: 'suggestions.actionError' });
      }
    } finally {
      this.busyId.set(null);
    }
  }
}

function side(label: string, current: string, suggested: string): SideRow {
  return { label, current, suggested, changed: current !== suggested };
}
