import type { Language } from "./i18n";
import type { TestProfile } from './types';
import { tr } from "./i18n";

export type ProfileField = 'name' | 'urls' | 'runs' | 'interval' | 'timeout' | 'actions';

export function profileErrors(profile: TestProfile, lang: Language = 'en'): Partial<Record<ProfileField, string>> {
  const errors: Partial<Record<ProfileField, string>> = {};
  const add = (field: ProfileField, message: string) => { errors[field] = errors[field] ? `${errors[field]} ${message}` : message; };
  if (!profile.name.trim()) add('name', tr(lang, { en: 'Profile name is required.', pl: 'Podaj nazwę profilu.', de: 'Profilname ist erforderlich.', fr: 'Le nom du profil est obligatoire.', es: 'El nombre del perfil es obligatorio.', pt: "O nome do perfil é obrigatório.", ja: "プロファイル名は必須です。", it: "Il nome del profilo è obbligatorio.", tr: "Profil adı gerekli." }));
  if (!profile.urls.length) add('urls', tr(lang, { en: 'At least one URL is required.', pl: 'Dodaj co najmniej jeden adres URL.', de: 'Mindestens eine URL ist erforderlich.', fr: 'Au moins une URL est requise.', es: 'Se necesita al menos una URL.', pt: "É necessária pelo menos uma URL.", ja: "URL が 1 つ以上必要です。", it: "Serve almeno un URL.", tr: "En az bir URL gerekli." }));
  for (const url of profile.urls) try { new URL(url); } catch { add('urls', `${tr(lang, { en: 'Invalid URL', pl: 'Nieprawidłowy URL', de: 'Ungültige URL', fr: 'URL non valide', es: 'URL no válida', pt: "URL inválida", ja: "無効な URL", it: "URL non valido", tr: "Geçersiz URL" })}: ${url}`); }
  if (!Number.isInteger(profile.runs) || profile.runs < 1 || profile.runs > 50) add('runs', tr(lang, { en: 'Runs must be an integer from 1 to 50.', pl: 'Runy: liczba całkowita od 1 do 50.', de: 'Läufe: ganze Zahl von 1 bis 50.', fr: 'Exécutions : un entier de 1 à 50.', es: 'Ejecuciones: un entero entre 1 y 50.', pt: "Execuções: um número inteiro de 1 a 50.", ja: "実行回数は 1〜50 の整数にしてください。", it: "Esecuzioni: un intero da 1 a 50.", tr: "Çalıştırma sayısı 1 ile 50 arasında tam sayı olmalı." }));
  if (!Number.isInteger(profile.runIntervalMs) || profile.runIntervalMs < 0 || profile.runIntervalMs > 300_000) add('interval', tr(lang, { en: 'Run interval must be an integer from 0 to 300000 ms.', pl: 'Interwał: liczba całkowita od 0 do 300000 ms.', de: 'Intervall: ganze Zahl von 0 bis 300000 ms.', fr: 'Intervalle : un entier de 0 à 300000 ms.', es: 'Intervalo: un entero entre 0 y 300000 ms.', pt: "Intervalo: um número inteiro de 0 a 300000 ms.", ja: "間隔は 0〜300000 ms の整数にしてください。", it: "Intervallo: un intero da 0 a 300000 ms.", tr: "Aralık 0 ile 300000 ms arasında tam sayı olmalı." }));
  if (!Number.isInteger(profile.requestTimeoutMs) || profile.requestTimeoutMs < 1_000 || profile.requestTimeoutMs > 600_000) add('timeout', tr(lang, { en: 'Request timeout must be an integer from 1000 to 600000 ms.', pl: 'Timeout: liczba całkowita od 1000 do 600000 ms.', de: 'Timeout: ganze Zahl von 1000 bis 600000 ms.', fr: 'Délai d’expiration : un entier de 1000 à 600000 ms.', es: 'Tiempo límite: un entero entre 1000 y 600000 ms.', pt: "Tempo limite: um número inteiro de 1000 a 600000 ms.", ja: "タイムアウトは 1000〜600000 ms の整数にしてください。", it: "Timeout: un intero da 1000 a 600000 ms.", tr: "Zaman aşımı 1000 ile 600000 ms arasında tam sayı olmalı." }));
  for (const action of profile.actions) {
    if (action.type === 'click' && !action.selector.trim()) add('actions', tr(lang, { en: 'Click action requires a CSS selector.', pl: 'Kliknięcie wymaga selektora CSS.', de: 'Klickaktion benötigt einen CSS-Selektor.', fr: 'L’action de clic exige un sélecteur CSS.', es: 'La acción de clic requiere un selector CSS.', pt: "A ação de clique exige um seletor CSS.", ja: "クリック操作には CSS セレクターが必要です。", it: "L’azione di clic richiede un selettore CSS.", tr: "Tıklama eylemi için CSS seçici gerekli." }));
    if (action.type === 'wait' && action.durationMs < 0) add('actions', tr(lang, { en: 'Wait duration cannot be negative.', pl: 'Czas oczekiwania nie może być ujemny.', de: 'Die Wartezeit darf nicht negativ sein.', fr: 'La durée d’attente ne peut pas être négative.', es: 'El tiempo de espera no puede ser negativo.', pt: "O tempo de espera não pode ser negativo.", ja: "待機時間に負の値は指定できません。", it: "Il tempo di attesa non può essere negativo.", tr: "Bekleme süresi negatif olamaz." }));
  }
  return errors;
}

export const validateProfile = (profile: TestProfile): string[] => Object.values(profileErrors(profile));
