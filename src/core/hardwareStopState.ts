export type HardwareStopStatus = 'disconnected' | 'sent_unconfirmed' | 'confirmed' | 'failed';
export type HardwareStopDevice = 'ems' | 'toy' | 'enema' | 'dglab' | 'bridge' | 'simulator';
export interface HardwareStopResult {
  status: HardwareStopStatus;
  detail?: string;
}
export interface HardwareStopReport {
  epoch: number;
  devices: Partial<Record<HardwareStopDevice, HardwareStopResult>>;
  ok: boolean;
  summary: string;
}
export const pendingHardwareStop = (result?: HardwareStopResult): boolean =>
  result?.status === 'failed' || result?.status === 'sent_unconfirmed';

export const formatHardwareStopReport = (
  epoch: number,
  devices: HardwareStopReport['devices'],
): HardwareStopReport => {
  const entries = Object.entries(devices) as [HardwareStopDevice, HardwareStopResult][];
  const ok = entries.some(([, device]) => device.status === 'confirmed')
    && entries.every(([, device]) => device.status === 'confirmed');
  const names = { ems: 'EMS', toy: '马达', enema: '水泵', dglab: 'DG-LAB', bridge: 'Bridge', simulator: '仿真' };
  const statuses = { disconnected: '未连接，无法确认', sent_unconfirmed: '停止已发送，待确认', confirmed: '已确认停止', failed: '停止失败，未确认' };
  const details = entries.map(([device, { status, detail }]) => names[device] + '：' + statuses[status] + (detail ? '（' + detail + '）' : ''));
  const summary = ok ? '急停：' + details.join('；') : '⚠️ 本地已归零，实体输出未全部确认停止：' + (details.join('；') || '无可验证设备');
  return { epoch, devices, ok, summary };
};
