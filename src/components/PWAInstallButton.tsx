import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

interface PWAInstallButtonProps {
  variant?: 'default' | 'compact';
}

export function PWAInstallButton({ variant = 'default' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const label = variant === 'compact' ? 'Installa' : 'Installa app su telefono';

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#1F6F4E] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#185A3F] transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[44px]"
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{label}</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#D4DAD6] bg-white px-4 py-2.5 text-sm font-medium text-[#151A17] hover:bg-[#F1F4F2] transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[44px]"
      >
        <Download className="w-4 h-4 shrink-0 text-[#1F6F4E]" />
        <span>{isIOS ? (variant === 'compact' ? 'Installa' : 'Installa su iPhone') : label}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-[#D4DAD6] rounded-full mx-auto mb-4 sm:hidden" />
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-xl font-semibold text-[#151A17]">Installa NutriPiano sul telefono</h3>
                <p className="mt-1 text-sm text-[#5A655E]">
                  Accedi alla dieta e alla lista della spesa come una vera app, anche offline.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-lg text-[#5A655E] hover:bg-[#F1F4F2]"
                aria-label="Chiudi"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-5 space-y-4 text-sm text-[#151A17] leading-relaxed">
              <div className="rounded-xl bg-[#F7F8F7] border border-[#E6E9E6] p-4">
                <p className="font-semibold text-[#151A17]">Su iPhone / iPad (Safari)</p>
                <ol className="mt-2 list-decimal list-inside space-y-1.5 text-[#5A655E]">
                  <li>
                    Tocca l’icona <Share className="inline w-4 h-4 -mt-0.5 text-[#1F6F4E]" /> Condividi nella barra di Safari.
                  </li>
                  <li>Scorri in basso e scegli «Aggiungi alla schermata Home».</li>
                  <li>Conferma toccando «Aggiungi» in alto a destra.</li>
                </ol>
              </div>

              <div className="rounded-xl bg-[#F7F8F7] border border-[#E6E9E6] p-4">
                <p className="font-semibold text-[#151A17]">Su Android (Chrome)</p>
                <ol className="mt-2 list-decimal list-inside space-y-1.5 text-[#5A655E]">
                  <li>Apri il menu a tre punti in alto a destra.</li>
                  <li>Seleziona «Installa app» o «Aggiungi a schermata Home».</li>
                </ol>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full min-h-[44px] rounded-xl bg-[#1F6F4E] text-white text-sm font-medium hover:bg-[#185A3F] transition-colors cursor-pointer"
            >
              Ho capito
            </button>
          </div>
        </div>
      )}
    </>
  );
}
