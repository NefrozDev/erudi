import type { Page, Route } from '@playwright/test';

/** Who the API says is signed in: nobody or a learner. */
export type Session = 'signed-out' | 'learner';

export interface MockOptions {
  session?: Session;
  /** No decks at all: the empty states of home, publish and the study screens. */
  noDecks?: boolean;
  /** The first deck holds no cards. */
  emptyDeck?: boolean;
  /** The Explorer finds nothing. */
  noResults?: boolean;
  /** Six cards to study instead of two: enough for Plic's scene, every five known answers. */
  longSession?: boolean;
  /** Other learners suggested corrections of the first deck's cards. */
  suggestions?: boolean;
  /** The first deck's cards were copied from the Explorer: their text is the author's. */
  copied?: boolean;
  /** The intro was already seen on this device, so signing out leads to the sign-in screen. */
  introSeen?: boolean;
}

const user = {
  id: 'u1',
  username: 'Nefroz',
  email: 'nefroz@example.com',
};

const decks = [
  {
    id: 'd1',
    name: 'Anglais : verbes irréguliers',
    cardCount: 3,
    dueCount: 2,
    level: 2,
    published: true,
    masteredCount: 1,
    suggestionCount: 0,
  },
  {
    id: 'd2',
    name: 'Code de la route',
    cardCount: 2,
    dueCount: 0,
    level: 4,
    published: false,
    masteredCount: 2,
    suggestionCount: 0,
  },
];

const ownCards = [
  { id: 'c1', deckId: 'd1', front: 'to be', back: 'être', box: 1, source: null },
  { id: 'c2', deckId: 'd1', front: 'to have', back: 'avoir', box: 2, source: null },
  { id: 'c3', deckId: 'd1', front: 'to go', back: 'aller', box: 3, source: null },
];

const publicDeck = {
  id: 'p1',
  title: 'Capitales européennes',
  category: 'studies',
  author: 'Ada',
  cardCount: 40,
  useCount: 2300,
};

