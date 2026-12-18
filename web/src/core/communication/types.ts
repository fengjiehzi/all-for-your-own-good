import { Channel } from '../contracts';

/** 一条已路由的消息。只有收件人会收到它。 */
export interface ChatMessage {
  id: number;
  sender: number;
  channel: Channel;
  recipients: number[];
  scriptCardId: string | null;
  phraseParts: string[];
  distortion: Map<number, DistortionGrade>;
  changes?: Map<number, string[]>;
}

/** 红笔失真转译的渲染档位。 */
export enum DistortionGrade {
  None = 0,
  RedPen = 2,
  CorrectionFluid = 3,
}
