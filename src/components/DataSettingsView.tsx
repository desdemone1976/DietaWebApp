import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Database,
  Download,
  FileJson,
  Lock,
  Search,
  Trash2,
  Unlock,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import type { AppState, AppUser } from '../types/diet.ts';
import { getAuthHeaders } from '../lib/apiClient.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface DataSettingsViewProps {
  state: AppState;
  users: AppUser[];
  activeUser: AppUser;
  onImportJson: (parsed: unknown) => Promise<void>;
  onSwitchUserClick: () => void;
  onUpdateProfile: (patch: { name?: string; pin?: string; removePin?: boolean }) => Promise<void>;
  onDeleteProfile: (userId: string) => Promise<void>;
}

const CHATGPT_PROMPT = `Trasforma la mia dieta in un file JSON valido in italiano con questa struttura esatta (restituisci solo il JSON):
{
  "piano": {
    "nome": "Nome del piano",
    "descrizione": "Obiettivo breve",
    "target_kcal": 1950,
    "target_proteine": 135,
    "target_carboidrati": 205,
    "target_grassi": 64,
    "peso_obiettivo": 74
  },
  "giorni": [
    {
      "giorno": "Lunedì",
      "note": "Es. Allenamento",
      "pasti": [
        {
          "tipo": "Pranzo",
          "titolo": "Pollo e riso basmati",
          "orario": "13:15",
          "note": "Olio a crudo",
          "alimenti": [
            {
              "nome": "Petto di pollo",
              "categoria": "Carne e Pesce",
              "quantita": 160,
              "unita": "g",
              "kcal": 176,
              "proteine": 36.8,
              "carboidrati": 0,
              "grassi": 2.2,
              "alternative": [
                {
                  "nome": "Fesa di tacchino",
                  "categoria": "Carne e Pesce",
                  "quantita": 160,
                  "unita": "g",
                  "kcal": 171,
                  "proteine": 37.5,
                  "carboidrati": 0,
                  "grassi": 1.9
                }
              ]
            }
          ]
        }
      ]
    }
  ],
  "ricette": [
    {
      "titolo": "Nome ricetta",
      "tipo": "Pranzo",
      "tempo_minuti": 20,
      "difficolta": "Facile",
      "porzioni": 1,
      "kcal": 500,
      "proteine": 35,
      "carboidrati": 55,
      "grassi": 14,
      "descrizione": "Breve descrizione",
      "ingredienti": [
        { "nome": "Petto di pollo", "quantita": 160, "unita": "g", "categoria": "Carne e Pesce" }
      ],
      "procedimento": ["Passaggio 1", "Passaggio 2"]
    }
  ]
}`;

