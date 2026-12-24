import { resolveGameSettings } from './settings';
import type { GameSettingDefinition, GameSettingValue, ScreenTopology } from './types';

export type AppTheme = 'system' | 'light' | 'dark';

export interface GeneralLocalSettings {
  topology: ScreenTopology;
  reduceMotion: boolean;
  soundHaptics: boolean;
  theme: AppTheme;
}

interface StoredSettings {
  general?: Partial<GeneralLocalSettings>;
  games?: Record<string, Record<string, unknown>>;
}

const STORAGE_KEY = 'hotspot-party-settings-v1';

export const DEFAULT_GENERAL_SETTINGS: GeneralLocalSettings = {
  topology: 'symmetric',
  reduceMotion: false,
  soundHaptics: false,
  theme: 'system',
};

export class LocalSettingsStore {
  constructor(private readonly storage: Storage = window.localStorage) {}

  getGeneral(): GeneralLocalSettings {
    const stored = this.read().general;
    return {
      topology: stored?.topology === 'shared-board' ? 'shared-board' : 'symmetric',
      reduceMotion: stored?.reduceMotion === true,
      soundHaptics: stored?.soundHaptics === true,
      theme: stored?.theme === 'light' || stored?.theme === 'dark' ? stored.theme : 'system',
    };
  }

  saveGeneral(settings: GeneralLocalSettings): void {
    const data = this.read();
    data.general = settings;
    this.write(data);
  }

  getGameSettings(gameId: string, definitions: readonly GameSettingDefinition[] = []): Record<string, GameSettingValue> {
    return resolveGameSettings(definitions, this.read().games?.[gameId]);
  }

  saveGameSettings(gameId: string, settings: Readonly<Record<string, GameSettingValue>>): void {
    const data = this.read();
    data.games ??= {};
    data.games[gameId] = { ...settings };
    this.write(data);
  }

  private read(): StoredSettings {
    const raw = this.storage.getItem(STORAGE_KEY);
    if (!raw) return {};
    try {
      const value: unknown = JSON.parse(raw);
      if (typeof value === 'object' && value !== null) return value as StoredSettings;
    } catch {
      this.storage.removeItem(STORAGE_KEY);
    }
    return {};
  }

  private write(settings: StoredSettings): void {
    this.storage.setItem(STORAGE_KEY, JSON.stringify(settings));
  }
}
