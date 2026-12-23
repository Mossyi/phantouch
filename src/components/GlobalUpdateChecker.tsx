import { isOtaSupported } from '../core/updater/otaUpdater';
import { lazy, Suspense, useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import {
  useUpdateStore,
  isAutoUpdateCheckEnabled,
  isAutoCheckDue,
  markAutoChecked,
  AUTO_UPDATE_RETRY_MS,
} from '../core/updater/updateStore';

const UpdateModal = lazy(() => import('./UpdateModal').then((module) => ({ default: module.UpdateModal })));

/**
 * 全局更新检查器。
 *
 * 挂在应用根部，因此不受当前停留页面影响：
 * - 启动时检查一次
 * - 原生壳从后台回到前台时再检查一次
 * - 两次自动检查之间至少间隔 30 分钟，避免频繁请求更新服务
 *
 * 发现新版本只弹窗提示，下载与安装始终由用户确认。
 */
export function GlobalUpdateChecker() {
  const checkApk = useUpdateStore((state) => state.checkApk);
  const checkOta = useUpdateStore((state) => state.checkOta);
  const modalKind = useUpdateStore((state) => state.modalKind);

  useEffect(() => {
    // 开发模式交由源码热重载，不触发自动检查，避免频繁请求更新服务。
    if (import.meta.env.DEV) return;

    let disposed = false;
    let checkingInFlight = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleRetry = () => {
      if (retryTimer !== undefined) clearTimeout(retryTimer);
      retryTimer = setTimeout(() => {
        retryTimer = undefined;
        if (!document.hidden) void runAutoCheck();
      }, AUTO_UPDATE_RETRY_MS + 100);
    };

    const runAutoCheck = async () => {
      if (disposed || checkingInFlight) return;
      if (!isAutoUpdateCheckEnabled()) return;
      if (!isAutoCheckDue('apk') && !(isOtaSupported() && isAutoCheckDue('ota'))) return;
      const snapshot = useUpdateStore.getState();
      if (snapshot.otaBusy || snapshot.apkBusy) return;

      checkingInFlight = true;
      try {
        if (isAutoCheckDue('apk')) {
          const apkResult = await checkApk();
          if (disposed) return;
          markAutoChecked('apk', !apkResult.error);
          if (apkResult.error) scheduleRetry();
        }
        // Leave the APK dialog in front; retry OTA independently on a subsequent foreground check.
        if (useUpdateStore.getState().apkResult?.hasUpdate) return;
        if (isOtaSupported() && isAutoCheckDue('ota')) {
          const otaResult = await checkOta();
          if (disposed) return;
          markAutoChecked('ota', !otaResult.error);
          if (otaResult.error) scheduleRetry();
        }
      } finally {
        checkingInFlight = false;
      }
    };

    if (isOtaSupported()) void useUpdateStore.getState().refreshPendingOta();
    void runAutoCheck();

    let appListenerHandle: { remove: () => Promise<void> } | null = null;
    if (Capacitor.isNativePlatform()) {
      App.addListener('appStateChange', ({ isActive }) => {
        if (isActive) void runAutoCheck();
      })
        .then((handle) => {
          if (disposed) {
            void handle.remove();
          } else {
            appListenerHandle = handle;
          }
        })
        .catch((error) => {
          console.warn('注册前后台监听失败，将只在启动时检查更新:', error);
        });
    }

    return () => {
      disposed = true;
      if (retryTimer !== undefined) clearTimeout(retryTimer);
      if (appListenerHandle) {
        void appListenerHandle.remove();
        appListenerHandle = null;
      }
    };
  }, [checkApk, checkOta]);

  return modalKind ? (
    <Suspense fallback={null}>
      <UpdateModal />
    </Suspense>
  ) : null;
}
