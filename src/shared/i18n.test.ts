import { describe, expect, it } from 'vitest';
import { copy } from '../sidepanel/i18n';
import { detectLanguage, languages } from './i18n';
import { counted } from './plural';

describe('languages', () => {
  it('follows the browser and falls back to English', () => {
    expect(['pl', 'pl-PL', 'de-AT', 'fr', 'es-419', 'en-GB', 'pt-BR', 'it', 'ja', 'tr-TR', 'ko'].map(detectLanguage))
      .toEqual(['pl', 'pl', 'de', 'fr', 'es', 'en', 'pt', 'it', 'ja', 'tr', 'en']);
  });

  it('translates every panel text in every language', () => {
    for (const lang of languages) expect(Object.keys(copy[lang]).sort()).toEqual(Object.keys(copy.en).sort());
  });

  it('counts nouns', () => {
    expect([counted(1, 'run', 'de'), counted(2, 'run', 'es'), counted(0, 'run', 'fr')]).toEqual(['1 Lauf', '2 ejecuciones', '0 exécution']);
  });
});
