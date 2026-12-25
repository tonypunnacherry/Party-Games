export interface NetworkProfile {
  internetAvailable: boolean;
  publicIPv4?: string;
  sharedIpHash?: string;
}

export const INTERNET_CHECK_TIMEOUT_MS = 1500;
const IP_CHECK_URL = 'https://api4.ipify.org?format=json';
const ONLINE_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

let startupProfile: Promise<NetworkProfile> | undefined;

export function getNetworkProfile(): Promise<NetworkProfile> {
  startupProfile ??= detectNetworkProfile();
  return startupProfile;
}

export async function detectNetworkProfile(
  fetcher: typeof fetch = fetch,
  timeoutMs = INTERNET_CHECK_TIMEOUT_MS,
): Promise<NetworkProfile> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error('Public IP lookup timed out.'));
    }, timeoutMs);
  });

  try {
    const response = await Promise.race([
      fetcher(IP_CHECK_URL, { signal: controller.signal, cache: 'no-store' }),
      timeout,
    ]);
    if (!response.ok) return { internetAvailable: false };

    const body: unknown = await Promise.race([response.json(), timeout]);
    if (!isRecord(body) || typeof body.ip !== 'string' || !isIPv4(body.ip)) {
      return { internetAvailable: false };
    }

    const sharedIpHash = await hashPublicIPv4(body.ip);
    return { internetAvailable: true, publicIPv4: body.ip, sharedIpHash };
  } catch {
    return { internetAvailable: false };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export function iceServersForProfile(profile: NetworkProfile): RTCIceServer[] {
  return profile.internetAvailable ? ONLINE_ICE_SERVERS.map((server) => ({ ...server })) : [];
}

async function hashPublicIPv4(ip: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function isIPv4(value: string): boolean {
  const parts = value.split('.');
  return parts.length === 4 && parts.every((part) =>
    /^\d{1,3}$/.test(part) && Number(part) >= 0 && Number(part) <= 255,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
