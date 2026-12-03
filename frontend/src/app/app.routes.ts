import { inject } from '@angular/core';
import { Routes } from '@angular/router';
import { signedInGuard, signedOutGuard } from './core/auth/auth-guards';
import { SYNAPSE_TERMS_URL } from './core/auth/synapse-account';
import { BROWSER_LOCATION } from './core/browser/browser-location';

export const routes: Routes = [
  {
    path: 'welcome',
    title: 'titles.welcome',
    canActivate: [signedOutGuard],
    loadComponent: () => import('./features/onboarding/intro').then((m) => m.Intro),
  },
  {
    path: 'sign-in',
    title: 'titles.signIn',
    canActivate: [signedOutGuard],
    loadComponent: () => import('./features/auth/sign-in/sign-in').then((m) => m.SignIn),
  },
  // Erudi's own terms, once asked for there, gave way to the Synapse account's.
  { path: 'accept-terms', redirectTo: '' },
  // Accounts, passwords and their recovery moved to the Synapse account.
  { path: 'sign-up', redirectTo: 'sign-in' },
  { path: 'forgot-password', redirectTo: 'sign-in' },
  { path: 'reset-password', redirectTo: 'sign-in' },
  {
    // The terms of every Synapse app, Erudi's included, live with the account.
    path: 'terms',
    canActivate: [
      () => {
        inject(BROWSER_LOCATION).assign(inject(SYNAPSE_TERMS_URL));
        return false;
      },
    ],
    children: [],
  },
  {
    path: '',
    canActivate: [signedInGuard],
    children: [
      {
        path: '',
        loadComponent: () => import('./features/shell/tab-shell').then((m) => m.TabShell),
        children: [
          {
            path: '',
            pathMatch: 'full',
            title: 'titles.home',
            loadComponent: () => import('./features/home/home').then((m) => m.Home),
          },
          {
            path: 'explore',
            title: 'titles.explore',
            loadComponent: () =>
              import('./features/explore/explore-page/explore-page').then((m) => m.ExplorePage),
          },
          {
            path: 'progress',
            title: 'titles.progress',
            loadComponent: () => import('./features/progress/progress').then((m) => m.Progress),
          },
          {
            path: 'settings',
            title: 'titles.settings',
            loadComponent: () => import('./features/settings/settings').then((m) => m.Settings),
          },
        ],
      },
      // Full-screen pages, without the bottom bar (screens 8 to 12, 15 and 16).
      {
        path: 'study/quiz',
        title: 'titles.quiz',
        data: { mode: 'quiz' },
        loadComponent: () => import('./features/study/study-session').then((m) => m.StudySession),
      },
      {
        path: 'study/practice',
        title: 'titles.practice',
        data: { mode: 'practice' },
        loadComponent: () => import('./features/study/study-session').then((m) => m.StudySession),
      },
      {
        path: 'decks/new',
        title: 'titles.newDeck',
        loadComponent: () => import('./features/decks/deck-form/deck-form').then((m) => m.DeckForm),
      },
      {
        path: 'decks/:deckId',
        title: 'titles.deck',
        loadComponent: () => import('./features/decks/deck-page/deck-page').then((m) => m.DeckPage),
      },
      {
        path: 'decks/:deckId/suggestions',
        title: 'titles.suggestions',
        loadComponent: () =>
          import('./features/decks/suggestions/suggestions-page').then((m) => m.SuggestionsPage),
      },
      {
        path: 'decks/:deckId/edit',
        title: 'titles.editDeck',
        loadComponent: () => import('./features/decks/deck-form/deck-form').then((m) => m.DeckForm),
      },
      {
        path: 'decks/:deckId/cards/new',
        title: 'titles.newCard',
        loadComponent: () =>
          import('./features/decks/card-editor/card-editor').then((m) => m.CardEditor),
      },
      {
        path: 'decks/:deckId/cards/:cardId',
        title: 'titles.editCard',
        loadComponent: () =>
          import('./features/decks/card-editor/card-editor').then((m) => m.CardEditor),
      },
      {
        path: 'explore/:deckId',
        title: 'titles.publicDeck',
        loadComponent: () =>
          import('./features/explore/public-deck/public-deck').then((m) => m.PublicDeckPage),
      },
      {
        path: 'explore/:deckId/test',
        title: 'titles.test',
        data: { mode: 'test' },
        loadComponent: () => import('./features/study/study-session').then((m) => m.StudySession),
      },
      {
        path: 'explore/:deckId/report',
        title: 'titles.report',
        loadComponent: () =>
          import('./features/explore/report-form/report-form').then((m) => m.ReportForm),
      },
      {
        path: 'publish',
        title: 'titles.publish',
        loadComponent: () =>
          import('./features/explore/publish-form/publish-form').then((m) => m.PublishForm),
      },
      // Deleting the account happens on the Synapse account page.
      { path: 'settings/delete-account', redirectTo: 'settings' },
    ],
  },
  { path: '**', redirectTo: '' },
];
