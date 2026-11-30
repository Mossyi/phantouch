export type TavernHardwareOrigin = 'sandbox' | 'preview' | 'manual' | 'live_chat' | 'auto_script';
export interface TavernHardwareScope {
  source: TavernHardwareOrigin;
  cardId: string;
  sessionId: string;
  isOOC: boolean;
  stopEpoch: number;
}

export const canDispatchTavernHardware = (origin: TavernHardwareScope, current: {
  cardId: string; sessionId: string; authorized: boolean; immersive: boolean; stopEpoch: number;
}, isStop = false): boolean =>
  (origin.source === 'manual' || origin.source === 'live_chat')
  && origin.cardId === current.cardId && origin.sessionId === current.sessionId
  && (isStop || (!origin.isOOC && current.authorized && !current.immersive && origin.stopEpoch === current.stopEpoch));

export const makeTavernHardwareTurn = () => {
  let stopped = false;
  let attempted = false;
  return {
    get stopped() { return stopped; },
    get allowNativeRetry() { return !stopped && !attempted; },
    stop() { stopped = true; },
    acquire(isStop: boolean) {
      if (isStop) { stopped = true; return true; }
      if (stopped) return false;
      attempted = true;
      return true;
    },
  };
};
