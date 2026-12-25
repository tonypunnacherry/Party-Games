import { describe, expect, it, vi } from 'vitest';
import { detectNetworkProfile, iceServersForProfile, INTERNET_CHECK_TIMEOUT_MS } from './connectionManager';

describe('connectionManager network detection', () => {
  it('uses the IPv4 lookup and returns a hash for a public address', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue({
      ok: true,
      json: async () => ({ ip: '203.0.113.7' }),
    } as Response);

    const profile = await detectNetworkProfile(fetcher);

    expect(fetcher).toHaveBeenCalledWith(
      'https://api4.ipify.org?format=json',
      expect.objectContaining({ cache: 'no-store', signal: expect.any(AbortSignal) }),
    );
    expect(profile).toMatchObject({
      internetAvailable: true,
      publicIPv4: '203.0.113.7',
      sharedIpHash: expect.stringMatching(/^[a-f0-9]{64}$/),
    });
    expect(iceServersForProfile(profile)).toEqual([
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
    ]);
  });

  it('falls back to host-only ICE when the public IP check fails', async () => {
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error('offline'));
    const profile = await detectNetworkProfile(fetcher);

    expect(profile.internetAvailable).toBe(false);
    expect(iceServersForProfile(profile)).toEqual([]);
  });

  it('aborts a stalled IPv4 lookup at the configured startup deadline', async () => {
    vi.useFakeTimers();
    try {
      const fetcher = vi.fn<typeof fetch>(() => new Promise(() => undefined));
      const detection = detectNetworkProfile(fetcher);
      await vi.advanceTimersByTimeAsync(INTERNET_CHECK_TIMEOUT_MS);
      await expect(detection).resolves.toEqual({ internetAvailable: false });
      expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
