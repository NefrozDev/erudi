import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { buttonNamed, linkNamed, settle, textOf } from '../../../testing/dom';
import { AuthUser } from '../../core/auth/auth-api';
import { AuthStore } from '../../core/auth/auth-store';
import { SYNAPSE_ACCOUNT_URL } from '../../core/auth/synapse-account';
import { BROWSER_LOCATION } from '../../core/browser/browser-location';
import { AnswerSound, SoundEffects } from '../../core/sound/sound-effects';
import { Settings } from './settings';

describe('Settings', () => {
  const user = signal<AuthUser | null>({
    id: '1',
    username: 'chloe',
    email: 'chloe@example.be',
  });
  const signOut = vi.fn<() => Promise<string | null>>();
  const assign = vi.fn<(url: string) => void>();
  const sound = signal<AnswerSound>('chime');
  const setSound = vi.fn((picked: AnswerSound) => sound.set(picked));
  const play = vi.fn();
  let fixture: ComponentFixture<Settings>;
  let host: HTMLElement;
  let navigateByUrl: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    signOut.mockReset().mockResolvedValue('https://auth.example/oidc/session/end');
    assign.mockReset();
    sound.set('chime');
    setSound.mockClear();
    play.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: { user, signOut } },
        { provide: BROWSER_LOCATION, useValue: { assign } },
        { provide: SYNAPSE_ACCOUNT_URL, useValue: 'https://auth.example/account' },
        { provide: SoundEffects, useValue: { sound, setSound, play } },
      ],
    });
    navigateByUrl = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    fixture = TestBed.createComponent(Settings);
    host = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  const choices = () => [...host.querySelectorAll<HTMLInputElement>('input[name="answer-sound"]')];
  const choiceNamed = (name: string) =>
    [...host.querySelectorAll<HTMLLabelElement>('.settings__choice')].find(
      (label) => label.querySelector('.settings__choice-name')?.textContent?.trim() === name,
    )!;

  it('should offer every sound set as one radio group, the one in use checked', () => {
    const group = host.querySelector('fieldset.settings__sounds')!;
    expect(textOf(group, 'legend')).toBe('Son des réponses');
    expect(group.getAttribute('aria-describedby')).toBe('settings-sounds-hint');
    expect(textOf(host, '#settings-sounds-hint')).toContain('Choisis-en un pour l\x27écouter');

    expect(choices().map((input) => input.value)).toEqual(['chime', 'marimba', 'arcade', 'bubble', 'off']);
    expect(
      [...host.querySelectorAll('.settings__choice-name')].map((name) => name.textContent?.trim()),
    ).toEqual(['Carillon', 'Marimba', 'Arcade', 'Bulles', 'Aucun son']);
    expect(choices().filter((input) => input.checked).map((input) => input.value)).toEqual(['chime']);
    expect(choiceNamed('Carillon').classList).toContain('settings__choice--picked');
    // Nothing plays just by opening the screen.
    expect(play).not.toHaveBeenCalled();
  });

  it('should keep the picked set and play it once, so it can be heard', async () => {
    choiceNamed('Arcade').click();
    await settle(fixture);

    expect(setSound).toHaveBeenCalledExactlyOnceWith('arcade');
    expect(play).toHaveBeenCalledExactlyOnceWith('knew');
    expect(choices().find((input) => input.checked)?.value).toBe('arcade');
    expect(choiceNamed('Arcade').classList).toContain('settings__choice--picked');
    expect(choiceNamed('Carillon').classList).not.toContain('settings__choice--picked');
  });

  it('should turn the sounds off, and show the set saved on this device', async () => {
    choiceNamed('Aucun son').click();
    await settle(fixture);
    expect(setSound).toHaveBeenCalledExactlyOnceWith('off');
    expect(textOf(choiceNamed('Aucun son'), '.settings__choice-description')).toBe('Révise en silence');

    sound.set('bubble');
    await settle(fixture);
    expect(choices().find((input) => input.checked)?.value).toBe('bubble');
  });

  it('should show the account e-mail', () => {
    expect(textOf(host, 'h1')).toBe('Réglages');
    expect(textOf(host, 'dt')).toBe('Compte');
    expect(textOf(host, 'dd')).toBe('chloe@example.be');
  });

  it('should open the shared terms and the Synapse account in new tabs (screen 17)', () => {
    const terms = linkNamed(host, "Conditions d'utilisation");
    expect(terms.getAttribute('href')).toBe('https://auth.example/terms');
    expect(terms.target).toBe('_blank');
    expect(terms.rel).toBe('noopener');
    const account = linkNamed(host, 'Gérer mon compte Synapse');
    expect(account.getAttribute('href')).toBe('https://auth.example/account');
    expect(account.target).toBe('_blank');
    expect(account.rel).toBe('noopener');
    expect(textOf(host, '#settings-account-hint')).toContain('suppression du compte');
    expect(signOut).not.toHaveBeenCalled();
  });

  it('should end the Erudi session, then let the identity service sign out everywhere', async () => {
    buttonNamed(host, 'Se déconnecter').click();
    await settle(fixture);

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenCalledExactlyOnceWith('https://auth.example/oidc/session/end');
    expect(navigateByUrl).not.toHaveBeenCalled();
  });

  it('should open the sign-in screen when there is no identity sign-out to follow', async () => {
    signOut.mockResolvedValue(null);

    buttonNamed(host, 'Se déconnecter').click();
    await settle(fixture);

    expect(navigateByUrl).toHaveBeenCalledExactlyOnceWith('/sign-in');
    expect(assign).not.toHaveBeenCalled();
  });

  it('should disable the button while signing out, and leave only once it is done', async () => {
    let finish!: (url: string) => void;
    signOut.mockReturnValue(new Promise<string>((resolve) => (finish = resolve)));

    buttonNamed(host, 'Se déconnecter').click();
    await settle(fixture);
    expect(buttonNamed(host, 'Se déconnecter').disabled).toBe(true);
    expect(assign).not.toHaveBeenCalled();

    finish('https://auth.example/oidc/session/end');
    await settle(fixture);
    expect(assign).toHaveBeenCalledTimes(1);
  });
});
