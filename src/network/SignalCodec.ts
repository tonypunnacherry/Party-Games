import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from 'lz-string';
import type { SignalPayload } from './types';

export function encodeSignal(payload: SignalPayload): string {
  const encoded = compressToEncodedURIComponent(JSON.stringify(payload));
  if (!encoded) throw new Error('Unable to compress the WebRTC signal.');
  return encoded;
}

export function encodeSignalUrl(payload: SignalPayload, baseUrl = window.location.href): string {
  const url = new URL(baseUrl);
  url.hash = `${payload.kind === 'offer' ? '#o=' : '#a='}${encodeSignal(payload)}`;
  return url.toString();
}

export function decodeSignal(encoded: string): SignalPayload {
  const token = readSignalToken(encoded);
  const decoded = decompressFromEncodedURIComponent(token);
  if (decoded === null) throw new Error('This QR code is not a valid party-game signal.');

  let value: unknown;
  try {
    value = JSON.parse(decoded);
  } catch {
    throw new Error('This QR code contains an invalid signal.');
  }

  if (
    typeof value !== 'object' ||
    value === null ||
    !('version' in value) ||
    value.version !== 1 ||
    !('kind' in value) ||
    (value.kind !== 'offer' && value.kind !== 'answer') ||
    !('peerId' in value) ||
    typeof value.peerId !== 'string' ||
    !('signal' in value) ||
    typeof value.signal !== 'object' ||
    value.signal === null ||
    !('type' in value.signal) ||
    (value.kind === 'offer' && value.signal.type !== 'offer') ||
    (value.kind === 'answer' && value.signal.type !== 'answer') ||
    ('playerToken' in value && typeof value.playerToken !== 'string')
  ) {
    throw new Error('This QR code contains an unsupported signal.');
  }
  return value as SignalPayload;
}

export function readSignalToken(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) throw new Error('Enter or scan a pairing code.');

  let hash = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      hash = new URL(trimmed).hash;
    } catch {
      throw new Error('This is not a valid party-game link.');
    }
  }

  const match = /^#([oa])=(.+)$/.exec(hash);
  if (match) return match[2];
  if (hash.startsWith('#')) {
    throw new Error('This party-game link does not contain a supported pairing code.');
  }
  return trimmed;
}
