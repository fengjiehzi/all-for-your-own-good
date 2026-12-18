/**
 * 24 条核心拟物音效目录（对齐 client/scripts/audio/SfxCatalog.cs）。
 * 当前仓库未收录 MP3/OGG 音频素材，因此全部用 Web Audio Oscillator / Noise Buffer 程序化合成；
 * 后续若有真实音频文件，只需在此处为条目补 URL 并优先播放即可。
 */

export type SfxId =
  | 'step_street' | 'step_wood' | 'step_tile' | 'key_turn'
  | 'sfx_clock_tick_normal'
  | 'sfx_clock_tick_urgent'
  | 'sfx_wechat_ping'
  | 'sfx_wechat_send'
  | 'sfx_redpen_scratch'
  | 'sfx_redpen_cross'
  | 'sfx_correction_tape'
  | 'sfx_door_handle_rattle'
  | 'sfx_door_creak_peek'
  | 'sfx_lock_drawer_click'
  | 'sfx_stamp_seal'
  | 'sfx_paper_flip_card'
  | 'sfx_calculator_beeps'
  | 'sfx_fridge_magnet_snap'
  | 'sfx_lamp_switch_buzz'
  | 'sfx_school_bell_distant'
  | 'sfx_chalk_snap'
  | 'sfx_chair_scrape'
  | 'sfx_deep_breath_relief'
  | 'sfx_printer_dotmatrix'
  | 'sfx_phone_vibrate_table'
  | 'sfx_envelope_tear'
  | 'sfx_page_tear_notebook'
  | 'sfx_camera_shutter_memory';

export interface SfxDefinition {
  id: SfxId;
  /** SFX-01 … SFX-24。 */
  code: string;
  label: string;
}

export const SFX_CATALOG: readonly SfxDefinition[] = [
  { id: 'sfx_clock_tick_normal', code: 'SFX-01', label: '挂钟常规走时' },
  { id: 'sfx_clock_tick_urgent', code: 'SFX-02', label: '挂钟急促走时' },
  { id: 'sfx_wechat_ping', code: 'SFX-03', label: '微信提示叮咚' },
  { id: 'sfx_wechat_send', code: 'SFX-04', label: '微信发送' },
  { id: 'sfx_redpen_scratch', code: 'SFX-05', label: '红笔划纸' },
  { id: 'sfx_redpen_cross', code: 'SFX-06', label: '红笔打叉' },
  { id: 'sfx_correction_tape', code: 'SFX-07', label: '涂改液涂抹' },
  { id: 'sfx_door_handle_rattle', code: 'SFX-08', label: '门把手拧动' },
  { id: 'sfx_door_creak_peek', code: 'SFX-09', label: '房门吱呀推开' },
  { id: 'sfx_lock_drawer_click', code: 'SFX-10', label: '抽屉锁扣弹开' },
  { id: 'sfx_stamp_seal', code: 'SFX-11', label: '印章落纸' },
  { id: 'sfx_paper_flip_card', code: 'SFX-12', label: '翻纸牌' },
  { id: 'sfx_calculator_beeps', code: 'SFX-13', label: '计算器按键' },
  { id: 'sfx_fridge_magnet_snap', code: 'SFX-14', label: '冰箱贴吸附' },
  { id: 'sfx_lamp_switch_buzz', code: 'SFX-15', label: '台灯开关电流声' },
  { id: 'sfx_school_bell_distant', code: 'SFX-16', label: '远处校园铃声' },
  { id: 'sfx_chalk_snap', code: 'SFX-17', label: '粉笔折断' },
  { id: 'sfx_chair_scrape', code: 'SFX-18', label: '椅子拖地' },
  { id: 'sfx_deep_breath_relief', code: 'SFX-19', label: '深呼吸' },
  { id: 'sfx_printer_dotmatrix', code: 'SFX-20', label: '针式打印机' },
  { id: 'sfx_phone_vibrate_table', code: 'SFX-21', label: '手机桌面震动' },
  { id: 'sfx_envelope_tear', code: 'SFX-22', label: '撕开信封' },
  { id: 'sfx_page_tear_notebook', code: 'SFX-23', label: '撕下日记本页' },
  { id: 'sfx_camera_shutter_memory', code: 'SFX-24', label: '回忆快门' },
];

interface ToneOptions {
  freq: number;
  endFreq?: number;
  duration: number;
  gain: number;
  type?: OscillatorType;
  when: number;
}

interface NoiseOptions {
  duration: number;
  gain: number;
  freq?: number;
  q?: number;
  type?: BiquadFilterType;
  when: number;
}

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();

