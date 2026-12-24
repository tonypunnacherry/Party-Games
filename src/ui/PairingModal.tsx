import { useEffect, useRef, useState } from 'preact/hooks';
import type { Html5Qrcode } from 'html5-qrcode';
import QRCode from 'qrcode';

export type PairingRole = 'host' | 'join';

interface PairingModalProps {
  role: PairingRole;
  signal: string;
  step: 'offer' | 'answer' | 'waiting';
  internetMode: boolean;
  modeDisabled?: boolean;
  error?: string;
  onModeChange: (enabled: boolean) => void;
  onScan: (signal: string) => void;
  onClose: () => void;
  onContinue: () => void;
}

export function PairingModal({
  role,
  signal,
  step,
  internetMode,
  modeDisabled = false,
  error,
  onModeChange,
  onScan,
  onClose,
  onContinue,
}: PairingModalProps) {
  const [qrData, setQrData] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualValue, setManualValue] = useState('');
  const [cameraError, setCameraError] = useState('');
  const scanner = useRef<Html5Qrcode | null>(null);

  useEffect(() => {
    let active = true;
    if (!signal) {
      setQrData('');
      return;
    }
    QRCode.toDataURL(signal, { width: 280, margin: 1, errorCorrectionLevel: 'L' })
      .then((data) => { if (active) setQrData(data); })
      .catch((cause: unknown) => { if (active) setCameraError(errorMessage(cause)); });
    return () => { active = false; };
  }, [signal]);

  useEffect(() => {
    if (!scannerOpen) return;
    let active = true;
    void import('html5-qrcode')
      .then(({ Html5Qrcode: Html5QrcodeClient }) => {
        if (!active) return;
        const instance = new Html5QrcodeClient('pairing-reader');
        scanner.current = instance;
        return instance.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 230, height: 230 } },
          (decoded) => {
            void instance.stop().catch(() => undefined);
            scanner.current = null;
            setScannerOpen(false);
            onScan(decoded);
          },
          () => undefined,
        );
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setCameraError(errorMessage(cause));
        setScannerOpen(false);
      });
    return () => {
      active = false;
      if (scanner.current) {
        void scanner.current.stop().catch(() => undefined);
        scanner.current = null;
      }
    };
  }, [scannerOpen, onScan]);

  const isHost = role === 'host';
  const waiting = step === 'waiting';
  const prompt = waiting
    ? 'Waiting for your friend to finish scanning…'
    : isHost
      ? '1. Show this QR code to your friend.  2. Scan their reply code.'
      : step === 'offer'
        ? '1. Scan the host’s QR code.  2. Show your reply code to the host.'
        : 'Show this reply code to the host.';

  return (
    <div class="modal-backdrop">
      <section class="pairing-panel" role="dialog" aria-modal="true" aria-labelledby="pairing-title">
        <button class="close-button" aria-label="Close pairing" onClick={onClose}>×</button>
        <p class="eyebrow">QUICK PAIRING</p>
        <h1 id="pairing-title">{isHost ? 'Bring your friends in' : 'Join the party'}</h1>
        <p class="pairing-prompt">{prompt}</p>
        <div class="mode-toggle" role="group" aria-label="Connection mode">
          <button disabled={modeDisabled} class={!internetMode ? 'selected' : ''} onClick={() => onModeChange(false)}>Offline hotspot</button>
          <button disabled={modeDisabled} class={internetMode ? 'selected' : ''} onClick={() => onModeChange(true)}>Internet STUN</button>
        </div>
        {signal && !waiting && (
          <div class="qr-frame">
            {qrData ? <img src={qrData} alt={`${step} pairing QR code`} /> : <div class="qr-loading">Preparing QR…</div>}
          </div>
        )}
        {waiting && <div class="waiting-dots" aria-label="Waiting for connection"><i /><i /><i /></div>}
        {error && <p class="error-message" role="alert">{error}</p>}
        {cameraError && <p class="error-message" role="alert">{cameraError}</p>}
        {scannerOpen && <div id="pairing-reader" class="camera-view" />}
        {!waiting && !(role === 'join' && step === 'answer') && (
          <button class="button button-primary scan-button" onClick={() => setScannerOpen(!scannerOpen)}>
            {scannerOpen ? 'Close camera' : `Scan ${isHost ? 'reply' : 'host'} QR code`}
          </button>
        )}
        {isHost && signal && step === 'offer' && (
          <button class="text-button" onClick={onContinue}>Go to lobby (local seats are welcome)</button>
        )}
        <details class="manual-drawer" open={manualOpen} onToggle={(event) => setManualOpen((event.currentTarget as HTMLDetailsElement).open)}>
          <summary>Camera not working?</summary>
          <label for="manual-signal">Paste a pairing code</label>
          <textarea
            id="manual-signal"
            value={manualValue}
            onInput={(event) => setManualValue((event.currentTarget as HTMLTextAreaElement).value)}
            placeholder="Paste the code your friend sent"
            rows={3}
          />
          <button class="button button-secondary" disabled={!manualValue.trim()} onClick={() => onScan(manualValue.trim())}>
            Use pairing code
          </button>
          {signal && (
            <button class="text-button" onClick={() => void navigator.clipboard?.writeText(signal)}>
              Copy my pairing code
            </button>
          )}
        </details>
      </section>
    </div>
  );
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : 'Something went wrong while preparing the QR code.';
}
