import { NodeId } from '../core/contracts';
import {
  applyArt,
  artUrl,
  characterMotionPath,
  characterPath,
  type ActorMood as ArtMood,
} from '../art/artCatalog';
import { actorDisplayName, actorKeyOf, type ActorId, type ActorMood, type StageSlot } from './dramaModels';

/**
 * 手绘纸感半身立绘（1:1 迁移 CharacterActor.cs 的 Web 版）：
 * 说话提亮微放大、非说话退暗、周期眨眼、口型交替与柔和呼吸；
 * 支持左右拖动微调站位与双击循环切换神态。素材缺失时回退拟物剪影。
 */
export interface CharacterActorHandle {
  element: HTMLElement;
  setSlot(slot: StageSlot): void;
  configure(actor: ActorId, mood: ActorMood, isSpeaking: boolean, round: NodeId, echo: boolean): void;
  destroy(): void;
}

const MOOD_ORDER: readonly ActorMood[] = ['calm', 'tense', 'hurt', 'exhausted', 'warm'];

export function createCharacterActor(lowStimulation: boolean): CharacterActorHandle {
  const element = document.createElement('div');
  element.className = 'stage-actor is-absent';

  const frame = document.createElement('div');
  frame.className = 'actor-frame';
  const breath = document.createElement('div');
  breath.className = 'actor-breath';
  if (lowStimulation) {
    breath.classList.add('no-breath');
  }

  const body = document.createElement('div');
  body.className = 'actor-body';
  const blink = document.createElement('div');
  blink.className = 'actor-blink';
  const mouth = document.createElement('div');
  mouth.className = 'actor-mouth';
  const fallback = document.createElement('div');
  fallback.className = 'actor-fallback';
  fallback.textContent = '角色';

  breath.append(body, blink, mouth, fallback);
  frame.append(breath);
  element.append(frame);

  let slot: StageSlot = 'Center';
  let actor: ActorId = 'None';
  let mood: ActorMood = 'calm';
  let speaking = false;
  let round: NodeId = NodeId.R1;
  let echo = false;
  let dragX = 0;

  const applySlot = (next: StageSlot): void => {
    slot = next;
    element.classList.remove('slot-left', 'slot-center', 'slot-right');
    element.classList.add(next === 'Left' ? 'slot-left' : next === 'Right' ? 'slot-right' : 'slot-center');
  };

  const renderBody = (): void => {
    const key = actorKeyOf(actor);
    if (key === null) {
      element.classList.add('is-absent');
      body.replaceChildren();
      blink.replaceChildren();
      mouth.replaceChildren();
      return;
    }

    element.classList.remove('is-absent');
    fallback.textContent = actorDisplayName(actor);

    const moodArt: ArtMood = mood;
    const bodyPath = characterPath(key, round, moodArt, echo);
    if (artUrl(bodyPath) === null) {
      body.replaceChildren();
      element.classList.add('is-missing-art');
    } else {
      applyArt(body, bodyPath, { fit: 'contain', anchor: 'bottom' });
      element.classList.remove('is-missing-art');
    }

    const blinkPath = characterMotionPath(key, round, 'blink', echo);
    if (artUrl(blinkPath) === null) {
      blink.replaceChildren();
    } else {
      applyArt(blink, blinkPath, { fit: 'contain', anchor: 'bottom' });
    }
    const mouthPath = characterMotionPath(key, round, 'mouth_a', echo);
    if (artUrl(mouthPath) === null) {
      mouth.replaceChildren();
    } else {
      applyArt(mouth, mouthPath, { fit: 'contain', anchor: 'bottom' });
    }
  };

  element.style.setProperty('--drag-x', '0px');

  const onPointerDown = (event: PointerEvent): void => {
    if (actor === 'None' || event.button !== 0) {
      return;
    }
    const parent = element.parentElement;
    if (parent === null) {
      return;
    }
    event.preventDefault();
    const startX = event.clientX;
    const startDrag = dragX;
    const parentRect = parent.getBoundingClientRect();
    const ownRect = element.getBoundingClientRect();
    const untranslatedLeft = ownRect.left - dragX;
    const minDrag = parentRect.left - untranslatedLeft;
    const maxDrag = parentRect.right - untranslatedLeft - ownRect.width;

    const onMove = (move: PointerEvent): void => {
      const candidate = startDrag + (move.clientX - startX);
      dragX = Math.min(maxDrag, Math.max(minDrag, candidate));
      element.style.setProperty('--drag-x', `${dragX.toFixed(1)}px`);
    };
    const onUp = (): void => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const onDoubleClick = (): void => {
    if (actor === 'None') {
      return;
    }
    const index = MOOD_ORDER.indexOf(mood);
    mood = MOOD_ORDER[(index + 1) % MOOD_ORDER.length] ?? 'calm';
    renderBody();
  };

  element.addEventListener('pointerdown', onPointerDown);
  element.addEventListener('dblclick', onDoubleClick);

  const started = performance.now();
  const timer = window.setInterval(() => {
    const elapsed = (performance.now() - started) / 1000;
    const actorIndex = actor === 'Child' ? 1 : actor === 'Parent' ? 2 : 3;
    const period = 4.2 + actorIndex * 0.7;
    const blinking = actor !== 'None' && elapsed % period < 0.13;
    blink.style.opacity = blinking ? '1' : '0';

    if (speaking && mood === 'calm' && actor !== 'None') {
      const key = actorKeyOf(actor);
      if (key !== null) {
        const motion = Math.floor(elapsed / 0.11) % 2 === 0 ? 'mouth_a' : 'mouth_b';
        const path = characterMotionPath(key, round, motion, echo);
        const available = artUrl(path) !== null;
        mouth.style.opacity = available ? '1' : '0';
        if (available) {
          applyArt(mouth, path, { fit: 'contain', anchor: 'bottom' });
        }
      }
    } else {
      mouth.style.opacity = '0';
    }
  }, 80);

  applySlot('Center');

  return {
    element,
    setSlot(next: StageSlot) {
      if (next === slot) {
        return;
      }
      applySlot(next);
      dragX = 0;
      element.style.setProperty('--drag-x', '0px');
    },
    configure(nextActor: ActorId, nextMood: ActorMood, isSpeaking: boolean, nextRound: NodeId, nextEcho: boolean) {
      const changed = nextActor !== actor || nextMood !== mood || nextRound !== round || nextEcho !== echo;
      actor = nextActor;
      mood = nextMood;
      speaking = isSpeaking;
      round = nextRound;
      echo = nextEcho;
      element.classList.toggle('is-speaking', isSpeaking);
      if (changed) {
        renderBody();
      }
    },
    destroy() {
      window.clearInterval(timer);
      element.removeEventListener('pointerdown', onPointerDown);
      element.removeEventListener('dblclick', onDoubleClick);
    },
  };
}
