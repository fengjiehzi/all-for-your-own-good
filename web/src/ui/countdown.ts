/** 阶段倒计时与挂钟联动（无压力模式下暂停显示）。 */

export function formatSeconds(seconds: number | null): string {
  if (seconds === null) {
    return '—';
  }
  const clamped = Math.max(0, seconds);
  if (clamped >= 60) {
    const minutes = Math.floor(clamped / 60);
    const rest = Math.floor(clamped % 60);
    return `${minutes}:${String(rest).padStart(2, '0')}`;
  }
  return `${Math.ceil(clamped)}s`;
}

/** 挂钟节拍：剩余 > 20s → 60 BPM；<= 20s → 90 BPM；<= 10s → 120 BPM。 */
export function bpmFor(seconds: number | null): 60 | 90 | 120 {
  if (seconds === null) {
    return 60;
  }
  if (seconds <= 10) {
    return 120;
  }
  return seconds <= 20 ? 90 : 60;
}

/** 创建一个可复用的倒计时标签；返回更新函数。 */
export function createCountdown(element: HTMLElement): (seconds: number | null) => void {
  element.classList.add('countdown-label');
  return (seconds) => {
    element.textContent = formatSeconds(seconds);
    element.dataset.bpm = String(bpmFor(seconds));
    element.classList.toggle('countdown-urgent', seconds !== null && seconds <= 10);
  };
}