function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const cached = noiseCache.get(ctx);
  if (cached !== undefined) {
    return cached;
  }
  const length = Math.max(1, Math.floor(ctx.sampleRate * 1.2));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < length; index += 1) {
    data[index] = Math.random() * 2 - 1;
  }
  noiseCache.set(ctx, buffer);
  return buffer;
}

function playTone(ctx: BaseAudioContext, destination: AudioNode, options: ToneOptions): void {
  const start = options.when;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = options.type ?? 'sine';
  oscillator.frequency.setValueAtTime(Math.max(1, options.freq), start);
  if (options.endFreq !== undefined) {
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, options.endFreq), start + options.duration);
  }
  const peak = Math.max(0.0002, options.gain);
  const attack = Math.min(0.012, options.duration * 0.25);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peak, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + options.duration);
  oscillator.connect(gain);
  gain.connect(destination);
  oscillator.start(start);
  oscillator.stop(start + options.duration + 0.03);
}

function playNoise(ctx: BaseAudioContext, destination: AudioNode, options: NoiseOptions): void {
  const start = options.when;
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer(ctx);
  source.loop = false;
  const filter = ctx.createBiquadFilter();
  filter.type = options.type ?? 'bandpass';
  filter.frequency.setValueAtTime(options.freq ?? 1800, start);
  filter.Q.value = options.q ?? 0.8;
  const gain = ctx.createGain();
  const peak = Math.max(0.0002, options.gain);
  const attack = Math.min(0.02, options.duration * 0.3);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peak, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + options.duration);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(destination);
  source.start(start, Math.random() * 0.5);
  source.stop(start + options.duration + 0.03);
}

function click(ctx: BaseAudioContext, destination: AudioNode, when: number, gain = 0.05): void {
  playTone(ctx, destination, { freq: 1600, duration: 0.02, gain, type: 'triangle', when });
}

function thump(ctx: BaseAudioContext, destination: AudioNode, when: number, gain = 0.1): void {
  playTone(ctx, destination, { freq: 130, endFreq: 60, duration: 0.16, gain, when });
}

