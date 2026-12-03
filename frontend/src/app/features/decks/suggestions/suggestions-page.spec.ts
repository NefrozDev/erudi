import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { buttonNamed, query, settle, textOf } from '../../../../testing/dom';
import { Card, DecksApi, Suggestion } from '../../../core/decks/decks-api';
import { SuggestionsPage } from './suggestions-page';

describe('SuggestionsPage', () => {
  const suggestions: Suggestion[] = [
    {
      id: 's1',
      cardId: 'c1',
      currentFront: 'Belgique',
      currentBack: 'Anvers',
      front: 'Belgique',
      back: 'Bruxelles',
      author: 'marie',
      suggestedAt: '2026-11-17T10:00:00Z',
    },
    {
      id: 's2',
      cardId: 'c2',
      currentFront: 'Irlande',
      currentBack: 'Dublin',
      front: 'Irlande (Éire)',
      back: 'Dublin',
      author: 'paul',
      suggestedAt: '2026-11-18T08:00:00Z',
    },
  ];
  const card: Card = { id: 'c1', deckId: 'd1', front: 'Belgique', back: 'Bruxelles', box: 3, source: null };
  const api = {
    suggestions: vi.fn<(deckId: string) => Observable<Suggestion[]>>(),
    acceptSuggestion: vi.fn<(deckId: string, id: string) => Observable<Card>>(),
    refuseSuggestion: vi.fn<(deckId: string, id: string) => Observable<void>>(),
  };
  let fixture: ComponentFixture<SuggestionsPage>;
  let host: HTMLElement;

  beforeEach(() => {
    api.suggestions.mockReset().mockReturnValue(of(suggestions));
    api.acceptSuggestion.mockReset().mockReturnValue(of(card));
    api.refuseSuggestion.mockReset().mockReturnValue(of(undefined));
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 18, 12, 0));
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: DecksApi, useValue: api }],
    });
  });

  afterEach(() => vi.useRealTimers());

  async function render(): Promise<void> {
    fixture = TestBed.createComponent(SuggestionsPage);
    fixture.componentRef.setInput('deckId', 'd1');
    host = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  }

  function items(): HTMLElement[] {
    return [...host.querySelectorAll<HTMLElement>('.suggestion')];
  }

  function clean(text: string | null | undefined): string {
    return (text ?? '').replace(/\s+/g, ' ').trim();
  }

  /** "Accepter" or "Refuser", followed in the button by its hidden description. */
  function action(item: HTMLElement, verb: 'Accepter' | 'Refuser'): HTMLButtonElement {
    return [...item.querySelectorAll('button')].find((button) =>
      clean(button.textContent).startsWith(verb),
    )!;
  }

  async function click(button: HTMLButtonElement): Promise<void> {
    button.click();
    await settle(fixture);
  }

  it('should load the suggestions once and show each one before and after', async () => {
    await render();

    expect(api.suggestions).toHaveBeenCalledExactlyOnceWith('d1');
    expect(textOf(host, 'h1')).toBe('Corrections proposées');
    expect(query(host, '.back-link').getAttribute('href')).toBe('/decks/d1');
    const [first, second] = items();
    expect(textOf(first, '.suggestion__by')).toBe('Par marie, hier');
    const [front, back] = [...first.querySelectorAll('.suggestion__side')];
    expect(clean(front.textContent)).toBe('Recto Belgique (inchangé)');
    expect(clean(query(back, 'del').textContent)).toBe('Avant : Anvers');
    expect(clean(query(back, 'ins').textContent)).toBe('Après : Bruxelles');
    expect(textOf(second, '.suggestion__by')).toBe("Par paul, aujourd’hui");
    expect(second.querySelectorAll('del')).toHaveLength(1);
  });

  it('should name each button after its suggestion for screen readers', async () => {
    await render();

    expect(clean(action(items()[0], 'Accepter').textContent)).toBe(
      'Accepter la correction de marie sur « Belgique »',
    );
  });

  it('should accept a suggestion once, then drop it and say so', async () => {
    const pending = new Subject<Card>();
    api.acceptSuggestion.mockReturnValue(pending);
    await render();

    await click(action(items()[0], 'Accepter'));
    expect(action(items()[1], 'Refuser').disabled).toBe(true);
    await click(action(items()[0], 'Accepter'));
    pending.next(card);
    pending.complete();
    await settle(fixture);

    expect(api.acceptSuggestion).toHaveBeenCalledExactlyOnceWith('d1', 's1');
    expect(api.refuseSuggestion).not.toHaveBeenCalled();
    expect(items()).toHaveLength(1);
    expect(textOf(host, '.suggestions-page__status')).toBe(
      'Correction acceptée : la carte est à jour.',
    );
    expect(query(host, '.suggestions-page__status').getAttribute('role')).toBe('status');
    expect(api.suggestions).toHaveBeenCalledTimes(1);
  });

  it('should refuse a suggestion, then show Plic once none is left', async () => {
    api.suggestions.mockReturnValue(of([suggestions[1]]));
    await render();

    await click(action(items()[0], 'Refuser'));

    expect(api.refuseSuggestion).toHaveBeenCalledExactlyOnceWith('d1', 's2');
    expect(api.acceptSuggestion).not.toHaveBeenCalled();
    expect(items()).toHaveLength(0);
    expect(textOf(host, '.state-card__title')).toBe('Aucune correction en attente');
    expect(textOf(host, '.suggestions-page__status')).toBe('Correction refusée.');
  });

  it('should reload the list when the suggestion is already gone', async () => {
    api.acceptSuggestion.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    await render();
    api.suggestions.mockReturnValue(of([suggestions[1]]));

    await click(action(items()[0], 'Accepter'));

    expect(api.suggestions).toHaveBeenCalledTimes(2);
    expect(items()).toHaveLength(1);
    expect(textOf(host, '.suggestions-page__status')).toBe("Cette correction n'existe plus.");
  });

  it('should keep a suggestion whose action failed, with an error next to it', async () => {
    api.refuseSuggestion.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    await render();

    await click(action(items()[1], 'Refuser'));

    expect(items()).toHaveLength(2);
    expect(items()[0].querySelector('[role="alert"]')).toBeNull();
    expect(textOf(items()[1], '[role="alert"]')).toBe(
      "L'action a échoué. Réessaie dans un instant.",
    );
    expect(action(items()[1], 'Refuser').disabled).toBe(false);
    expect(textOf(host, '.suggestions-page__status')).toBe('');
  });

  it('should say when the deck is not the learner’s', async () => {
    api.suggestions.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    await render();

    expect(textOf(host, '.state-card__title')).toBe('Paquet introuvable');
    expect(host.querySelector('.suggestion')).toBeNull();
  });

  it('should explain a loading failure and load again on demand', async () => {
    api.suggestions.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));
    await render();

    expect(textOf(host, '.alert--retry p')).toBe('Impossible de charger cette page. Vérifie ta connexion.');
    await click(buttonNamed(host, 'Réessayer'));

    expect(api.suggestions).toHaveBeenCalledTimes(2);
    expect(items()).toHaveLength(2);
  });
});
