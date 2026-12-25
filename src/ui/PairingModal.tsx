import { useEffect, useRef, useState } from 'preact/hooks';
import type { Html5Qrcode } from 'html5-qrcode';
import QRCode from 'qrcode';

export type PairingRole = 'host' | 'join';

interface PairingModalProps {
  role: PairingRole;
  signal: string;
  step: 'offer' | 'answer' | 'waiting';
  error?: string;
  onScan: (signal: string) => void;
  onRetry: () => void;
  onClose: () => void;
  onContinue: () => void;
}

export function PairingModal({
  role,
  signal,
  step,
  error,
  onScan,
  onRetry,
  onClose,
  onContinue,
}: PairingModalProps) {
  const [qrData, setQrData] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [manualValue, setManualValue] = useState('');
  const [cameraError, setCameraError] = useState('');
  const [scanHint, setScanHint] = useState('');
  const [copyFeedback, setCopyFeedback] = useState('');
  const [scanningPhoto, setScanningPhoto] = useState(false);
  const scanner = useRef<Html5Qrcode | null>(null);

  useEffect(() => {
    let active = true;
    setCopyFeedback('');
    if (!signal) {
      setQrData('');
      return;
    }
    QRCode.toDataURL(signal, { width: 480, margin: 3, errorCorrectionLevel: 'M' })
      .then((data) => { if (active) setQrData(data); })
      .catch((cause: unknown) => { if (active) setCameraError(errorMessage(cause)); });
    return () => { active = false; };
  }, [signal]);

  useEffect(() => {
    if (!scannerOpen) return;
    let active = true;
    const hintTimer = window.setTimeout(() => {
      if (active) setScanHint('Keep the entire code in frame, steady and well lit. You can also paste the code or scan a photo.');
    }, 5000);
    void import('html5-qrcode')
      .then(async ({ Html5Qrcode: Html5QrcodeClient, Html5QrcodeSupportedFormats }) => {
        if (!active) return;
        setCameraError('');
        setScanHint('Center the whole QR code in the frame.');
        const instance = new Html5QrcodeClient('pairing-camera-reader', {
          formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
          verbose: false,
        });
        scanner.current = instance;
        let started = false;
        let scanned = false;
        const config = {
          fps: 15,
        };
        const onDecoded = (decoded: string) => {
          if (scanned) return;
          scanned = true;
          setCameraError('');
          setScanHint('');
          if (started) {
            void instance.stop().catch((cause: unknown) =>
              setCameraError(`Could not stop the camera: ${errorMessage(cause)}`),
            );
          }
          scanner.current = null;
          setScannerOpen(false);
          onScan(decoded);
        };
        try {
          const cameras = await Html5QrcodeClient.getCameras().catch(() => []);
          if (!active) return;
          const rearCamera = cameras.find(({ label }) => /back|rear|environment/i.test(label));
          const primaryCamera = rearCamera?.id ?? { facingMode: 'environment' };
          try {
            await instance.start(primaryCamera, config, onDecoded, () => undefined);
            started = true;
          } catch (primaryCause) {
            if (!active) return;
            const fallbackCamera = rearCamera ? { facingMode: 'environment' } : cameras[0]?.id;
            if (!fallbackCamera) throw primaryCause;
            await instance.start(fallbackCamera, config, onDecoded, () => undefined);
            started = true;
          }
        } catch (cameraCause) {
          if (!active) return;
          throw cameraCause;
        }
        if (!active && started) {
          await instance.stop();
          return;
        }
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setCameraError(cameraFailureMessage(cause));
        setScannerOpen(false);
      });
    return () => {
      active = false;
      window.clearTimeout(hintTimer);
      if (scanner.current) {
        const currentScanner = scanner.current;
        scanner.current = null;
        void currentScanner.stop().catch((cause: unknown) => {
          if (active) setCameraError(`Could not stop the camera: ${errorMessage(cause)}`);
        });
      }
    };
  }, [scannerOpen, onScan]);

  const isHost = role === 'host';
  const waiting = step === 'waiting';

  const copySignal = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard access is unavailable in this browser.');
      await navigator.clipboard.writeText(signal);
      setCopyFeedback(`${step === 'answer' ? 'Reply' : 'Host'} link copied.`);
    } catch (cause) {
      setCameraError(errorMessage(cause));
    }
  };

  const shareSignal = async () => {
    try {
      if (!navigator.share) throw new Error('Link sharing is unavailable in this browser.');
      await navigator.share({
        title: step === 'answer' ? 'Party Games reply' : 'Party Games invite',
        url: signal,
      });
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError') return;
      setCameraError(errorMessage(cause));
    }
  };

  const scanPhoto = (event: Event) => {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement)) return;
    const file = input.files?.[0];
    if (!file) return;

    setCameraError('');
    setScanningPhoto(true);
    void decodeQrPhoto(file, 'pairing-photo-reader')
      .then((decoded) => onScan(decoded))
      .catch((cause: unknown) => {
        setCameraError(`Could not read a QR code from that photo. ${errorMessage(cause)}`);
      })
      .finally(() => {
        input.value = '';
        setScanningPhoto(false);
      });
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
            : 'Paste the host’s invite code below, or scan the code from the host’s screen. Rejoining on this device reclaims your saved seat; the host must share a current invite code.'}
        </p>
        <p class="mode-hint">
          Connection is automatic. The app tries direct Wi-Fi and STUN-assisted routes without requiring a mode choice.
        </p>
        {signal && !waiting && (
          <section class="pairing-code-card">
            <h2>{step === 'answer' ? 'Your reply code' : 'Your host invite code'}</h2>
            <div class="qr-frame">
              {qrData ? <img src={qrData} alt={`${step === 'answer' ? 'Reply' : 'Host invite'} QR code`} /> : <div class="qr-loading">Preparing QR…</div>}
            </div>
            <button class="button button-secondary" onClick={() => void copySignal()}>
              Copy {step === 'answer' ? 'reply' : 'invite'} link
            </button>
            {typeof navigator.share === 'function' && (
              <button class="button button-secondary" onClick={() => void shareSignal()}>
                Share link
              </button>
            )}
            {copyFeedback && <p class="copy-feedback" role="status">{copyFeedback}</p>}
          </section>
        )}
        {waiting && <div class="waiting-dots" aria-label="Waiting for connection"><i /><i /><i /></div>}
        {error && <p class="error-message" role="alert">{error}</p>}
        {cameraError && <p class="error-message" role="alert">{cameraError}</p>}
        {scannerOpen && <p class="scan-instructions" role="status">{scanHint || 'Center the whole QR code in the frame.'}</p>}
        {error && (
          <button
            class="button button-secondary pairing-retry"
            onClick={() => {
              setCameraError('');
              onRetry();
            }}
          >
            Try pairing again
          </button>
        )}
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
            <button
              class="button button-primary"
              disabled={!manualValue.trim()}
              onClick={() => {
                setCameraError('');
                onScan(manualValue.trim());
              }}
            >
              {isHost ? 'Connect player' : 'Join room'}
            </button>
            <div
              id="pairing-camera-reader"
              class={scannerOpen ? 'camera-view' : 'camera-view camera-view-closed'}
            />
            <div class="photo-scan-control">
              <label class="button button-secondary" for="pairing-photo">
                {scanningPhoto ? 'Reading QR photo…' : 'Take or choose a QR photo'}
              </label>
              <input
                id="pairing-photo"
                class="pairing-photo-input"
                type="file"
                accept="image/*"
                capture="environment"
                disabled={scanningPhoto}
                onChange={scanPhoto}
              />
              <div id="pairing-photo-reader" class="pairing-photo-reader" aria-hidden="true" />
            </div>
            <button
              class="text-button scan-toggle"
              onClick={() => {
                setCameraError('');
                setScanHint('');
                setScannerOpen(!scannerOpen);
              }}
            >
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

async function decodeQrPhoto(file: File, elementId: string): Promise<string> {
  const { Html5Qrcode: Html5QrcodeClient } = await import('html5-qrcode');
  const decoder = new Html5QrcodeClient(elementId);
  try {
    return await decoder.scanFile(file, false);
  } finally {
    decoder.clear();
  }
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error && cause.message
    ? cause.message
    : 'The browser did not provide an error description.';
}

function cameraFailureMessage(cause: unknown): string {
  if (cause instanceof DOMException && cause.name === 'NotAllowedError') {
    return 'Camera permission was denied. Allow camera access in browser settings, or take/select a QR photo or paste the code instead.';
  }
  if (cause instanceof DOMException && cause.name === 'NotFoundError') {
    return 'No camera was found. Take/select a QR photo or paste the code instead.';
  }
  return `Could not start the camera: ${errorMessage(cause)}. You can take/select a QR photo or paste the code instead.`;
}
