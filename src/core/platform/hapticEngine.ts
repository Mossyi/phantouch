/**
 * 手机机身触觉震动反馈引擎（源自 shock-tavern/mobile/src/core/haptics/hapticEngine.ts）
 * 提供分层物理触感反馈：轻触、滑动切换、急停重击、脉冲呼吸与成就震颤。
 */

export const TAVERN_HAPTICS_KEY = 'ycy_tavern_haptics_enabled_v1';

export const isTavernHapticsEnabled = (): boolean => {
  if (typeof localStorage === 'undefined') return true;
  try {
    return localStorage.getItem(TAVERN_HAPTICS_KEY) !== '0';
  } catch {
    return true;
  }
};

export const setTavernHapticsEnabled = (enabled: boolean): boolean => {
  if (typeof localStorage === 'undefined') return false;
  try {
    localStorage.setItem(TAVERN_HAPTICS_KEY, enabled ? '1' : '0');
    return true;
  } catch {
    return false;
  }
};

const vibrateSafe = (pattern: number | number[]): boolean => {
  if (!isTavernHapticsEnabled()) return false;
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return false;
  try {
    return navigator.vibrate(pattern) !== false;
  } catch {
    return false;
  }
};

export class HapticEngine {
  /** 轻微触感（按钮点击、卡片选择、选项切换） */
  static light(): boolean {
    return vibrateSafe(15);
  }

  /** 中度触感（左右滑切 Swipe、波形切换） */
  static medium(): boolean {
    return vibrateSafe(35);
  }

  /** 强烈重击（急停断电、安全拦截） */
  static heavyShock(): boolean {
    return vibrateSafe([80, 40, 120]);
  }

  /** 成功轻震（任务完成、解锁成就） */
  static successTada(): boolean {
    return vibrateSafe([30, 40, 30, 40, 75]);
  }

  /** 脉冲呼吸（配合硬件微脉冲试打与情景预设） */
  static pulse(): boolean {
    return vibrateSafe([20, 90, 30, 90, 40]);
  }
}