export function DataSettingsView({
  state,
  users,
  activeUser,
  onImportJson,
  onSwitchUserClick,
  onUpdateProfile,
  onDeleteProfile,
}: DataSettingsViewProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [jsonText, setJsonText] = useState('');
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const [profileName, setProfileName] = useState(activeUser.name);
  const [newPin, setNewPin] = useState('');
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmDeleteSelf, setConfirmDeleteSelf] = useState(false);

  const [searchStatus, setSearchStatus] = useState<{
    tavilyConfigured: boolean;
    searxngConfigured: boolean;
    defaultProvider: 'auto' | 'tavily' | 'searxng';
  } | null>(null);

  useEffect(() => {
    setProfileName(activeUser.name);
    setNewPin('');
    setConfirmDeleteSelf(false);
    setProfileFeedback(null);
  }, [activeUser.id, activeUser.name]);

  useEffect(() => {
    let active = true;
    fetch('/api/search/status', { headers: getAuthHeaders() })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) {
          setSearchStatus(data);
        }
      })
      .catch(() => {
        // leave status unknown if offline
      });
    return () => {
      active = false;
    };
  }, [activeUser.id]);

  const runImport = async (raw: string) => {
    setFeedback(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      setFeedback({ type: 'err', text: 'Il testo non è un JSON valido. Controlla parentesi e virgole.' });
      return;
    }

    setImporting(true);
    try {
      await onImportJson(parsed);
      setJsonText('');
      setFeedback({ type: 'ok', text: 'Piano alimentare importato correttamente e salvato.' });
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message || 'Errore durante l’importazione.' });
    } finally {
      setImporting(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const content = await file.text();
    setJsonText(content);
    await runImport(content);
    e.target.value = '';
  };

  const handleExportJson = async () => {
    setExporting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/export', { headers: getAuthHeaders() });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || 'Impossibile esportare il backup.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const safeName = activeUser.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      a.download = safeName
        ? `nutripiano-${safeName}.json`
        : 'nutripiano-piano-dieta.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message || 'Errore durante l’esportazione.' });
    } finally {
      setExporting(false);
    }
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(CHATGPT_PROMPT);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 2500);
    } catch {
      // clipboard API fallback ignored cleanly
    }
  };

  const handleSaveProfileName = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = profileName.trim();
    if (!trimmed) {
      setProfileFeedback({ type: 'err', text: 'Inserisci un nome valido.' });
      return;
    }
    setProfileBusy(true);
    setProfileFeedback(null);
    try {
      await onUpdateProfile({ name: trimmed });
      setProfileFeedback({ type: 'ok', text: 'Nome del profilo aggiornato.' });
    } catch (err) {
      setProfileFeedback({ type: 'err', text: (err as Error).message || 'Impossibile aggiornare il nome.' });
    } finally {
      setProfileBusy(false);
    }
  };

  const handleSavePin = async () => {
    const trimmed = newPin.trim();
    if (trimmed.length < 4) {
      setProfileFeedback({ type: 'err', text: 'Il PIN deve avere almeno 4 caratteri.' });
      return;
    }
    setProfileBusy(true);
    setProfileFeedback(null);
    try {
      await onUpdateProfile({ pin: trimmed });
      setNewPin('');
      setProfileFeedback({ type: 'ok', text: 'PIN di protezione salvato.' });
    } catch (err) {
      setProfileFeedback({ type: 'err', text: (err as Error).message || 'Impossibile salvare il PIN.' });
    } finally {
      setProfileBusy(false);
    }
  };

  const handleRemovePin = async () => {
    setProfileBusy(true);
    setProfileFeedback(null);
    try {
      await onUpdateProfile({ removePin: true });
      setNewPin('');
      setProfileFeedback({ type: 'ok', text: 'PIN rimosso: accesso automatico attivo.' });
    } catch (err) {
      setProfileFeedback({ type: 'err', text: (err as Error).message || 'Impossibile rimuovere il PIN.' });
    } finally {
      setProfileBusy(false);
    }
  };

  const handleDeleteCurrentProfile = async () => {
    setProfileBusy(true);
    setProfileFeedback(null);
    try {
      await onDeleteProfile(activeUser.id);
    } catch (err) {
      setProfileFeedback({ type: 'err', text: (err as Error).message || 'Impossibile eliminare il profilo.' });
      setConfirmDeleteSelf(false);
    } finally {
      setProfileBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs text-[#5A655E]">
          Profili utente, importazione JSON, backup, PWA e Synology NAS
        </p>
        <h1 className="mt-1 text-3xl sm:text-4xl font-semibold tracking-tight text-[#151A17]">
          Dati e profili
        </h1>
      </div>

      {/* Multi-user Profile Card */}
      <section className="rounded-2xl bg-white border border-[#E6E9E6] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Users className="w-5 h-5 text-[#1F6F4E] mt-0.5 shrink-0" />
            <div>
              <h2 className="text-xl font-semibold text-[#151A17]">Profilo attivo e utenti</h2>
              <p className="mt-1 text-sm text-[#5A655E]">
                Ogni persona ha il proprio piano dieta, ricette, lista della spesa e misurazioni completamente separati ({users.length} {users.length === 1 ? 'profilo' : 'profili'}).
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onSwitchUserClick}
            className="min-h-[44px] px-4 rounded-lg bg-[#EAF3EE] text-[#185A3F] border border-[#BFD6C9] text-sm font-medium hover:bg-[#DDECE4] inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
          >
            <UserCheck className="w-4 h-4" />
            <span>Cambia / nuovo utente</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#E6E9E6]">
          <form onSubmit={handleSaveProfileName} className="space-y-2">
            <span className="text-xs font-medium text-[#5A655E] block">Nome profilo attivo</span>
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={80}
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className="flex-1 min-h-[44px] rounded-xl border border-[#DCE1DD] px-3.5 text-sm text-[#151A17] focus:outline-none focus:border-[#1F6F4E]"
              />
              <button
                type="submit"
                disabled={profileBusy || !profileName.trim() || profileName.trim() === activeUser.name}
                className="min-h-[44px] px-4 rounded-xl bg-[#151A17] text-white text-sm font-medium hover:bg-[#27302B] disabled:opacity-40 cursor-pointer shrink-0"
              >
                Salva
              </button>
            </div>
          </form>

          <div className="space-y-2">
            <span className="text-xs font-medium text-[#5A655E] flex items-center gap-1.5">
              {activeUser.hasPin ? (
                <>
                  <Lock className="w-3.5 h-3.5 text-[#1F6F4E]" />
                  <span>PIN attivo (richiesto alla riapertura dell’app)</span>
                </>
              ) : (
                <>
                  <Unlock className="w-3.5 h-3.5 text-[#5A655E]" />
                  <span>Nessun PIN (accesso automatico su questo dispositivo)</span>
                </>
              )}
            </span>
            <div className="flex flex-wrap gap-2">
              <input
                type="password"
                inputMode="numeric"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
                placeholder={activeUser.hasPin ? 'Nuovo PIN (min. 4)' : 'Imposta PIN (opzionale)'}
                className="flex-1 min-w-[160px] min-h-[44px] rounded-xl border border-[#DCE1DD] px-3.5 text-sm text-[#151A17] focus:outline-none focus:border-[#1F6F4E]"
              />
              <button
                type="button"
                disabled={profileBusy || newPin.trim().length < 4}
                onClick={handleSavePin}
                className="min-h-[44px] px-4 rounded-xl border border-[#DCE1DD] bg-white text-sm font-medium text-[#151A17] hover:bg-[#F1F4F2] disabled:opacity-40 cursor-pointer shrink-0"
              >
                {activeUser.hasPin ? 'Aggiorna PIN' : 'Attiva PIN'}
              </button>
              {activeUser.hasPin && (
                <button
                  type="button"
                  disabled={profileBusy}
                  onClick={handleRemovePin}
                  className="min-h-[44px] px-3.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-sm font-medium text-[#991B1B] hover:bg-[#FEE2E2] disabled:opacity-40 cursor-pointer shrink-0"
                >
                  Rimuovi
                </button>
              )}
            </div>
          </div>
        </div>

        {profileFeedback && (
          <div
            className={`rounded-xl px-4 py-3 text-sm border ${
              profileFeedback.type === 'ok'
                ? 'bg-[#EAF3EE] border-[#BFD6C9] text-[#185A3F]'
                : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
            }`}
          >
            {profileFeedback.text}
          </div>
        )}

        {users.length > 1 && (
          <div className="pt-2 border-t border-[#E6E9E6] flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#5A655E]">
              Vuoi rimuovere definitivamente il profilo «{activeUser.name}» e tutti i suoi dati?
            </p>
            {confirmDeleteSelf ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={profileBusy}
                  onClick={handleDeleteCurrentProfile}
                  className="min-h-[40px] px-3.5 rounded-lg bg-[#DC2626] text-white text-xs font-medium hover:bg-[#B91C1C] cursor-pointer"
                >
                  Conferma eliminazione
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteSelf(false)}
                  className="min-h-[40px] px-3 rounded-lg border border-[#DCE1DD] bg-white text-xs font-medium text-[#151A17] hover:bg-[#F1F4F2] cursor-pointer"
                >
                  Annulla
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteSelf(true)}
                className="min-h-[40px] px-3.5 rounded-lg border border-[#FECACA] bg-white text-xs font-medium text-[#991B1B] hover:bg-[#FEF2F2] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Elimina questo profilo</span>
              </button>
            )}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: JSON Import */}
        <section className="lg:col-span-7 rounded-2xl bg-white border border-[#E6E9E6] p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold text-[#151A17]">Importa piano JSON</h2>
              <p className="mt-1 text-sm text-[#5A655E]">
                Carica il file esportato da ChatGPT oppure incolla il testo qui sotto. Verrà salvato nel profilo di <strong>{activeUser.name}</strong>.
              </p>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={importing}
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#1F6F4E] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#185A3F] cursor-pointer min-h-[44px] whitespace-nowrap shrink-0"
            >
              <Upload className="w-4 h-4" />
              <span>Carica file .json</span>
            </button>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#5A655E]">Oppure incolla il JSON</span>
            <textarea
              rows={9}
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              placeholder='{ "piano": { "nome": "..." }, "giorni": [ ... ] }'
              className="w-full rounded-xl border border-[#DCE1DD] p-3.5 font-mono text-xs text-[#151A17] focus:outline-none focus:border-[#1F6F4E]"
            />
          </label>

          {feedback && (
            <div
              className={`rounded-xl px-4 py-3 text-sm border ${
                feedback.type === 'ok'
                  ? 'bg-[#EAF3EE] border-[#BFD6C9] text-[#185A3F]'
                  : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={importing || !jsonText.trim()}
              onClick={() => runImport(jsonText)}
              className="min-h-[44px] px-5 rounded-lg bg-[#151A17] text-white text-sm font-medium hover:bg-[#27302B] disabled:opacity-40 cursor-pointer"
            >
              {importing ? 'Importazione...' : 'Importa testo JSON'}
            </button>

            <button
              type="button"
              disabled={exporting}
              onClick={handleExportJson}
              className="min-h-[44px] px-4 rounded-lg border border-[#DCE1DD] bg-white text-sm font-medium text-[#151A17] hover:bg-[#F1F4F2] inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-4 h-4 text-[#1F6F4E]" />
              <span>{exporting ? 'Esportazione...' : 'Esporta backup JSON'}</span>
            </button>
          </div>
        </section>

        {/* Right: PWA + Synology MariaDB */}
        <div className="lg:col-span-5 space-y-6">
          <section className="rounded-2xl bg-white border border-[#E6E9E6] p-5 sm:p-6 space-y-3">
            <h2 className="text-xl font-semibold text-[#151A17]">App su cellulare (PWA)</h2>
            <p className="text-sm text-[#5A655E] leading-relaxed">
              Installa <strong>NutriPiano</strong> nella schermata Home di iPhone o Android per consultare pasti, ricette e lista della spesa a schermo intero e anche offline.
            </p>
            <div className="pt-1">
              <PWAInstallButton />
            </div>
          </section>

          <section className="rounded-2xl bg-white border border-[#E6E9E6] p-5 sm:p-6 space-y-4">
            <div className="flex items-start gap-3">
              <Search className="w-5 h-5 text-[#1F6F4E] mt-0.5 shrink-0" />
              <div>
                <h2 className="text-xl font-semibold text-[#151A17]">
                  Motori di ricerca (Tavily e SearXNG)
                </h2>
                <p className="mt-1 text-sm text-[#5A655E] leading-relaxed">
                  {searchStatus
                    ? searchStatus.tavilyConfigured && searchStatus.searxngConfigured
                      ? `Entrambi configurati. Modalità predefinita: ${
                          searchStatus.defaultProvider === 'auto'
                            ? 'Auto (Tavily → SearXNG)'
                            : searchStatus.defaultProvider === 'tavily'
                              ? 'Tavily'
                              : 'SearXNG'
                        }.`
                      : searchStatus.tavilyConfigured || searchStatus.searxngConfigured
                        ? `Attivo: ${searchStatus.tavilyConfigured ? 'Tavily' : 'SearXNG'}. Puoi aggiungere anche il secondo motore nel file .env del NAS.`
                        : 'Nessun motore configurato su questo server. Imposta SearXNG o Tavily nel file .env per cercare ricette web e YouTube.'
                    : 'Verifica dello stato dei motori di ricerca in corso...'}
                </p>
              </div>
            </div>

            <div className="divide-y divide-[#E6E9E6] rounded-xl border border-[#E6E9E6] bg-[#F7F8F7] text-sm">
              <div className="flex items-center justify-between px-4 py-2.5">
                <span className="font-medium text-[#151A17]">Tavily (API cloud)</span>
                <span
                  className={
                    searchStatus?.tavilyConfigured
                      ? 'text-xs font-medium text-[#185A3F]'
                      : 'text-xs text-[#5A655E]'
                  }
                >
                  {searchStatus
                    ? searchStatus.tavilyConfigured
                      ? 'Attivo'
                      : 'Non configurato'
                    : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between px-4 py-2.5">
                <span className="font-medium text-[#151A17]">SearXNG (locale sul NAS)</span>
                <span
                  className={
                    searchStatus?.searxngConfigured
                      ? 'text-xs font-medium text-[#185A3F]'
                      : 'text-xs text-[#5A655E]'
                  }
                >
                  {searchStatus
                    ? searchStatus.searxngConfigured
                      ? 'Attivo'
                      : 'Non configurato'
                    : '—'}
                </span>
              </div>
            </div>

            <div className="rounded-xl bg-[#F7F8F7] border border-[#E6E9E6] p-4 font-mono text-xs text-[#151A17] space-y-1">
              <div>SEARCH_PROVIDER=auto</div>
              <div>TAVILY_API_KEY=tvly-••••••••</div>
              <div>SEARXNG_URL=http://searxng:8080</div>
              <div>SEARXNG_SECRET=••••••••</div>
            </div>
          </section>

          <section className="rounded-2xl bg-white border border-[#E6E9E6] p-5 sm:p-6 space-y-4">
            <div className="flex items-start gap-3">
              <Database className="w-5 h-5 text-[#1F6F4E] mt-0.5 shrink-0" />
              <div>
                <h2 className="text-xl font-semibold text-[#151A17]">Synology NAS e MariaDB</h2>
                <p className="mt-1 text-sm text-[#5A655E] leading-relaxed">
                  {state.storageMode === 'mariadb'
                    ? 'Archivio attivo: database MariaDB configurato sul server.'
                    : 'In questa anteprima i dati sono salvati sull’archivio locale del server. Quando pubblichi il container sul tuo Synology NAS, imposta le variabili DB_HOST, DB_USER, DB_PASSWORD e DB_NAME nel file .env.'}
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-[#F7F8F7] border border-[#E6E9E6] p-4 font-mono text-xs text-[#151A17] space-y-1">
              <div>DB_HOST=192.168.1.10</div>
              <div>DB_PORT=3306</div>
              <div>DB_NAME=tavola_dieta</div>
              <div>DB_USER=tavola_user</div>
              <div>DB_PASSWORD=••••••••</div>
            </div>

            <div className="flex flex-wrap gap-3">
              <a
                href="/api/schema-sql"
                download="schema.sql"
                className="min-h-[44px] px-4 rounded-lg border border-[#DCE1DD] bg-white text-sm font-medium text-[#151A17] hover:bg-[#F1F4F2] inline-flex items-center gap-2"
              >
                <FileJson className="w-4 h-4 text-[#1F6F4E]" />
                <span>Scarica schema.sql MariaDB</span>
              </a>
            </div>
          </section>
        </div>
      </div>

      {/* ChatGPT Prompt helper */}
      <section className="rounded-2xl bg-white border border-[#E6E9E6] p-5 sm:p-6 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-[#151A17]">Prompt pronto per ChatGPT</h2>
            <p className="mt-1 text-sm text-[#5A655E]">
              Incollalo in chat insieme alla tua dieta attuale per ottenere subito il JSON compatibile con alternative e ricette.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyPrompt}
            className="min-h-[44px] px-4 rounded-lg border border-[#DCE1DD] bg-white text-sm font-medium text-[#151A17] hover:bg-[#F1F4F2] inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
          >
            {copiedPrompt ? <Check className="w-4 h-4 text-[#1F6F4E]" /> : <Copy className="w-4 h-4" />}
            <span>{copiedPrompt ? 'Copiato' : 'Copia prompt'}</span>
          </button>
        </div>
        <pre className="rounded-xl bg-[#F7F8F7] border border-[#E6E9E6] p-4 font-mono text-xs text-[#151A17] overflow-x-auto max-h-60 leading-relaxed">
          {CHATGPT_PROMPT}
        </pre>
      </section>
    </div>
  );
}
