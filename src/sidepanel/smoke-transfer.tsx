import { useRef, useState } from 'react';
import { FieldError } from './feedback';
import type { Language } from './i18n';
import { exportSuiteJson, importSuiteJson } from '../shared/smoke';
import type { SmokeSuite } from '../shared/types';

export function SmokeTransfer({ suite, onImport, lang }: { suite: SmokeSuite; onImport: (suite: SmokeSuite) => void; lang: Language }) {
  const [error, setError] = useState(false);
  const pl = lang === 'pl';
  const file = useRef<HTMLInputElement>(null);
  const exportSuite = () => { const url = URL.createObjectURL(new Blob([exportSuiteJson(suite)], { type: 'application/json' })); chrome.downloads.download({ url, filename: `${suite.name || 'smoke-suite'}.json`, saveAs: true }); };
  const importSuite = async (input?: File) => { if (!input) return; try { onImport(importSuiteJson(await input.text())); setError(false); } catch { setError(true); } };
  return <><div className="button-row"><button title={pl ? 'Pobierz konfigurację suite’a jako JSON.' : 'Download the suite as JSON.'} onClick={exportSuite}>JSON ↓</button><button title={pl ? 'Wczytaj suite z pliku JSON jako nową konfigurację.' : 'Load a suite from JSON as a new configuration.'} onClick={() => file.current?.click()}>JSON ↑</button><input ref={file} hidden type="file" accept="application/json" onChange={e => void importSuite(e.target.files?.[0])} /></div><FieldError message={error ? (pl ? 'Nieprawidłowy plik JSON suite’a.' : 'Invalid smoke suite JSON.') : undefined} /></>;
}
