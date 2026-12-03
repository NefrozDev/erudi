import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

export interface Deck {
  id: string;
  name: string;
  cardCount: number;
  /** Cards the quiz asks today. */
  dueCount: number;
  /** The average box, rounded: 0 for an empty deck, otherwise 1 to 5. */
  level: number;
  /** Shared in the Explorer. */
  published: boolean;
  /** Cards in box 4 or 5. */
  masteredCount: number;
  /** Corrections of its cards that other learners suggested, waiting for the owner. */
  suggestionCount: number;
}

export interface CardSummary {
  id: string;
  front: string;
  box: number;
}

export interface Card {
  id: string;
  deckId: string;
  front: string;
  back: string;
  box: number;
  /** The public card a copied card follows; `null` for the learner's own cards. */
  source: CardSource | null;
}

/**
 * A copied card's text belongs to the public deck's author: the learner suggests corrections
 * there (`ExploreApi.suggest`) instead of editing, and the author's changes reach the copy.
 */
export interface CardSource {
  deckId: string;
  cardId: string;
}

export interface CardContent {
  front: string;
  back: string;
}

/** A correction of one of the learner's public cards, suggested by another learner. */
export interface Suggestion {
  id: string;
  cardId: string;
  /** The card as it is now. */
  currentFront: string;
  currentBack: string;
  /** The card as suggested. */
  front: string;
  back: string;
  /** The username of the learner who suggested it. */
  author: string;
  /** ISO date-time. */
  suggestedAt: string;
}

/**
 * The signed-in learner's decks and cards. Someone else's deck or card answers 404. Ids come
 * from the address bar, so they are encoded before going into a URL.
 */
@Injectable({ providedIn: 'root' })
export class DecksApi {
  private readonly http = inject(HttpClient);

  list(): Observable<Deck[]> {
    return this.http.get<Deck[]>('/api/decks');
  }

  get(deckId: string): Observable<Deck> {
    return this.http.get<Deck>(deckUrl(deckId));
  }

  /** Fails with 409 once the account holds 200 decks. */
  create(name: string): Observable<Deck> {
    return this.http.post<Deck>('/api/decks', { name });
  }

  rename(deckId: string, name: string): Observable<Deck> {
    return this.http.put<Deck>(deckUrl(deckId), { name });
  }

  /** Deletes the deck's cards too. */
  delete(deckId: string): Observable<void> {
    return this.http.delete<void>(deckUrl(deckId));
  }

  /** In creation order. */
  listCards(deckId: string): Observable<CardSummary[]> {
    return this.http.get<CardSummary[]>(`${deckUrl(deckId)}/cards`);
  }

  /** The card starts in box 1. Fails with 409 once the deck holds 2000 cards. */
  addCard(deckId: string, content: CardContent): Observable<Card> {
    return this.http.post<Card>(`${deckUrl(deckId)}/cards`, content);
  }

  getCard(cardId: string): Observable<Card> {
    return this.http.get<Card>(cardUrl(cardId));
  }

  /** The card keeps its box. */
  updateCard(cardId: string, content: CardContent): Observable<Card> {
    return this.http.put<Card>(cardUrl(cardId), content);
  }

  deleteCard(cardId: string): Observable<void> {
    return this.http.delete<void>(cardUrl(cardId));
  }

  /** The corrections other learners suggested on the deck's cards, oldest first. */
  suggestions(deckId: string): Observable<Suggestion[]> {
    return this.http.get<Suggestion[]>(`${deckUrl(deckId)}/suggestions`);
  }

  /** The card takes the suggested text and keeps its box. */
  acceptSuggestion(deckId: string, suggestionId: string): Observable<Card> {
    return this.http.post<Card>(`${suggestionUrl(deckId, suggestionId)}/accept`, null);
  }

  refuseSuggestion(deckId: string, suggestionId: string): Observable<void> {
    return this.http.delete<void>(suggestionUrl(deckId, suggestionId));
  }
}

function suggestionUrl(deckId: string, suggestionId: string): string {
  return `${deckUrl(deckId)}/suggestions/${encodeURIComponent(suggestionId)}`;
}

function deckUrl(deckId: string): string {
  return `/api/decks/${encodeURIComponent(deckId)}`;
}

function cardUrl(cardId: string): string {
  return `/api/cards/${encodeURIComponent(cardId)}`;
}
