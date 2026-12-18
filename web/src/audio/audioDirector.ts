import { NodeId } from '../core/contracts';
import type { ProjectedView } from '../core/projection/projectedViews';
import { loadSettings } from '../app/appSettings';
import { playSfx, type SfxId } from './sfxCatalog';

/**
 * Web Audio 三总线音频导演（对齐 client/scripts/audio/AudioDirector.cs 与 docs/engineering/03 §7.4）：
 * Ambience → LowPass(心理滤波) → Master → destination；FoleySFX → Master。
 * 心理压迫度只看本端 ProjectedView.selfState 与当前节点，绝不读取他方数值。
 */

export const AMBIENCE_BUS = 'Ambience_Bus';
export const FOLEY_SFX_BUS = 'Foley_SFX_Bus';
export const PSYCHOLOGICAL_FILTER_BUS = 'Psychological_Filter_Bus';

export const CLOCK_URGENT_THRESHOLD_SECONDS = 20;
export const CLOCK_CRITICAL_THRESHOLD_SECONDS = 10;
export const LOW_PASS_OPEN_HZ = 20000;
export const LOW_PASS_CLOSED_HZ = 1400;
export const TINNITUS_MIN_HZ = 320;
export const TINNITUS_MAX_HZ = 480;
export const SPRINT_MODERATE_PRESSURE = 0.65;

export interface AudioSettings {
  masterVolume: number;
  ambienceVolume: number;
  sfxVolume: number;
  lowStimulation: boolean;
}

/** 剩余秒数 → 挂钟 BPM（> 20s 60，<= 20s 90，<= 10s 120）。 */
export function clockBpmFor(secondsRemaining: number): 60 | 90 | 120 {
  if (secondsRemaining <= CLOCK_CRITICAL_THRESHOLD_SECONDS) {
    return 120;
  }
  return secondsRemaining <= CLOCK_URGENT_THRESHOLD_SECONDS ? 90 : 60;
}

/** 心理压迫度（0–1）→ 低通截止频率：0 全开 20kHz，1 压到 1.4kHz。 */
export function lowPassCutoffFor(pressure: number): number {
  const clamped = Math.min(1, Math.max(0, pressure));
  return LOW_PASS_OPEN_HZ + (LOW_PASS_CLOSED_HZ - LOW_PASS_OPEN_HZ) * clamped;
}

/** 单端计算心理压迫度：自身临界指标直接满压；否则按 visualStage 与冲刺节点换算。 */
export function psychologicalPressureFor(view: ProjectedView): number {
  const { critical, stage } = selfCriticalOf(view);
  if (critical) {
    return 1;
  }
  if (stage >= 3) {
    return 1;
  }
  if (isSprintNode(view.round) && stage >= 2) {
    return SPRINT_MODERATE_PRESSURE;
  }
  return 0;
}

function selfCriticalOf(view: ProjectedView): { critical: boolean; stage: number } {
  if (view.role === 'Parent') {
    return { critical: view.selfState.ANX_P >= 80, stage: view.selfState.visualStage };
  }
  if (view.role === 'Child') {
    return { critical: view.selfState.SAN < 25, stage: view.selfState.visualStage };
  }
  return { critical: view.selfState.BURNOUT_T >= 75, stage: view.selfState.visualStage };
}

function isSprintNode(round: NodeId): boolean {
  return round === NodeId.R10 || round === NodeId.R11 || round === NodeId.R12;
}

function toAudioSettings(settings: ReturnType<typeof loadSettings>): AudioSettings {
  return {
    masterVolume: settings.masterVolume,
    ambienceVolume: settings.ambienceVolume,
    sfxVolume: settings.sfxVolume,
    lowStimulation: settings.lowStimulation,
  };
}

export class AudioDirector {
  private ctx: AudioContext | null = null;

  private master: GainNode | null = null;

  private filter: BiquadFilterNode | null = null;

  private ambience: GainNode | null = null;
  private outdoorFilter: BiquadFilterNode | null = null;
  private outdoors = false;

  private foley: GainNode | null = null;

  private tinnitusGain: GainNode | null = null;

  private settings: AudioSettings = toAudioSettings(loadSettings());

  private sceneActive = false;

  private pressure = 0;

  private clockBpm = 0;

  private clockTimer: number | null = null;

