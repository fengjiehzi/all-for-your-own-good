import type { ProjectedView } from '../projection/projectedViews';
import type { TruthSnapshot } from '../state/truthSnapshot';
import type { IntentResult, PlayerIntent } from './types';
import type { IGameAuthority } from './gameAuthority';

/** 客户端会话：只提交意图、读取裁剪视图，拿不到任何真值。 */
export interface IGameClientSession {
  readonly playerId: number;
  readonly view: ProjectedView | null;
  submit(intent: PlayerIntent): IntentResult;
  tryGetTruthTimeline(): readonly TruthSnapshot[] | null;
  advance(deltaMs: number): void;
}

/** 进程内传输：本地测试、命令行模拟共用。 */
export class LoopbackTransport {
  constructor(private readonly authority: IGameAuthority) {}

  start(): void {
    this.authority.start();
  }

  createSession(player: number): IGameClientSession {
    if (this.authority.state.findPlayer(player) === null) {
      throw new Error(`对局中不存在玩家 P${player}。`);
    }
    return new Session(this.authority, player);
  }

  advance(deltaMs: number): void {
    this.authority.advance(deltaMs);
  }
}

class Session implements IGameClientSession {
  constructor(
    private readonly authority: IGameAuthority,
    readonly playerId: number,
  ) {}

  get view(): ProjectedView | null {
    return this.authority.state.revision > 0 ? this.authority.projectFor(this.playerId) : null;
  }

  submit(intent: PlayerIntent): IntentResult {
    return this.authority.submit(this.playerId, intent);
  }

  tryGetTruthTimeline(): readonly TruthSnapshot[] | null {
    return this.authority.tryGetTruthTimeline();
  }

  advance(deltaMs: number): void {
    this.authority.advance(deltaMs);
  }
}
