import type { GameSettingDefinition, GameSettingValue } from './types';

export function defaultGameSettings(
  definitions: readonly GameSettingDefinition[] = [],
): Record<string, GameSettingValue> {
  return Object.fromEntries(definitions.map(({ key, defaultValue }) => [key, defaultValue]));
}

export function resolveGameSettings(
  definitions: readonly GameSettingDefinition[] = [],
  values: Readonly<Record<string, unknown>> = {},
): Record<string, GameSettingValue> {
  const knownKeys = new Set(definitions.map(({ key }) => key));
  const unknownKey = Object.keys(values).find((key) => !knownKeys.has(key));
  if (unknownKey) throw new Error(`Unknown game setting: ${unknownKey}.`);

  return Object.fromEntries(definitions.map((definition) => {
    const value = Object.hasOwn(values, definition.key) ? values[definition.key] : definition.defaultValue;
    if (!isValidValue(definition, value)) {
      throw new Error(`Invalid value for game setting "${definition.label}".`);
    }
    return [definition.key, value];
  }));
}

function isValidValue(definition: GameSettingDefinition, value: unknown): value is GameSettingValue {
  if (definition.type === 'toggle') return typeof value === 'boolean';
  if (definition.type === 'select') {
    return definition.options.some((option) =>
      typeof option.value === typeof value && option.value === value,
    );
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) return false;
  if (value < definition.min || value > definition.max) return false;
  const step = definition.step ?? 1;
  return step > 0 && Math.abs((value - definition.min) / step - Math.round((value - definition.min) / step)) < 1e-8;
}
