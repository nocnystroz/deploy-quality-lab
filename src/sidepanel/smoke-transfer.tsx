import { useRef, useState } from 'react';
import { FieldError } from './feedback';
import type { Language } from './i18n';
import { download } from '../shared/export';
import { exportSuiteJson, importSuiteJson } from '../shared/smoke';
import type { SmokeSuite } from '../shared/types';
import { tr } from "../shared/i18n";

export function SmokeTransfer({ suite, onImport, lang }: { suite: SmokeSuite; onImport: (suite: SmokeSuite) => void; lang: Language }) {
  const [error, setError] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const exportSuite = () => { download(exportSuiteJson(suite), `${suite.name || 'smoke-suite'}.json`, 'application/json'); };
  const importSuite = async (input?: File) => { if (!input) return; try { onImport(importSuiteJson(await input.text())); setError(false); } catch { setError(true); } };
  return <><div className="button-row"><button title={tr(lang, { en: 'Download the suite as JSON.', pl: 'Pobierz konfigurację suite’a jako JSON.', de: 'Suite als JSON herunterladen.', fr: 'Télécharger la suite en JSON.', es: 'Descargar la suite como JSON.' })} onClick={exportSuite}>JSON ↓</button><button title={tr(lang, { en: 'Load a suite from JSON as a new configuration.', pl: 'Wczytaj suite z pliku JSON jako nową konfigurację.', de: 'Suite aus JSON als neue Konfiguration laden.', fr: 'Charger une suite JSON comme nouvelle configuration.', es: 'Cargar una suite desde JSON como nueva configuración.' })} onClick={() => file.current?.click()}>JSON ↑</button><input ref={file} hidden type="file" accept="application/json" onChange={e => void importSuite(e.target.files?.[0])} /></div><FieldError message={error ? (tr(lang, { en: 'Invalid smoke suite JSON.', pl: 'Nieprawidłowy plik JSON suite’a.', de: 'Ungültige Smoke-Suite-JSON.', fr: 'JSON de suite smoke non valide.', es: 'JSON de suite smoke no válido.' })) : undefined} /></>;
}
