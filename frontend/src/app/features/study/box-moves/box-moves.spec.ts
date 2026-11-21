import { TestBed } from '@angular/core/testing';
import { BoxMove, BoxMoves, FLIGHT_SECONDS, FLIGHT_STAGGER, MAX_FLIGHTS } from './box-moves';

describe('BoxMoves', () => {
  async function render(moves: readonly BoxMove[]): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(BoxMoves);
    fixture.componentRef.setInput('moves', moves);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  const moves: BoxMove[] = [
    { from: 1, to: 2 },
    { from: 2, to: 3 },
    { from: 2, to: 3 },
    { from: 4, to: 1 },
    { from: 5, to: 5 },
  ];

  // What a screen reader reads of each box: the drawer and its number are hidden from it.
  const boxTexts = (host: HTMLElement) =>
    [...host.querySelectorAll('.box-moves__box')].map((box) =>
      [...box.querySelectorAll(':scope > :not([aria-hidden="true"])')]
        .map((part) => part.textContent?.trim())
        .join(''),
    );

  it('should name the five boxes and say how many cards each holds now', async () => {
    const host = await render(moves);

    expect(host.querySelector('figcaption')?.textContent?.trim()).toBe('Où sont rangées tes cartes');
    // The number on each box is decorative; screen readers read "Boîte 3 : 2 cartes".
    expect(boxTexts(host)).toEqual([
      'Boîte 1 :1 carte',
      'Boîte 2 :1 carte',
      'Boîte 3 :2 cartes',
      'Boîte 4 :0 carte',
      'Boîte 5 :1 carte',
    ]);
    const drawers = [...host.querySelectorAll('.box-moves__drawer')];
    expect(drawers.every((drawer) => drawer.getAttribute('aria-hidden') === 'true')).toBe(true);
  });

  it('should mark the boxes that received no card', async () => {
    const host = await render(moves);

    const empty = [...host.querySelectorAll<HTMLElement>('.box-moves__box--empty')];
    expect(empty.map((box) => box.dataset['box'])).toEqual(['4']);
  });

  it('should fly each card from its old box to its new one, one after the other', async () => {
    const host = await render(moves);

    const flights = [...host.querySelectorAll<HTMLElement>('.box-moves__flight')];
    expect(host.querySelector('.box-moves__flights')?.getAttribute('aria-hidden')).toBe('true');
    expect(flights.map((flight) => flight.dataset['direction'])).toEqual(['up', 'up', 'up', 'down', 'stay']);
    expect(flights.map((flight) => [flight.style.getPropertyValue('--from'), flight.style.getPropertyValue('--to')])).toEqual([
      ['1', '2'],
      ['2', '3'],
      ['2', '3'],
      ['4', '1'],
      ['5', '5'],
    ]);
    expect(flights.map((flight) => flight.style.getPropertyValue('--delay'))).toEqual([
      '0.00s',
      '0.15s',
      '0.30s',
      '0.45s',
      '0.60s',
    ]);
    // The counts show once the last card has landed.
    expect(query(host).style.getPropertyValue('--reveal-at')).toBe('1.50s');
  });

  it('should fly a few cards only, but count them all', async () => {
    const many = Array.from({ length: 40 }, () => ({ from: 1, to: 2 }));
    const host = await render(many);

    expect(host.querySelectorAll('.box-moves__flight')).toHaveLength(MAX_FLIGHTS);
    expect(boxTexts(host)[1]).toBe('Boîte 2 :40 cartes');
  });

  it('should show the counts at once when nothing flies', async () => {
    const host = await render([]);

    expect(host.querySelectorAll('.box-moves__flight')).toHaveLength(0);
    expect(query(host).style.getPropertyValue('--reveal-at')).toBe('0s');
    expect(host.querySelectorAll('.box-moves__box--empty')).toHaveLength(5);
  });

  it('should be over well within the five seconds of WCAG 2.2.2', () => {
    const landing = 0.45;
    expect((MAX_FLIGHTS - 1) * FLIGHT_STAGGER + FLIGHT_SECONDS + landing).toBeLessThan(5);
  });

  function query(host: HTMLElement): HTMLElement {
    return host.querySelector<HTMLElement>('figure.box-moves')!;
  }
});
