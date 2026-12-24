import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PairingModal } from './PairingModal';

const qrImageMock = vi.hoisted(() => ({
  scanFile: vi.fn(),
  clear: vi.fn(),
  start: vi.fn(),
  stop: vi.fn(),
  getCameras: vi.fn(),
}));

vi.mock('html5-qrcode', () => ({
  Html5QrcodeSupportedFormats: { QR_CODE: 0 },
  Html5Qrcode: class {
    static getCameras = qrImageMock.getCameras;
    scanFile = qrImageMock.scanFile;
    clear = qrImageMock.clear;
    start = qrImageMock.start;
    stop = qrImageMock.stop;
  },
}));

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  qrImageMock.scanFile.mockResolvedValue('decoded-signal');
  qrImageMock.start.mockResolvedValue(null);
  qrImageMock.stop.mockResolvedValue(undefined);
  qrImageMock.getCameras.mockResolvedValue([]);
});

function renderJoinPairing(onScan = vi.fn()) {
  render(
    <PairingModal
      role="join"
      signal=""
      step="offer"
      onScan={onScan}
      onRetry={vi.fn()}
      onClose={vi.fn()}
      onContinue={vi.fn()}
    />,
  );
}

describe('PairingModal QR photo capture', () => {
  it('decodes an image captured or selected by the user and continues pairing', async () => {
    const onScan = vi.fn();
    renderJoinPairing(onScan);
    const input = screen.getByLabelText('Take or choose a QR photo') as HTMLInputElement;
    const photo = new File(['qr image'], 'host-invite.png', { type: 'image/png' });

    fireEvent.change(input, { target: { files: [photo] } });

    await waitFor(() => expect(onScan).toHaveBeenCalledWith('decoded-signal'));
    expect(qrImageMock.scanFile).toHaveBeenCalledWith(photo, false);
    expect(qrImageMock.clear).toHaveBeenCalledOnce();
  });

  it('explains unreadable photos and offers a retry for pairing failures', async () => {
    qrImageMock.scanFile.mockRejectedValueOnce(new Error('No QR code found.'));
    const onRetry = vi.fn();
    const onScan = vi.fn();
    render(
      <PairingModal
        role="join"
        signal=""
        step="offer"
        error="WebRTC connection failed."
        onScan={onScan}
        onRetry={onRetry}
        onClose={vi.fn()}
        onContinue={vi.fn()}
      />,
    );

    const input = screen.getByLabelText('Take or choose a QR photo') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(['not a qr'], 'photo.png', { type: 'image/png' })] },
    });

    expect(await screen.findByText(/Could not read a QR code from that photo.*No QR code found/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try pairing again' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('explains camera permission failures and keeps photo/manual alternatives available', async () => {
    qrImageMock.start.mockRejectedValueOnce(new DOMException('Permission denied', 'NotAllowedError'));
    renderJoinPairing();

    fireEvent.click(screen.getByRole('button', { name: 'Scan host invite QR instead' }));

    expect(await screen.findByText(/Camera permission was denied.*take\/select a QR photo or paste/)).toBeTruthy();
    expect(screen.getByLabelText('Take or choose a QR photo')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Join room' })).toBeTruthy();
  });

  it('prefers a rear camera and gives users guidance while scanning', async () => {
    qrImageMock.getCameras.mockResolvedValueOnce([
      { id: 'front-camera', label: 'Front camera' },
      { id: 'rear-camera', label: 'Back camera' },
    ]);
    renderJoinPairing();
    fireEvent.click(screen.getByRole('button', { name: 'Scan host invite QR instead' }));

    await waitFor(() => expect(qrImageMock.start).toHaveBeenCalledWith(
      'rear-camera',
      expect.objectContaining({ fps: 15 }),
      expect.any(Function),
      expect.any(Function),
    ));
    expect(await screen.findByText('Center the whole QR code in the frame.')).toBeTruthy();
  });
});