/** Answers every /api call the app makes, like the real API would for these data. */
export async function mockApi(page: Page, options: MockOptions = {}): Promise<void> {
  const session = options.session ?? 'learner';
  const cards = ownCards.map((c) =>
    options.copied ? { ...c, source: { deckId: 'p1', cardId: `p${c.id}` } } : c,
  );
  const myDecks = options.noDecks
    ? []
    : decks.map((d) => (options.suggestions && d.id === 'd1' ? { ...d, suggestionCount: 2 } : d));

  if (options.introSeen ?? true) {
    await page.addInitScript(() => localStorage.setItem('erudi.onboarding-seen', 'true'));
  }

  const studied = () =>
    options.longSession
      ? Array.from({ length: 6 }, (_, i) => ({ ...cards[i % cards.length], id: `s${i + 1}` }))
      : cards.slice(0, 2);

  await page.route('**/api/**', async (route: Route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const method = request.method();
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    const notFound = () =>
      route.fulfill({
        status: 404,
        contentType: 'application/problem+json',
        body: JSON.stringify({ title: 'Not Found', status: 404 }),
      });

    if (pathname === '/api/auth/session') {
      return session === 'signed-out' ? route.fulfill({ status: 401 }) : json(user);
    }
    if (pathname === '/api/auth/logout') return json({ redirectTo: '/sign-in' });

    if (pathname === '/api/decks' && method === 'GET') return json(myDecks);
    if (pathname === '/api/decks' && method === 'POST') return json({ ...decks[0], id: 'd9' }, 201);

    const deck = /^\/api\/decks\/([^/]+)(\/.*)?$/.exec(pathname);
    if (deck) {
      const found = myDecks.find((d) => d.id === decodeURIComponent(deck[1]));
      if (!found) return notFound();
      const rest = deck[2] ?? '';
      if (rest === '') return json(found);
      if (rest === '/cards' && method === 'GET') {
        const own = options.emptyDeck && found.id === 'd1' ? [] : cards;
        return json(own.map(({ id, front, box }) => ({ id, front, box })));
      }
      if (rest === '/cards' && method === 'POST') return json(cards[0], 201);
      if (rest === '/suggestions') {
        return json(
          options.suggestions && found.id === 'd1'
            ? [
                {
                  id: 'g1',
                  cardId: 'c2',
                  currentFront: 'to have',
                  currentBack: 'avoir',
                  front: 'to have',
                  back: 'avoir, posséder',
                  author: 'marie',
                  suggestedAt: '2026-11-17T10:00:00Z',
                },
                {
                  id: 'g2',
                  cardId: 'c3',
                  currentFront: 'to go',
                  currentBack: 'aller',
                  front: 'to go (went, gone)',
                  back: 'aller',
                  author: 'paul',
                  suggestedAt: '2026-11-18T08:00:00Z',
                },
              ]
            : [],
        );
      }
      if (rest.endsWith('/accept')) return json(cards[1]);
      if (rest === '/publication' && method === 'GET') {
        return found.published
          ? json({
              title: 'Verbes irréguliers',
              category: 'languages',
              description: 'Les 100 verbes les plus courants.',
              publishedAt: '2026-10-01T08:00:00Z',
              updatedAt: '2026-11-01T08:00:00Z',
            })
          : notFound();
      }
      return json(null);
    }

    const card = /^\/api\/cards\/([^/]+)$/.exec(pathname);
    if (card) {
      const found = cards.find((c) => c.id === decodeURIComponent(card[1]));
      return found ? json(found) : notFound();
    }

    if (pathname === '/api/study/summary') {
      return json(
        options.noDecks
          ? {
              reviewedToday: 0,
              dueCount: 0,
              boxes: [0, 0, 0, 0, 0],
              secondsPerCard: 10,
              currentStreak: 0,
            }
          : {
              reviewedToday: 4,
              dueCount: 2,
              boxes: [1, 1, 1, 0, 2],
              secondsPerCard: 9,
              currentStreak: 3,
            },
      );
    }
    if (pathname === '/api/study/stats') {
      const lastDays = Array.from({ length: 14 }, (_, i) => ({
        day: `2026-11-${String(5 + i).padStart(2, '0')}`,
        reviews: options.noDecks ? 0 : (i * 7) % 12,
        known: options.noDecks ? 0 : (i * 5) % 7,
      }));
      return json(
        options.noDecks
          ? {
              currentStreak: 0,
              bestStreak: 0,
              studiedToday: false,
              studyDays: 0,
              totalReviews: 0,
              successRate: null,
              cardCount: 0,
              masteredCount: 0,
              suggestionCount: 0,
              lastDays,
              secondsPerCard: 10,
              milestones: {
                reachedLastBox: 0,
                bestKnownRun: 0,
                earlyAnswers: 0,
                lateAnswers: 0,
                decksCreated: 0,
                cardsWritten: 0,
                decksPublished: 0,
                learnersReached: 0,
                publicDecksUsed: 0,
              },
            }
          : {
              currentStreak: 3,
              bestStreak: 8,
              studiedToday: true,
              studyDays: 21,
              totalReviews: 2300,
              successRate: 76,
              cardCount: 5,
              masteredCount: 2,
              suggestionCount: 0,
              lastDays,
              secondsPerCard: 9,
              milestones: {
                reachedLastBox: 3,
                bestKnownRun: 14,
                earlyAnswers: 0,
                lateAnswers: 2,
                decksCreated: 2,
                cardsWritten: 48,
                decksPublished: 1,
                learnersReached: 12,
                publicDecksUsed: 3,
              },
            },
      );
    }
    const deckStats = /^\/api\/study\/decks\/([^/]+)\/stats$/.exec(pathname);
    if (deckStats) {
      const found = myDecks.find((d) => d.id === decodeURIComponent(deckStats[1]));
      if (!found) return notFound();
      return json({
        boxes: [1, 1, 1, 0, 0],
        totalReviews: 42,
        successRate: 64,
        lastStudiedOn: '2026-11-15',
        secondsPerCard: 9,
      });
    }
    if (pathname === '/api/study/quiz' || pathname === '/api/study/practice') {
      return json(options.noDecks ? [] : studied().map((c) => ({ ...c, deckName: decks[0].name })));
    }
    if (pathname === '/api/study/answers') {
      // As the API does: one box up when known, back to box 1 otherwise.
      const { cardId, knew } = request.postDataJSON() as { cardId: string; knew: boolean };
      const box = studied().find((c) => c.id === cardId)?.box ?? 1;
      return json({ box: knew ? Math.min(box + 1, 5) : 1, dueOn: '2026-11-12' });
    }

    if (pathname === '/api/explore') return json(options.noResults ? [] : [publicDeck]);
    const explore = /^\/api\/explore\/([^/]+)(\/.*)?$/.exec(pathname);
    if (explore) {
      if (decodeURIComponent(explore[1]) !== publicDeck.id) return notFound();
      const rest = explore[2] ?? '';
      if (rest === '') {
        return json({
          ...publicDeck,
          description: 'Les capitales des pays d’Europe.',
          updatedAt: '2026-11-01T08:00:00Z',
          preview: { front: 'Belgique', back: 'Bruxelles' },
          isMine: false,
          bestScore: 80,
        });
      }
      if (rest === '/test') {
        return json([
          { id: 't1', deckName: publicDeck.title, front: 'Belgique', back: 'Bruxelles' },
          { id: 't2', deckName: publicDeck.title, front: 'Irlande', back: 'Dublin' },
        ]);
      }
      if (rest === '/results') return json({ score: 50, bestScore: 80 });
      // The copy opens as d1, a deck the mock knows.
      if (rest === '/copies') return json(decks[0], 201);
      if (rest === '/reports') return route.fulfill({ status: 204 });
      if (rest.endsWith('/suggestions')) return route.fulfill({ status: 204 });
    }

    return notFound();
  });
}
