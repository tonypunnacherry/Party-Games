import { describe, expect, it } from 'vitest';
import { decodeSignal, encodeSignal, encodeSignalUrl } from './SignalCodec';

describe('SignalCodec', () => {
  it('round-trips an SDP payload through a URI-safe compressed string', () => {
    const payload = {
      version: 1 as const,
      kind: 'offer' as const,
      peerId: 'player-1',
      signal: { type: 'offer' as const, sdp: 'v=0\r\na=ice-ufrag:party' },
    };
    const encoded = encodeSignal(payload);
    expect(encoded).not.toContain('+');
    expect(decodeSignal(encoded)).toEqual(payload);
  });

  it('rejects malformed or unsupported signals', () => {
    expect(() => decodeSignal('garbage')).toThrow();
    expect(() => decodeSignal(encodeURIComponent('{"version":2}'))).toThrow();
  });

  it.each([
    ['offer', 'o'],
    ['answer', 'a'],
  ] as const)('encodes a %s as a camera-openable link', (kind, marker) => {
    const payload = {
      version: 1 as const,
      kind,
      peerId: 'player-1',
      signal: { type: kind, sdp: 'v=0\r\na=ice-ufrag:party' },
    };
    const url = encodeSignalUrl(payload, 'https://games.example/party/');
    expect(new URL(url).hash).toMatch(new RegExp(`^#${marker}=`));
    expect(decodeSignal(url)).toEqual(payload);
  });

  it('continues to accept the original compressed pairing token', () => {
    const payload = {
      version: 1 as const,
      kind: 'offer' as const,
      peerId: 'player-1',
      signal: { type: 'offer' as const, sdp: 'v=0' },
    };
    expect(decodeSignal(encodeSignal(payload))).toEqual(payload);
  });

  it('rejects unsupported signal URL fragments', () => {
    expect(() => decodeSignal('https://games.example/party/#r=1234')).toThrow(/supported pairing code/);
  });
});