  /** 浏览器要求用户手势后才能创建 / 恢复 AudioContext；可重复调用。 */
  unlock(): void {
    if (this.ctx !== null) {
      void this.ctx.resume();
      return;
    }
    if (typeof AudioContext === 'undefined') {
      return;
    }

    const ctx = new AudioContext();
    const master = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const ambience = ctx.createGain();
    const foley = ctx.createGain();

    master.gain.value = this.settings.masterVolume * 0.9;
    master.connect(ctx.destination);

    filter.type = 'lowpass';
    filter.frequency.value = LOW_PASS_OPEN_HZ;
    filter.Q.value = 0.7;
    filter.connect(master);

    ambience.gain.value = 0;
    ambience.connect(filter);

    foley.gain.value = this.settings.sfxVolume;
    foley.connect(master);

    // 环境底噪：循环白噪 + 极低 58Hz 嗡鸣，模拟房间/日光灯的持续存在感。
    const ambienceNoise = ctx.createBufferSource();
    const ambienceBuffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 2), ctx.sampleRate);
    const data = ambienceBuffer.getChannelData(0);
    for (let index = 0; index < data.length; index += 1) {
      data[index] = (Math.random() * 2 - 1) * 0.35;
    }
    ambienceNoise.buffer = ambienceBuffer;
    ambienceNoise.loop = true;
    const ambienceNoiseGain = ctx.createGain();
    ambienceNoiseGain.gain.value = 0.22;
    ambienceNoise.connect(ambienceNoiseGain);
    this.outdoorFilter = ctx.createBiquadFilter();
    this.outdoorFilter.type = 'lowpass';
    this.outdoorFilter.frequency.value = this.outdoors ? 540 : 18000;
    ambienceNoiseGain.connect(this.outdoorFilter);
    this.outdoorFilter.connect(ambience);
    ambienceNoise.start();

    const drone = ctx.createOscillator();
    drone.type = 'sine';
    drone.frequency.value = 58;
    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.04;
    drone.connect(droneGain);
    droneGain.connect(ambience);
    drone.start();

    // 耳鸣纯音：Lv.3 且未开低刺激时缓慢浮现（320–480Hz）。
    const tinnitus = ctx.createOscillator();
    tinnitus.type = 'sine';
    tinnitus.frequency.value = (TINNITUS_MIN_HZ + TINNITUS_MAX_HZ) / 2;
    const tinnitusGain = ctx.createGain();
    tinnitusGain.gain.value = 0;
    tinnitus.connect(tinnitusGain);
    tinnitusGain.connect(master);
    tinnitus.start();

    this.ctx = ctx;
    this.master = master;
    this.filter = filter;
    this.ambience = ambience;
    this.foley = foley;
    this.tinnitusGain = tinnitusGain;
    this.applySettings();
    this.applyPressure();
    void ctx.resume();
  }

  get unlocked(): boolean {
    return this.ctx !== null;
  }

  setSettings(settings: AudioSettings): void {
    this.settings = { ...settings };
    this.applySettings();
    this.applyPressure();
  }

  /** 进入对局 / 终章：开启环境底。 */
  startScene(): void {
    this.sceneActive = true;
    this.applySettings();
  }

  /** 离开对局：停止挂钟、环境底与耳鸣。 */
  stopScene(): void {
    this.sceneActive = false;
    this.stopClock();
    this.applySettings();
    this.applyPressure();
  }

  /** 按当前视角刷新心理低通与耳鸣（单端）。 */
  updateView(view: ProjectedView): void {
    this.pressure = psychologicalPressureFor(view);
    this.applyPressure();
  }

  /** 挂钟：seconds 为 null 表示暂停/无截止，停止节拍。 */
  setClock(seconds: number | null): void {
    if (this.ctx === null) {
      return;
    }
    if (seconds === null) {
      this.stopClock();
      return;
    }
    const bpm = clockBpmFor(seconds);
    if (this.clockBpm === bpm && this.clockTimer !== null) {
      return;
    }
    this.clearClockTimer();
    this.clockBpm = bpm;
    this.scheduleTick();
  }

  setOutdoors(value: boolean): void {
    this.outdoors = value;
    if (this.ctx) this.outdoorFilter?.frequency.setTargetAtTime(value ? 540 : 18000, this.ctx.currentTime, 0.15);
  }

  play(id: SfxId): void {
    if (this.ctx === null || this.foley === null) {
      return;
    }
    playSfx(this.ctx, this.foley, id);
  }

  dispose(): void {
    this.stopScene();
    if (this.ctx !== null) {
      const ctx = this.ctx;
      this.ctx = null;
      void ctx.close();
    }
    this.master = null;
    this.filter = null;
    this.ambience = null;
    this.outdoorFilter = null;
    this.foley = null;
    this.tinnitusGain = null;
  }

  private applySettings(): void {
    if (this.ctx === null || this.master === null || this.ambience === null || this.foley === null) {
      return;
    }
    const now = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.settings.masterVolume * 0.9, now, 0.08);
    this.foley.gain.setTargetAtTime(this.settings.sfxVolume, now, 0.08);
    const ambienceTarget = this.sceneActive ? this.settings.ambienceVolume * 0.45 : 0;
    this.ambience.gain.setTargetAtTime(ambienceTarget, now, 0.35);
  }

  private applyPressure(): void {
    if (this.ctx === null || this.filter === null || this.tinnitusGain === null) {
      return;
    }
    const now = this.ctx.currentTime;
    this.filter.frequency.setTargetAtTime(lowPassCutoffFor(this.pressure), now, 0.2);
    const tinnitusTarget = this.pressure >= 1 && !this.settings.lowStimulation && this.sceneActive ? 0.012 : 0;
    this.tinnitusGain.gain.setTargetAtTime(tinnitusTarget, now, 0.5);
  }

  private scheduleTick(): void {
    if (this.ctx === null) {
      return;
    }
    const intervalMs = 60000 / this.clockBpm;
    const bpm = this.clockBpm;
    this.clockTimer = window.setTimeout(() => {
      this.clockTimer = null;
      if (this.ctx === null || this.foley === null) {
        return;
      }
      playSfx(this.ctx, this.foley, bpm >= 90 ? 'sfx_clock_tick_urgent' : 'sfx_clock_tick_normal');
      this.scheduleTick();
    }, intervalMs);
  }

  private clearClockTimer(): void {
    if (this.clockTimer !== null) {
      window.clearTimeout(this.clockTimer);
      this.clockTimer = null;
    }
  }

  private stopClock(): void {
    this.clearClockTimer();
    this.clockBpm = 0;
  }
}

/** 全局单例：应用中唯一音频导演。 */
export const audioDirector = new AudioDirector();
