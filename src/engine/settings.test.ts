import { describe, expect, it } from 'vitest';
import { LocalSettingsStore } from './LocalSettingsStore';
import { defaultGameSettings, resolveGameSettings } from './settings';
import type { GameSettingDefinition } from './types';

const definitions: GameSettingDefinition[] = [
  {
    key: 'rounds',
    label: 'Rounds',
    type: 'select',
    defaultValue: 13,
    options: [
      { label: '3', value: 3 },
      { label: '13', value: 13 },
    ],
  },
  { key: 'private', label: 'Private', type: 'toggle', defaultValue: true },
];

describe('game settings', () => {
  it('resolves declared defaults and rejects values outside the game definition', () => {
    expect(defaultGameSettings(definitions)).toEqual({ rounds: 13, private: true });
    expect(resolveGameSettings(definitions, { rounds: 3, private: false })).toEqual({
      rounds: 3,
      private: false,
    });
    expect(() => resolveGameSettings(definitions, { rounds: 5 })).toThrow(/Rounds/);
    expect(() => resolveGameSettings(definitions, { extra: true })).toThrow(/Unknown game setting/);
  });

  it('persists device-wide and per-game preferences separately', () => {
    const storage = new MemoryStorage();
    const settings = new LocalSettingsStore(storage);
    settings.saveGeneral({
      topology: 'shared-board',
      reduceMotion: true,
      soundHaptics: false,
      theme: 'dark',
    });
    settings.saveGameSettings('high-card', { cardStyle: 'high-contrast' });

    const restored = new LocalSettingsStore(storage);
    expect(restored.getGeneral()).toEqual({
      topology: 'shared-board',
      reduceMotion: true,
      soundHaptics: false,
      theme: 'dark',
    });
    expect(restored.getGameSettings('high-card', [
      {
        key: 'cardStyle',
        label: 'Card style',
        type: 'select',
        defaultValue: 'classic',
        options: [
          { label: 'Classic', value: 'classic' },
          { label: 'High contrast', value: 'high-contrast' },
        ],
      },
    ])).toEqual({ cardStyle: 'high-contrast' });
    expect(restored.getGameSettings('another-game')).toEqual({});
  });
});

class MemoryStorage implements Storage {
  private readonly data = new Map<string, string>();

  get length(): number { return this.data.size; }
  clear(): void { this.data.clear(); }
  getItem(key: string): string | null { return this.data.get(key) ?? null; }
  key(index: number): string | null { return [...this.data.keys()][index] ?? null; }
  removeItem(key: string): void { this.data.delete(key); }
  setItem(key: string, value: string): void { this.data.set(key, value); }
}
