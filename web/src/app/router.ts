/** 场景路由（hash 驱动，刷新后可通过存档恢复对局）。 */

export type ScreenName = 'boot' | 'menu' | 'story' | 'lobby' | 'game' | 'review' | 'endings' | 'settings';

const SCREEN_NAMES: readonly ScreenName[] = ['boot', 'menu', 'story', 'lobby', 'game', 'review', 'endings', 'settings'];

export class Router {
  private listeners = new Set<(screen: ScreenName) => void>();

  private current: ScreenName;

  constructor() {
    this.current = parseHash(window.location.hash);
    window.addEventListener('hashchange', () => {
      const next = parseHash(window.location.hash);
      if (next === this.current) {
        return;
      }
      this.current = next;
      this.emit();
    });
  }

  getScreen(): ScreenName {
    return this.current;
  }

  navigate(screen: ScreenName, replace = false): void {
    const target = `#/${screen}`;
    if (window.location.hash === target) {
      if (screen !== this.current) {
        this.current = screen;
        this.emit();
      }
      return;
    }
    if (replace) {
      window.history.replaceState(null, '', target);
      this.current = screen;
      this.emit();
      return;
    }
    window.location.hash = target;
  }

  subscribe(listener: (screen: ScreenName) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.current);
    }
  }
}

function parseHash(hash: string): ScreenName {
  const name = hash.replace(/^#\/?/, '');
  return (SCREEN_NAMES as readonly string[]).includes(name) ? (name as ScreenName) : 'boot';
}
