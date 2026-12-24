interface PinRecord {
  salt: string;
  hash: string;
}

type PinHasher = (salt: string, pin: string) => Promise<string>;
type SaltGenerator = () => string;

const STORAGE_KEY = 'hotspot-party-seat-pins-v1';

export class SeatPinStore {
  private readonly storage: Storage;
  private readonly hashPin: PinHasher;
  private readonly createSalt: SaltGenerator;

  constructor(
    storage: Storage = window.localStorage,
    hashPin: PinHasher = sha256,
    createSalt: SaltGenerator = randomSalt,
  ) {
    this.storage = storage;
    this.hashPin = hashPin;
    this.createSalt = createSalt;
  }

  hasPin(seatId: string): boolean {
    return this.read()[seatId] !== undefined;
  }

  getProtectedSeatIds(): string[] {
    return Object.keys(this.read());
  }

  async setPin(seatId: string, pin: string): Promise<void> {
    if (!seatId) throw new Error('Choose a player seat before setting a PIN.');
    if (!/^\d{4,8}$/.test(pin)) throw new Error('PINs must contain 4–8 digits.');
    const salt = this.createSalt();
    const hash = await this.hashPin(salt, pin);
    const pins = this.read();
    pins[seatId] = { salt, hash };
    this.storage.setItem(STORAGE_KEY, JSON.stringify(pins));
  }

  async verifyPin(seatId: string, pin: string): Promise<boolean> {
    const record = this.read()[seatId];
    if (!record || !/^\d{4,8}$/.test(pin)) return false;
    const hash = await this.hashPin(record.salt, pin);
    return constantTimeEqual(record.hash, hash);
  }

  removePin(seatId: string): void {
    const pins = this.read();
    delete pins[seatId];
    this.storage.setItem(STORAGE_KEY, JSON.stringify(pins));
  }

  private read(): Record<string, PinRecord> {
    const raw = this.storage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new Error('Saved player PIN data is invalid.');
    }
    for (const record of Object.values(parsed)) {
      if (
        typeof record !== 'object' ||
        record === null ||
        !('salt' in record) ||
        typeof record.salt !== 'string' ||
        !('hash' in record) ||
        typeof record.hash !== 'string'
      ) {
        throw new Error('Saved player PIN data is invalid.');
      }
    }
    return parsed as Record<string, PinRecord>;
  }
}

async function sha256(salt: string, pin: string): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error('PIN protection requires a secure browser context.');
  const bytes = new TextEncoder().encode(`${salt}:${pin}`);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function randomSalt(): string {
  if (!globalThis.crypto?.getRandomValues) throw new Error('Secure random numbers are unavailable.');
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}
