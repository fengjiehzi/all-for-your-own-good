/** 应用设置（localStorage：afyg_web_settings_v1）。 */

export type TimerMode = 'relaxed' | 'standard';

export interface AppSettings {
  lowStimulation: boolean;
  lowAnxietyColor: boolean;
  masterVolume: number;
  ambienceVolume: number;
  sfxVolume: number;
  timerMode: TimerMode;
  hotseatSkipCurtain: boolean;
}

const SETTINGS_KEY = 'afyg_web_settings_v1';

const DEFAULT_SETTINGS: AppSettings = {
  lowStimulation: false,
  lowAnxietyColor: false,
  masterVolume: 0.8,
  ambienceVolume: 0.6,
  sfxVolume: 0.7,
  timerMode: 'relaxed',
  hotseatSkipCurtain: false,
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw === null) {
      return { ...DEFAULT_SETTINGS };
    }
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== 'object') {
      return { ...DEFAULT_SETTINGS };
    }
    const record = parsed as Record<string, unknown>;
    return {
      lowStimulation: typeof record.lowStimulation === 'boolean' ? record.lowStimulation : DEFAULT_SETTINGS.lowStimulation,
      lowAnxietyColor: typeof record.lowAnxietyColor === 'boolean' ? record.lowAnxietyColor : DEFAULT_SETTINGS.lowAnxietyColor,
      masterVolume: clampVolume(record.masterVolume, DEFAULT_SETTINGS.masterVolume),
      ambienceVolume: clampVolume(record.ambienceVolume, DEFAULT_SETTINGS.ambienceVolume),
      sfxVolume: clampVolume(record.sfxVolume, DEFAULT_SETTINGS.sfxVolume),
      timerMode: record.timerMode === 'standard' ? 'standard' : 'relaxed',
      hotseatSkipCurtain: record.hotseatSkipCurtain === true,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // 隐私模式或容量不足时静默降级。
  }
}

/** 局部更新并写回；返回更新后的完整设置。 */
export function patchSettings(patch: Partial<AppSettings>): AppSettings {
  const next = { ...loadSettings(), ...patch };
  saveSettings(next);
  return next;
}

function clampVolume(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return fallback;
  }
  return Math.min(1, Math.max(0, value));
}
