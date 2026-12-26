import type { TestProfile } from './types';

export type ProfileField = 'name' | 'urls' | 'runs' | 'interval' | 'timeout' | 'actions';

export function profileErrors(profile: TestProfile, lang: 'pl' | 'en' = 'en'): Partial<Record<ProfileField, string>> {
  const pl = lang === 'pl';
  const errors: Partial<Record<ProfileField, string>> = {};
  const add = (field: ProfileField, message: string) => { errors[field] = errors[field] ? `${errors[field]} ${message}` : message; };
  if (!profile.name.trim()) add('name', pl ? 'Podaj nazwę profilu.' : 'Profile name is required.');
  if (!profile.urls.length) add('urls', pl ? 'Dodaj co najmniej jeden adres URL.' : 'At least one URL is required.');
  for (const url of profile.urls) try { new URL(url); } catch { add('urls', `${pl ? 'Nieprawidłowy URL' : 'Invalid URL'}: ${url}`); }
  if (!Number.isInteger(profile.runs) || profile.runs < 1 || profile.runs > 50) add('runs', pl ? 'Runy: liczba całkowita od 1 do 50.' : 'Runs must be an integer from 1 to 50.');
  if (!Number.isInteger(profile.runIntervalMs) || profile.runIntervalMs < 0 || profile.runIntervalMs > 300_000) add('interval', pl ? 'Interwał: liczba całkowita od 0 do 300000 ms.' : 'Run interval must be an integer from 0 to 300000 ms.');
  if (!Number.isInteger(profile.requestTimeoutMs) || profile.requestTimeoutMs < 1_000 || profile.requestTimeoutMs > 600_000) add('timeout', pl ? 'Timeout: liczba całkowita od 1000 do 600000 ms.' : 'Request timeout must be an integer from 1000 to 600000 ms.');
  for (const action of profile.actions) {
    if (action.type === 'click' && !action.selector.trim()) add('actions', pl ? 'Kliknięcie wymaga selektora CSS.' : 'Click action requires a CSS selector.');
    if (action.type === 'wait' && action.durationMs < 0) add('actions', pl ? 'Czas oczekiwania nie może być ujemny.' : 'Wait duration cannot be negative.');
  }
  return errors;
}

export const validateProfile = (profile: TestProfile): string[] => Object.values(profileErrors(profile));
