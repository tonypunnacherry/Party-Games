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
  const [manualValue, setManualValue] = useState('');
  const [cameraError, setCameraError] = useState('');
  const [copyFeedback, setCopyFeedback] = useState('');
  const scanner = useRef<Html5Qrcode | null>(null);

  useEffect(() => {
    let active = true;
    setCopyFeedback('');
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

  const copySignal = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard access is unavailable in this browser.');
      await navigator.clipboard.writeText(signal);
      setCopyFeedback(`${step === 'answer' ? 'Reply' : 'Host'} code copied. Paste it in the other tab.`);
    } catch (cause) {
      setCameraError(errorMessage(cause));
    }
  };

  return (
    <section class={`pairing-panel pairing-inline ${isHost ? 'host-pairing' : 'join-pairing'}`} aria-labelledby="pairing-title">
        <button class="close-button" aria-label="Close pairing" onClick={onClose}>×</button>
        <p class="eyebrow">{isHost ? 'HOST A ROOM' : 'JOIN A ROOM'}</p>
        <h1 id="pairing-title">
          {isHost ? waiting ? 'Connecting player' : 'Invite players' : step === 'answer' ? 'Send your reply' : 'Enter host code'}
        </h1>
        <p class="pairing-prompt">
          {isHost
            ? waiting
              ? 'Keep this tab open. The room will open automatically when your friend connects.'
              : 'Share your invite code. Friends use it to join, then send their reply code back here.'
            : step === 'answer'
              ? 'Copy this reply code and paste it into the host tab. Keep this tab open.'
              : 'Paste the host’s invite code below, or scan the code from the host’s screen.'}
        </p>
        <div class="mode-toggle" role="group" aria-label="Connection mode">
          <button disabled={modeDisabled} class={!internetMode ? 'selected' : ''} onClick={() => onModeChange(false)}>Offline hotspot</button>
          <button disabled={modeDisabled} class={internetMode ? 'selected' : ''} onClick={() => onModeChange(true)}>Internet STUN</button>
        </div>
        <p class="mode-hint">{internetMode ? 'Both tabs must use Internet STUN.' : 'Use Offline when devices share Wi-Fi or a hotspot.'}</p>
        {signal && !waiting && (
          <section class="pairing-code-card">
            <h2>{step === 'answer' ? 'Your reply code' : 'Your host invite code'}</h2>
            <div class="qr-frame">
              {qrData ? <img src={qrData} alt={`${step === 'answer' ? 'Reply' : 'Host invite'} QR code`} /> : <div class="qr-loading">Preparing QR…</div>}
            </div>
            <button class="button button-secondary" onClick={() => void copySignal()}>
              Copy {step === 'answer' ? 'reply' : 'invite'} code
            </button>
            {copyFeedback && <p class="copy-feedback" role="status">{copyFeedback}</p>}
          </section>
        )}
        {waiting && <div class="waiting-dots" aria-label="Waiting for connection"><i /><i /><i /></div>}
        {error && <p class="error-message" role="alert">{error}</p>}
        {cameraError && <p class="error-message" role="alert">{cameraError}</p>}
        {!waiting && !(role === 'join' && step === 'answer') && (
          <section class="pairing-input-card">
            <h2>{isHost ? 'Connect a friend' : 'Join the host room'}</h2>
            <label for="manual-signal">{isHost ? 'Paste the player reply code' : 'Paste the host invite code'}</label>
            <textarea
              id="manual-signal"
              value={manualValue}
              onInput={(event) => setManualValue((event.currentTarget as HTMLTextAreaElement).value)}
              placeholder={isHost ? 'Paste reply code here' : 'Paste host invite code here'}
              rows={3}
            />
            <button class="button button-primary" disabled={!manualValue.trim()} onClick={() => onScan(manualValue.trim())}>
              {isHost ? 'Connect player' : 'Join room'}
            </button>
            {scannerOpen && <div id="pairing-reader" class="camera-view" />}
            <button class="text-button scan-toggle" onClick={() => setScannerOpen(!scannerOpen)}>
              {scannerOpen ? 'Close camera' : `Scan ${isHost ? 'player reply' : 'host invite'} QR instead`}
            </button>
          </section>
        )}
        {isHost && !waiting && (
          <button class="button button-secondary room-button" onClick={onContinue}>
            Go to room
          </button>
        )}
    </section>
  );
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : 'Something went wrong while preparing the QR code.';
}
