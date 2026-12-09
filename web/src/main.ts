import './styles/tokens.css';
import './styles/base.css';
import './styles/distortion.css';
import './styles/screens.css';
import './styles/stage.css';
import './styles/artSprite.css';

import { loadSettings, patchSettings, type AppSettings } from './app/appSettings';
import { audioDirector } from './audio/audioDirector';
import { LocalMatchController } from './app/localMatchController';
import { Router, type ScreenName } from './app/router';
import { renderBootScreen } from './screens/bootScreen';
import { renderEndingsScreen } from './screens/endingsScreen';
import { renderGameScreen } from './screens/gameScreen';
import { renderLobbyScreen } from './screens/lobbyScreen';
import { renderMainMenuScreen } from './screens/mainMenuScreen';
import { renderReviewScreen } from './screens/reviewScreen';
import { renderSettingsScreen } from './screens/settingsScreen';
import { renderStoryStageScreen } from './screens/storyStageScreen';
import { playScreenTransition } from './ui/screenTransition';
import type { ScreenDeps, ScreenRender } from './screens/types';

/** 应用入口：路由、全局设置与对局控制器。 */
class App {
  private readonly root: HTMLElement;

  private readonly router: Router;

  private settings: AppSettings;

  private controller: LocalMatchController | null = null;

  private cleanup: (() => void) | undefined;

  private firstRender = true;

  private toastElement: HTMLElement | null = null;

  private readonly deps: ScreenDeps;

  constructor() {
    const root = document.getElementById('app');
    if (root === null) {
      throw new Error('缺少 #app 挂载节点。');
    }
    this.root = root;
    this.router = new Router();
    this.settings = loadSettings();
    this.applySettingsClasses();

    this.deps = {
      root: this.root,
      router: this.router,
      getSettings: () => this.settings,
      patchSettings: (patch) => {
        this.settings = patchSettings(patch);
        this.applySettingsClasses();
      },
      getController: () => this.controller,
      setController: (controller) => {
        // 切换 / 清空对局前先废弃旧控制器，取消其待处理的 AI 回调，避免旧局继续写共用存档。
        if (this.controller !== null && this.controller !== controller) {
          this.controller.dispose();
        }
        this.controller = controller;
      },
      toast: (message) => this.showToast(message),
    };

    this.router.subscribe((screen) => this.render(screen));
    this.render(this.router.getScreen());

    // 浏览器自动播放策略：首次用户手势后再创建 / 恢复 AudioContext。
    window.addEventListener('pointerdown', () => audioDirector.unlock(), { once: true });
    window.addEventListener('keydown', () => audioDirector.unlock(), { once: true });
  }

  private render(screen: ScreenName): void {
    const swap = (): void => {
      // 转场期间可能又发生导航：只有目标仍是当前路由时才真正换页。
      if (this.router.getScreen() !== screen) {
        return;
      }
      if (typeof this.cleanup === 'function') {
        this.cleanup();
      }
      this.cleanup = undefined;
      this.root.replaceChildren();
      const renderer = screenRenderer(screen);
      const result = renderer(this.deps);
      this.cleanup = typeof result === 'function' ? result : undefined;
    };

    if (this.firstRender) {
      this.firstRender = false;
      swap();
      return;
    }

    if (!playScreenTransition(swap, { lowStimulation: this.settings.lowStimulation })) {
      swap();
    }
  }

  private applySettingsClasses(): void {
    const root = document.documentElement;
    root.classList.toggle('low-stim', this.settings.lowStimulation);
    root.classList.toggle('low-anxiety', this.settings.lowAnxietyColor);
    audioDirector.setSettings({
      masterVolume: this.settings.masterVolume,
      ambienceVolume: this.settings.ambienceVolume,
      sfxVolume: this.settings.sfxVolume,
      lowStimulation: this.settings.lowStimulation,
    });
  }

  private showToast(message: string): void {
    if (this.toastElement !== null) {
      this.toastElement.remove();
    }
    const element = document.createElement('div');
    element.className = 'toast';
    element.textContent = message;
    document.body.append(element);
    this.toastElement = element;
    window.setTimeout(() => {
      element.remove();
      if (this.toastElement === element) {
        this.toastElement = null;
      }
    }, 2800);
  }
}

function screenRenderer(screen: ScreenName): ScreenRender {
  switch (screen) {
    case 'menu':
      return renderMainMenuScreen;
    case 'story':
      return renderStoryStageScreen;
    case 'lobby':
      return renderLobbyScreen;
    case 'game':
      return renderGameScreen;
    case 'review':
      return renderReviewScreen;
    case 'endings':
      return renderEndingsScreen;
    case 'settings':
      return renderSettingsScreen;
    default:
      return renderBootScreen;
  }
}

new App();
