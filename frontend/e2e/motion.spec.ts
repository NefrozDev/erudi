import { type Page, expect, test } from '@playwright/test';
import { openScreen, screens } from './support/screens';

// The screens where Plic appears, one per mood or more.
const withPlic = screens.filter((screen) =>
  [
    'intro, first slide',
    'intro, last slide',
    'sign-in',
    'home without decks',
    'deck not found',
    'quiz, nothing due',
    'quiz, done',
  ].includes(screen.name),
);

// The screen's own Plic, not the one beside the brand of a desktop window.
const PLIC = 'app-plic:not(.tab-bar__plic)';

test.describe('Plic stops moving by itself within five seconds (2.2.2)', () => {
  test.use({ reducedMotion: 'no-preference' });

  for (const screen of withPlic) {
    test(screen.name, async ({ page }) => {
      await openScreen(page, screen);

      const ends = await page.evaluate((plic) =>
        (document.querySelector(plic)?.getAnimations({ subtree: true }) ?? []).map(
          (animation) => animation.effect?.getComputedTiming().endTime,
        ),
        PLIC,
      );
      expect(ends.length, 'Plic moves').toBeGreaterThan(0);
      for (const end of ends) {
        expect(Number(end)).toBeLessThanOrEqual(5000);
      }
    });
  }

  test('a click on Plic plays its animation again', async ({ page }) => {
    const [home] = screens.filter((screen) => screen.name === 'home without decks');
    await openScreen(page, home);
    const running = () =>
      page.evaluate(
        (plic) =>
          (document.querySelector(plic)?.getAnimations({ subtree: true }) ?? []).filter(
            (animation) => animation.playState === 'running',
          ).length,
        PLIC,
      );
    await expect.poll(running, { timeout: 7000 }).toBe(0);

    await page.locator(PLIC).click();

    expect(await running()).toBeGreaterThan(0);
  });
});

test.describe('The idle Plic beside the brand', () => {
  test('stops within five seconds on a desktop window, and keeps still with reduced motion', async ({
    browser,
  }) => {
    const [home] = screens.filter((screen) => screen.name === 'home without decks');
    for (const reducedMotion of ['no-preference', 'reduce'] as const) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion });
      await openScreen(page, home);
      const ends = await page.evaluate(() =>
        (document.querySelector('.tab-bar__plic')?.getAnimations({ subtree: true }) ?? []).map(
          (animation) => Number(animation.effect?.getComputedTiming().endTime),
        ),
      );
      if (reducedMotion === 'reduce') {
        expect(ends).toHaveLength(0);
      } else {
        expect(ends.length, 'Plic moves').toBeGreaterThan(0);
        expect(Math.max(...ends)).toBeLessThanOrEqual(5000);
      }
      await page.close();
    }
  });
});

test.describe('Plic keeps still when the device asks for reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  for (const screen of withPlic) {
    test(screen.name, async ({ page }) => {
      await openScreen(page, screen);
      // Even when asked to play again.
      await page.locator(PLIC).dispatchEvent('click');

      const plicAnimations = await page.evaluate(
        (plic) => document.querySelector(plic)?.getAnimations({ subtree: true }).length,
        PLIC,
      );
      expect(plicAnimations).toBe(0);
    });
  }
});

test.describe('Plic celebrates every five known answers', () => {
  const longQuiz = { name: 'quiz, six cards', url: '/study/quiz', mock: { longSession: true } };

  async function answerFiveKnown(page: Page): Promise<void> {
    await openScreen(page, longQuiz);
    for (let i = 0; i < 5; i++) {
      await page.getByRole('button', { name: 'Retourner la carte' }).click();
      await page.getByRole('button', { name: 'Je savais' }).click();
    }
  }

  test.describe('with motion', () => {
    test.use({ reducedMotion: 'no-preference' });

    test('for under five seconds (2.2.2), hidden from assistive tech, then gone', async ({ page }) => {
      await answerFiveKnown(page);
      const scene = page.locator('app-celebration');
      await expect(scene).toHaveAttribute('aria-hidden', 'true');

      const ends = await scene.evaluate((element) =>
        element.getAnimations({ subtree: true }).map((a) => a.effect?.getComputedTiming().endTime),
      );
      expect(ends.length, 'the scene moves').toBeGreaterThan(0);
      for (const end of ends) {
        expect(Number(end)).toBeLessThanOrEqual(5000);
      }
      await expect(scene).toHaveCount(0, { timeout: 5000 });
    });

    test('a click ends it without turning the card; the next one turns it', async ({ page }) => {
      await answerFiveKnown(page);
      const scene = page.locator('app-celebration');
      await expect(scene).toBeVisible();

      // On the card itself: the scene takes the click.
      await page.mouse.click(...(await centreOf(page, 'button.flashcard--front')));

      await expect(scene).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Je savais' })).toHaveCount(0);
      await page.getByRole('button', { name: 'Retourner la carte' }).click();
      await expect(page.getByRole('button', { name: 'Je savais' })).toBeVisible();
    });

    test('Escape ends it too', async ({ page }) => {
      await answerFiveKnown(page);
      const scene = page.locator('app-celebration');
      await expect(scene).toBeVisible();

      await page.keyboard.press('Escape');

      await expect(scene).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Je savais' })).toHaveCount(0);
    });
  });

  test.describe('with reduced motion', () => {
    test.use({ reducedMotion: 'reduce' });

    test('not at all', async ({ page }) => {
      await answerFiveKnown(page);
      await expect(page.getByRole('button', { name: 'Retourner la carte' })).toBeVisible();

      await expect(page.locator('app-celebration')).toHaveCount(0);
    });
  });
});

async function centreOf(page: Page, selector: string): Promise<[number, number]> {
  const box = await page.locator(selector).boundingBox();
  if (box === null) throw new Error(`${selector} is not on screen`);
  return [box.x + box.width / 2, box.y + box.height / 2];
}

test.describe('the end of a quiz shows where the cards went', () => {
  const [done] = screens.filter((screen) => screen.name === 'quiz, done');

  test.describe('with motion', () => {
    test.use({ reducedMotion: 'no-preference' });

    test('the cards fly to their new box within five seconds (2.2.2)', async ({ page }) => {
      await openScreen(page, done);
      const moves = page.locator('app-box-moves');
      await expect(moves.locator('.box-moves__flight')).toHaveCount(2);

      const ends = await moves.evaluate((element) =>
        element.getAnimations({ subtree: true }).map((a) => a.effect?.getComputedTiming().endTime),
      );
      expect(ends.length, 'the cards move').toBeGreaterThan(0);
      for (const end of ends) {
        expect(Number(end)).toBeLessThanOrEqual(5000);
      }
      // Both cards were known: from box 1 to 2 and from 2 to 3.
      await expect(moves.locator('.box-moves__count')).toHaveText([
        '0 carte',
        '1 carte',
        '1 carte',
        '0 carte',
        '0 carte',
      ]);
    });
  });

  test.describe('with reduced motion', () => {
    test.use({ reducedMotion: 'reduce' });

    test('the boxes show as they end up, nothing flies', async ({ page }) => {
      await openScreen(page, done);
      const moves = page.locator('app-box-moves');

      await expect(moves.locator('.box-moves__flight').first()).toBeHidden();
      expect(await moves.evaluate((element) => element.getAnimations({ subtree: true }).length)).toBe(0);
      await expect(moves.locator('.box-moves__count').nth(1)).toBeVisible();
    });
  });
});
