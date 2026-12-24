import { describe, expect, it } from 'vitest';
import { decodeSignal, encodeSignal } from './SignalCodec';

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
});