/** 播放一条拟物音效。 */
export function playSfx(ctx: BaseAudioContext, destination: AudioNode, id: SfxId, when?: number): void {
  const t = when ?? ctx.currentTime;
  switch (id) {
    case 'sfx_clock_tick_normal':
      playTone(ctx, destination, { freq: 1900, duration: 0.03, gain: 0.045, type: 'triangle', when: t });
      playNoise(ctx, destination, { duration: 0.025, gain: 0.025, freq: 3400, q: 1.4, when: t });
      break;
    case 'sfx_clock_tick_urgent':
      playTone(ctx, destination, { freq: 2350, duration: 0.026, gain: 0.07, type: 'square', when: t });
      thump(ctx, destination, t, 0.03);
      break;
    case 'sfx_wechat_ping':
      playTone(ctx, destination, { freq: 988, duration: 0.12, gain: 0.05, type: 'sine', when: t });
      playTone(ctx, destination, { freq: 1319, duration: 0.14, gain: 0.045, type: 'sine', when: t + 0.09 });
      break;
    case 'sfx_wechat_send':
      playNoise(ctx, destination, { duration: 0.12, gain: 0.04, freq: 2200, q: 1.1, when: t });
      playTone(ctx, destination, { freq: 700, endFreq: 1100, duration: 0.1, gain: 0.03, when: t });
      break;
    case 'sfx_redpen_scratch':
      playNoise(ctx, destination, { duration: 0.22, gain: 0.045, freq: 2600, q: 2.2, when: t });
      playNoise(ctx, destination, { duration: 0.16, gain: 0.03, freq: 1700, q: 1.6, when: t + 0.05 });
      break;
    case 'sfx_redpen_cross':
      playNoise(ctx, destination, { duration: 0.1, gain: 0.05, freq: 1900, q: 2, when: t });
      playNoise(ctx, destination, { duration: 0.1, gain: 0.05, freq: 2300, q: 2, when: t + 0.11 });
      break;
    case 'sfx_correction_tape':
      playNoise(ctx, destination, { duration: 0.14, gain: 0.03, freq: 3000, q: 0.9, when: t });
      break;
    case 'step_street':
    case 'step_tile':
    case 'step_wood':
      playNoise(ctx, destination, { duration: 0.082, gain: 0.045, freq: id === 'step_street' ? 870 : 560, when: t });
      playTone(ctx, destination, { freq: id === 'step_wood' ? 158 : 110, endFreq: 65, duration: 0.09, gain: 0.036, when: t });
      if (id === 'step_tile') click(ctx, destination, t + 0.04, 0.018);
      break;
    case 'key_turn':
      playTone(ctx, destination, { freq: 1500, endFreq: 1100, duration: 0.06, gain: 0.015, when: t });
      click(ctx, destination, t, 0.05);
      click(ctx, destination, t + 0.1, 0.06);
      break;
    case 'sfx_door_handle_rattle':
      click(ctx, destination, t, 0.05);
      click(ctx, destination, t + 0.09, 0.04);
      playTone(ctx, destination, { freq: 420, duration: 0.06, gain: 0.03, type: 'triangle', when: t + 0.045 });
      break;
    case 'sfx_door_creak_peek':
      playTone(ctx, destination, { freq: 150, endFreq: 96, duration: 0.55, gain: 0.03, type: 'sawtooth', when: t });
      playNoise(ctx, destination, { duration: 0.5, gain: 0.012, freq: 700, q: 3, when: t });
      break;
    case 'sfx_lock_drawer_click':
      click(ctx, destination, t, 0.06);
      thump(ctx, destination, t + 0.02, 0.06);
      break;
    case 'sfx_stamp_seal':
      thump(ctx, destination, t, 0.13);
      playNoise(ctx, destination, { duration: 0.1, gain: 0.05, freq: 1000, q: 0.7, type: 'lowpass', when: t });
      break;
    case 'sfx_paper_flip_card':
      playNoise(ctx, destination, { duration: 0.16, gain: 0.045, freq: 1500, q: 0.6, type: 'highpass', when: t });
      break;
    case 'sfx_calculator_beeps':
      for (let index = 0; index < 3; index += 1) {
        playTone(ctx, destination, { freq: 1046, duration: 0.05, gain: 0.03, type: 'square', when: t + index * 0.08 });
      }
      break;
    case 'sfx_fridge_magnet_snap':
      click(ctx, destination, t, 0.045);
      playTone(ctx, destination, { freq: 320, duration: 0.05, gain: 0.035, type: 'triangle', when: t });
      break;
    case 'sfx_lamp_switch_buzz':
      click(ctx, destination, t, 0.05);
      playTone(ctx, destination, { freq: 120, duration: 0.22, gain: 0.025, type: 'sawtooth', when: t + 0.01 });
      break;
    case 'sfx_school_bell_distant':
      playTone(ctx, destination, { freq: 660, duration: 0.9, gain: 0.018, type: 'sine', when: t });
      playTone(ctx, destination, { freq: 880, duration: 0.8, gain: 0.013, type: 'sine', when: t + 0.04 });
      break;
    case 'sfx_chalk_snap':
      playNoise(ctx, destination, { duration: 0.03, gain: 0.04, freq: 3200, q: 1.2, when: t });
      playTone(ctx, destination, { freq: 1500, duration: 0.02, gain: 0.03, type: 'triangle', when: t });
      break;
    case 'sfx_chair_scrape':
      playNoise(ctx, destination, { duration: 0.35, gain: 0.045, freq: 650, q: 1.6, when: t });
      break;
    case 'sfx_deep_breath_relief':
      playNoise(ctx, destination, { duration: 0.75, gain: 0.03, freq: 480, q: 0.6, type: 'lowpass', when: t });
      break;
    case 'sfx_printer_dotmatrix':
      for (let index = 0; index < 6; index += 1) {
        click(ctx, destination, t + index * 0.035, 0.025);
      }
      break;
    case 'sfx_phone_vibrate_table':
      for (let index = 0; index < 3; index += 1) {
        playTone(ctx, destination, { freq: 58, duration: 0.12, gain: 0.05, type: 'square', when: t + index * 0.18 });
      }
      break;
    case 'sfx_envelope_tear':
      playNoise(ctx, destination, { duration: 0.25, gain: 0.04, freq: 2300, q: 1.4, when: t });
      break;
    case 'sfx_page_tear_notebook':
      playNoise(ctx, destination, { duration: 0.12, gain: 0.045, freq: 1700, q: 1.8, when: t });
      playNoise(ctx, destination, { duration: 0.1, gain: 0.035, freq: 2100, q: 1.8, when: t + 0.13 });
      break;
    case 'sfx_camera_shutter_memory':
      click(ctx, destination, t, 0.06);
      playNoise(ctx, destination, { duration: 0.06, gain: 0.03, freq: 4200, q: 0.8, type: 'highpass', when: t + 0.08 });
      break;
    default:
      break;
  }
}
