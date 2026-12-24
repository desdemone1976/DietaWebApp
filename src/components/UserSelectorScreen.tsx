import { useState } from 'react';
import { ArrowLeft, ChevronRight, Lock, Plus, User } from 'lucide-react';
import type { AppUser } from '../types/diet.ts';

interface UserSelectorScreenProps {
  users: AppUser[];
  initialPinUserId?: string | null;
  canCancel?: boolean;
  onCancel?: () => void;
  onSelectUser: (userId: string, pin?: string) => Promise<void>;
  onCreateUser: (input: { name: string; pin?: string; seedSample: boolean }) => Promise<void>;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function UserSelectorScreen({
  users,
  initialPinUserId = null,
  canCancel = false,
  onCancel,
  onSelectUser,
  onCreateUser,
}: UserSelectorScreenProps) {
  const [mode, setMode] = useState<'pick' | 'create'>(users.length === 0 ? 'create' : 'pick');
  const [pinUserId, setPinUserId] = useState<string | null>(initialPinUserId);
  const [pinValue, setPinValue] = useState('');
  const [newName, setNewName] = useState('');
  const [newPin, setNewPin] = useState('');
  const [seedSample, setSeedSample] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedPinUser = pinUserId ? users.find((u) => u.id === pinUserId) ?? null : null;

  const handleCardClick = async (user: AppUser) => {
    setError(null);
    if (user.hasPin) {
      setPinUserId(user.id);
      setPinValue('');
      return;
    }
    setBusy(true);
    try {
      await onSelectUser(user.id);
    } catch (err) {
      setError((err as Error).message || 'Impossibile aprire questo profilo.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPinUser) return;
    setError(null);
    setBusy(true);
    try {
      await onSelectUser(selectedPinUser.id, pinValue.trim());
    } catch (err) {
      setError((err as Error).message || 'PIN non corretto.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = newName.trim();
    if (!trimmedName) {
      setError('Inserisci il nome del profilo.');
      return;
    }
    const trimmedPin = newPin.trim();
    if (trimmedPin && trimmedPin.length < 4) {
      setError('Il PIN deve avere almeno 4 caratteri.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await onCreateUser({ name: trimmedName, pin: trimmedPin || undefined, seedSample });
    } catch (err) {
      setError((err as Error).message || 'Impossibile creare il profilo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8F7] text-[#151A17] flex flex-col justify-center px-4 py-10">
      <div className="w-full max-w-lg mx-auto">
        <div className="text-center mb-8">
          <p className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#151A17]">
            NutriPiano Web
          </p>
          <p className="mt-2 text-sm text-[#5A655E]">
            {mode === 'create'
              ? 'Crea un nuovo profilo personale con piano, ricette e spesa separati.'
              : selectedPinUser
                ? `Inserisci il PIN per aprire il profilo di ${selectedPinUser.name}.`
                : 'Scegli chi sta usando questo dispositivo. La selezione verrà ricordata in automatico.'}
          </p>
        </div>

        <div className="rounded-2xl bg-white border border-[#E6E9E6] p-5 sm:p-7 shadow-sm space-y-5">
          {error && (
            <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-sm text-[#991B1B]">
              {error}
            </div>
          )}

          {mode === 'pick' && selectedPinUser ? (
            <form onSubmit={handleSubmitPin} className="space-y-4">
              <div className="flex items-center gap-3 pb-3 border-b border-[#E6E9E6]">
                <div className="w-11 h-11 rounded-full bg-[#EAF3EE] text-[#1F6F4E] font-semibold text-sm flex items-center justify-center shrink-0">
                  {getInitials(selectedPinUser.name)}
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-[#151A17] truncate">{selectedPinUser.name}</p>
                  <p className="text-xs text-[#5A655E] flex items-center gap-1">
                    <Lock className="w-3 h-3" />
                    <span>Profilo protetto da PIN</span>
                  </p>
                </div>
              </div>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#5A655E]">PIN di accesso</span>
                <input
                  type="password"
                  inputMode="numeric"
                  autoFocus
                  value={pinValue}
                  onChange={(e) => setPinValue(e.target.value)}
                  placeholder="Inserisci il PIN"
                  className="w-full min-h-[44px] rounded-xl border border-[#DCE1DD] px-3.5 text-base tracking-widest text-[#151A17] focus:outline-none focus:border-[#1F6F4E]"
                />
              </label>

              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setPinUserId(null);
                    setPinValue('');
                    setError(null);
                  }}
                  className="min-h-[44px] px-4 rounded-xl border border-[#DCE1DD] bg-white text-sm font-medium text-[#151A17] hover:bg-[#F1F4F2] inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Altri profili</span>
                </button>
                <button
                  type="submit"
                  disabled={busy || !pinValue.trim()}
                  className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#1F6F4E] text-white text-sm font-medium hover:bg-[#185A3F] disabled:opacity-50 cursor-pointer"
                >
                  {busy ? 'Verifica...' : 'Entra'}
                </button>
              </div>
            </form>
          ) : mode === 'pick' ? (
            <div className="space-y-4">
              <div className="space-y-2.5">
                {users.map((user) => (
                  <button
                    key={user.id}
                    type="button"
                    disabled={busy}
                    onClick={() => handleCardClick(user)}
                    className="w-full min-h-[64px] rounded-xl border border-[#E6E9E6] bg-[#FAFBFB] hover:bg-[#EAF3EE]/60 hover:border-[#BFD6C9] px-4 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer text-left disabled:opacity-60"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-[#EAF3EE] text-[#1F6F4E] font-semibold text-sm flex items-center justify-center shrink-0">
                        {getInitials(user.name)}
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-[#151A17] truncate">{user.name}</p>
                        <p className="text-xs text-[#5A655E] flex items-center gap-1 mt-0.5">
                          {user.hasPin ? (
                            <>
                              <Lock className="w-3 h-3 shrink-0" />
                              <span>Richiede PIN</span>
                            </>
                          ) : (
                            <>
                              <User className="w-3 h-3 shrink-0" />
                              <span>Accesso diretto</span>
                            </>
                          )}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="w-5 h-5 text-[#5A655E] shrink-0" />
                  </button>
                ))}
              </div>

              <div className="pt-2 border-t border-[#E6E9E6] flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setMode('create');
                  }}
                  className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#1F6F4E] text-white text-sm font-medium hover:bg-[#185A3F] inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Nuovo profilo</span>
                </button>
                {canCancel && onCancel && (
                  <button
                    type="button"
                    onClick={onCancel}
                    className="min-h-[44px] px-4 rounded-xl border border-[#DCE1DD] bg-white text-sm font-medium text-[#151A17] hover:bg-[#F1F4F2] cursor-pointer"
                  >
                    Annulla
                  </button>
                )}
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmitCreate} className="space-y-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#5A655E]">Nome profilo</span>
                <input
                  type="text"
                  autoFocus
                  maxLength={80}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Es. Marco, Laura..."
                  className="w-full min-h-[44px] rounded-xl border border-[#DCE1DD] px-3.5 text-sm text-[#151A17] focus:outline-none focus:border-[#1F6F4E]"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#5A655E]">
                  PIN personale (opzionale, min. 4 cifre/caratteri)
                </span>
                <input
                  type="password"
                  inputMode="numeric"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  placeholder="Lascia vuoto per accesso automatico"
                  className="w-full min-h-[44px] rounded-xl border border-[#DCE1DD] px-3.5 text-sm text-[#151A17] focus:outline-none focus:border-[#1F6F4E]"
                />
              </label>

              <label className="flex items-start gap-2.5 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={seedSample}
                  onChange={(e) => setSeedSample(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#1F6F4E] rounded"
                />
                <span className="text-sm text-[#5A655E] leading-snug">
                  Inizia con il piano mediterraneo d’esempio (potrai comunque importare il tuo JSON in qualsiasi momento).
                </span>
              </label>

              <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                {users.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setMode('pick');
                    }}
                    className="min-h-[44px] px-4 rounded-xl border border-[#DCE1DD] bg-white text-sm font-medium text-[#151A17] hover:bg-[#F1F4F2] inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Indietro</span>
                  </button>
                )}
                <button
                  type="submit"
                  disabled={busy || !newName.trim()}
                  className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#1F6F4E] text-white text-sm font-medium hover:bg-[#185A3F] disabled:opacity-50 cursor-pointer"
                >
                  {busy ? 'Creazione...' : 'Crea e apri profilo'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
