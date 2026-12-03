import { expect, type Page } from '@playwright/test';
import { mockApi, type MockOptions } from './mock-api';

export interface Screen {
  name: string;
  url: string;
  mock?: MockOptions;
  /** Brings the screen to the state to check, once it has loaded. */
  act?: (page: Page) => Promise<void>;
}

// Every screen, in each of its states that shows something different.
export const screens: Screen[] = [
  {
    name: 'intro, first slide',
    url: '/welcome',
    mock: { session: 'signed-out', introSeen: false },
  },
  {
    name: 'intro, last slide',
    url: '/welcome',
    mock: { session: 'signed-out', introSeen: false },
    act: async (page) => {
      await page.getByRole('button', { name: 'Suivant' }).click();
      await page.getByRole('button', { name: 'Suivant' }).click();
    },
  },
  { name: 'sign-in', url: '/sign-in', mock: { session: 'signed-out' } },
  { name: 'sign-in cancelled', url: '/sign-in?signIn=cancelled', mock: { session: 'signed-out' } },
  { name: 'home', url: '/' },
  { name: 'home without decks', url: '/', mock: { noDecks: true } },
  {
    name: 'home, managing decks',
    url: '/',
    act: async (page) => {
      await page.getByRole('button', { name: 'Gérer' }).click();
      await page.getByRole('button', { name: 'Supprimer « Code de la route »' }).click();
    },
  },
  { name: 'explore', url: '/explore' },
  { name: 'explore without results', url: '/explore?q=zzz', mock: { noResults: true } },
  { name: 'progress', url: '/progress' },
  { name: 'progress without decks', url: '/progress', mock: { noDecks: true } },
  { name: 'settings', url: '/settings' },
  { name: 'new deck', url: '/decks/new' },
  {
    name: 'new deck with an error',
    url: '/decks/new',
    act: async (page) => {
      await page.getByRole('button', { name: 'Enregistrer' }).click();
    },
  },
  { name: 'deck', url: '/decks/d1' },
  { name: 'empty deck', url: '/decks/d1', mock: { emptyDeck: true } },
  {
    name: 'deck, deleting',
    url: '/decks/d1',
    act: async (page) => {
      await page.getByRole('button', { name: 'Supprimer le paquet' }).click();
    },
  },
  { name: 'deck not found', url: '/decks/nope' },
  { name: 'deck with corrections waiting', url: '/decks/d1', mock: { suggestions: true } },
  { name: 'corrections', url: '/decks/d1/suggestions', mock: { suggestions: true } },
  {
    name: 'corrections, one accepted',
    url: '/decks/d1/suggestions',
    mock: { suggestions: true },
    act: async (page) => {
      await page.getByRole('button', { name: /^Accepter la correction de marie/ }).click();
      await expect(page.getByRole('status')).toHaveText(/Correction acceptée/);
    },
  },
  { name: 'corrections, none waiting', url: '/decks/d1/suggestions' },
  { name: 'edit deck', url: '/decks/d1/edit' },
  {
    name: 'edit deck, deleting',
    url: '/decks/d1/edit',
    act: async (page) => {
      await page.getByRole('button', { name: 'Supprimer le paquet' }).click();
    },
  },
  { name: 'new card', url: '/decks/d1/cards/new' },
  { name: 'edit card', url: '/decks/d1/cards/c1' },
  { name: 'copied card', url: '/decks/d1/cards/c1', mock: { copied: true } },
  {
    name: 'copied card, correction sent',
    url: '/decks/d1/cards/c1',
    mock: { copied: true },
    act: async (page) => {
      await page.getByLabel('Verso').fill('être, exister');
      await page.getByRole('button', { name: 'Envoyer' }).click();
      await expect(page.getByText('Merci ! Ta correction est envoyée')).toBeVisible();
    },
  },
  {
    name: 'quiz, suggesting a correction of a copied card',
    url: '/study/quiz',
    mock: { copied: true },
    act: async (page) => {
      await page.getByRole('button', { name: 'Proposer une correction' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
    },
  },
  { name: 'quiz, question', url: '/study/quiz' },
  {
    name: 'quiz, answer',
    url: '/study/quiz',
    act: async (page) => {
      await page.getByRole('button', { name: 'Retourner la carte' }).click();
    },
  },
  {
    name: 'quiz, done',
    url: '/study/quiz',
    act: async (page) => {
      for (let i = 0; i < 2; i++) {
        await page.getByRole('button', { name: 'Retourner la carte' }).click();
        await page.getByRole('button', { name: 'Je savais' }).click();
      }
      await expect(page.getByText('Bravo !')).toBeVisible();
    },
  },
  {
    name: 'quiz, done with failed cards',
    url: '/study/quiz',
    act: async (page) => {
      for (let i = 0; i < 2; i++) {
        await page.getByRole('button', { name: 'Retourner la carte' }).click();
        await page.getByRole('button', { name: 'Je ne savais pas' }).click();
      }
      await expect(page.getByRole('button', { name: 'Revoir les 2 cartes ratées' })).toBeVisible();
    },
  },
  {
    name: 'quiz, correcting a card',
    url: '/study/quiz',
    act: async (page) => {
      await page.getByRole('button', { name: 'Modifier la carte' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
    },
  },
  { name: 'quiz, nothing due', url: '/study/quiz', mock: { noDecks: true } },
  { name: 'practice', url: '/study/practice' },
  {
    name: 'practice, no failed card',
    url: '/study/practice?failed=true',
    mock: { noDecks: true },
  },
  { name: 'public deck', url: '/explore/p1' },
  { name: 'public deck not found', url: '/explore/nope' },
  {
    name: 'deck, just copied from the Explorer',
    url: '/explore/p1',
    act: async (page) => {
      await page.getByRole('button', { name: 'Ajouter à mes paquets' }).click();
      await expect(page.getByText('Paquet ajouté !')).toBeVisible();
    },
  },
  { name: 'public test', url: '/explore/p1/test' },
  {
    name: 'public test, suggesting a correction',
    url: '/explore/p1/test',
    act: async (page) => {
      await page.getByRole('button', { name: 'Proposer une correction' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
    },
  },
  {
    name: 'public test, correction sent',
    url: '/explore/p1/test',
    act: async (page) => {
      await page.getByRole('button', { name: 'Proposer une correction' }).click();
      await page.getByLabel('Verso').fill('Bruxelles-Capitale');
      await page.getByRole('button', { name: 'Envoyer' }).click();
      await expect(page.getByText('Merci ! Ta correction est envoyée')).toBeVisible();
    },
  },
  { name: 'report', url: '/explore/p1/report' },
  {
    name: 'report with an error',
    url: '/explore/p1/report',
    act: async (page) => {
      await page.getByRole('button', { name: 'Envoyer le signalement' }).click();
    },
  },
  {
    name: 'report sent',
    url: '/explore/p1/report',
    act: async (page) => {
      await page.getByText('Réponses fausses').click();
      await page.getByRole('button', { name: 'Envoyer le signalement' }).click();
      await expect(page.getByText('Merci pour ton signalement')).toBeVisible();
    },
  },
  { name: 'publish', url: '/publish' },
  { name: 'publish, published deck', url: '/publish?deckId=d1' },
  { name: 'publish without decks', url: '/publish', mock: { noDecks: true } },
];

/** Opens the screen with its mocked data and brings it to its state, ready to check. */
export async function openScreen(page: Page, screen: Screen): Promise<void> {
  await mockApi(page, screen.mock);
  await page.goto(screen.url);
  // Every screen has a heading; on the study card it is only for screen readers.
  await expect(page.locator('h1, h2').first()).toBeAttached();
  await screen.act?.(page);
  await page.waitForLoadState('networkidle');
}
