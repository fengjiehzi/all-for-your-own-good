import type { Router } from '../app/router';
import type { AppSettings } from '../app/appSettings';
import type { LocalMatchController } from '../app/localMatchController';

/** 屏幕渲染上下文。 */
export interface ScreenDeps {
  root: HTMLElement;
  router: Router;
  getSettings(): AppSettings;
  patchSettings(patch: Partial<AppSettings>): void;
  getController(): LocalMatchController | null;
  setController(controller: LocalMatchController | null): void;
  toast(message: string): void;
}

/** 屏幕渲染函数；返回可选的清理函数。 */
export type ScreenRender = (deps: ScreenDeps) => void | (() => void);
