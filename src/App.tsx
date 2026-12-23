import { notifyOtaReady } from './core/updater/otaUpdater';
import React, { lazy, Suspense } from 'react';
import { Capacitor } from '@capacitor/core';
import { useAppStore } from './store/useAppStore';
import { DeviceStatusBar } from './components/DeviceStatusBar';
import { FloatingEmergencyStop } from './components/EmergencyStopBtn';
import { PWAInstallBanner } from './components/PWAInstallBanner';
import { ContractSurgeModal } from './components/ContractSurgeModal';
import { OutputRefusalToast } from './components/OutputRefusalToast';
import { GlobalUpdateChecker } from './components/GlobalUpdateChecker';
const FloatingPipWindow = lazy(() => import('./components/FloatingPipWindow').then((module) => ({ default: module.FloatingPipWindow })));
import { ensureAppBackListener, handleEscape } from './core/platform/overlayBack';
import { createKeyboardViewportTracker, type ViewportOrientation } from './core/platform/viewportLayout';
import { useBackLayer } from './components/tavern/useOverlayBack';
import {
  TAVERN_FULLSCREEN_CHANGED_EVENT,
  isTavernFullscreenActive,
  setTavernFullscreenActive,
} from './core/tavern/tavernFullscreenBridge';
const ShockActionToast = lazy(() => import('./components/tavern/ShockActionToast').then((module) => ({ default: module.ShockActionToast })));
const MatchView = lazy(() => import('./views/MatchView').then((module) => ({ default: module.MatchView })));
const FemboyTrainingView = lazy(() => import('./views/FemboyTrainingView').then((module) => ({ default: module.FemboyTrainingView })));
const DisciplineHubView = lazy(() => import('./views/DisciplineHubView').then((module) => ({ default: module.DisciplineHubView })));
const SpaceHubView = lazy(() => import('./views/SpaceHubView').then((module) => ({ default: module.SpaceHubView })));
const TavernView = lazy(() => import('./views/TavernView').then((module) => ({ default: module.TavernView })));
import {
  Shuffle,
  Sparkles,
  Sliders,
  Crown,
  Settings,
  Flame,
  Heart,
  Ban,
  Lock,
} from 'lucide-react';

function CommittedAppScreen() {
  React.useEffect(() => { void notifyOtaReady(); }, []);
  return null;
}

export const App: React.FC = () => {
  const activeTab = useAppStore((state) => state.activeTab);
  const setActiveTab = useAppStore((state) => state.setActiveTab);
  const contractState = useAppStore((state) => state.contractState);
  const edgingState = useAppStore((state) => state.edgingState);
  const heartRateState = useAppStore((state) => state.heartRateState);
  const isFloatingPipOpen = useAppStore((state) => state.floatingWindowState.isOpen);
  const [tavernFullscreen, setTavernFullscreen] = React.useState<boolean>(() => isTavernFullscreenActive());

  React.useEffect(() => {
    const onFs = (ev: Event) => {
      const detail = (ev as CustomEvent<{ active?: boolean }>).detail;
      setTavernFullscreen(Boolean(detail?.active));
    };
    window.addEventListener(TAVERN_FULLSCREEN_CHANGED_EVENT, onFs);
    return () => window.removeEventListener(TAVERN_FULLSCREEN_CHANGED_EVENT, onFs);
  }, []);

  React.useEffect(() => {
    if (activeTab !== 'tavern' && isTavernFullscreenActive()) {
      setTavernFullscreenActive(false);
    }
  }, [activeTab]);

  const hideAppChromeForTavernFullscreen = tavernFullscreen && activeTab === 'tavern';

  // 支持通过 URL ?tab= 参数直接切换激活页面
  React.useEffect(() => {
    try {
      const url = new URL(window.location.href);
      const hashTab = url.hash.replace(/^#\/?/, '').trim();
      const tabParam = url.searchParams.get('tab') || hashTab;
      if (tabParam === 'dungeon') {
        setActiveTab('femboy_training');
      } else if (
        tabParam &&
        [
          'tavern',
          'chat',
          'femboy_training',
          'control',
          'patterns',
          'heartrate',
          'edging',
          'contract',
          'settings',
          'device',
          'achievements',
        ].includes(tabParam)
      ) {
        setActiveTab(tabParam as any);
      }
      const pipParam = url.searchParams.get('pip');
      if (pipParam === 'open' || pipParam === '1') {
        useAppStore.getState().setFloatingWindowState({ isOpen: true, isExpanded: false });
      } else if (pipParam === 'expanded') {
        useAppStore.getState().setFloatingWindowState({ isOpen: true, isExpanded: true });
      }
    } catch {}
  }, [setActiveTab]);

  // 启动飞牛 NAS / WebDAV 端到端实时加密同步监听器（延迟按需加载，不阻塞首屏启动包）
  React.useEffect(() => {
    let disposed = false;
    let stop: (() => void) | undefined;
    void import('./core/tavern/tavernRemoteSync')
      .then((mod) => {
        if (disposed) return;
        stop = mod.startTavernRealtimeSync();
      })
      .catch(() => {});
    return () => {
      disposed = true;
      stop?.();
    };
  }, []);

  // 若历史状态保存的是已归入重塑的地牢，自动平滑转至重塑
  React.useEffect(() => {
    if (activeTab === ('dungeon' as any)) {
      setActiveTab('femboy_training');
    }
  }, [activeTab, setActiveTab]);

  const [isKeyboardOpen, setIsKeyboardOpen] = React.useState(false);

  // 视口与软键盘协同管理（全平台兼顾：Android 10/小米 8 原生收缩、现代手机 Android 14/iOS、Web 端）
  React.useEffect(() => {
    let disposed = false;
    let removePluginListeners: (() => void) | undefined;
    let nativeKeyboardShown: boolean | null = null;
    const pendingTimers = new Set<ReturnType<typeof setTimeout>>();
    const scheduleTimer = (fn: () => void, ms: number) => {
      const id = setTimeout(() => {
        pendingTimers.delete(id);
        if (!disposed) fn();
      }, ms);
      pendingTimers.add(id);
    };

    // 1. 原生 App 优先使用 Capacitor Keyboard 插件官方事件（Android 11+ / iOS）。
    //    网页端该插件未实现，调用 addListener 只会抛错，因此仅在原生平台注册。
    if (Capacitor.isNativePlatform()) {
      import('@capacitor/keyboard')
        .then(({ Keyboard }) => {
          if (disposed) return;
          const showHandle = Keyboard.addListener('keyboardWillShow', () => {
            if (disposed) return;
            nativeKeyboardShown = true;
            setIsKeyboardOpen(true);
          });
          const hideHandle = Keyboard.addListener('keyboardWillHide', () => {
            if (disposed) return;
            nativeKeyboardShown = false;
            setIsKeyboardOpen(false);
          });
          showHandle.catch(() => {});
          hideHandle.catch(() => {});
          const cleanup = () => {
            showHandle.then((h) => h.remove()).catch(() => {});
            hideHandle.then((h) => h.remove()).catch(() => {});
          };
          if (disposed) cleanup();
          else removePluginListeners = cleanup;
        })
        .catch(() => {});
    }

    // 2. 保底机制：基于视口高度收缩判定软键盘（Android 10、老旧机型及手机浏览器）。
    //    只有「触屏设备 + 焦点在可输入的文本框」时才可能是软键盘：电脑浏览器窗口天然比屏幕矮，
    //    若拿屏幕高度当基准，任何一次点击（focusin）都会被误判为键盘弹出，
    //    底部导航随之隐藏且不可点击——表现为「点了没反应、直接消失」。
    const isTouchDevice = Capacitor.isNativePlatform()
      || (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches)
      || (navigator.maxTouchPoints ?? 0) > 0;
    const NON_TEXT_INPUT_TYPES = new Set(['button', 'checkbox', 'radio', 'range', 'submit', 'reset', 'file', 'color', 'image']);
    const isTextEntryFocused = () => {
      const el = document.activeElement;
      if (!(el instanceof HTMLElement)) return false;
      if (el.isContentEditable || el.tagName === 'TEXTAREA') return true;
      return el.tagName === 'INPUT' && !NON_TEXT_INPUT_TYPES.has((el as HTMLInputElement).type);
    };

    const trackKeyboard = createKeyboardViewportTracker();
    const getOrientation = (): ViewportOrientation => {
      const type = window.screen.orientation?.type;
      if (type) return type.startsWith('landscape') ? 'landscape' : 'portrait';
      if (typeof window.orientation === 'number') return Math.abs(window.orientation) === 90 ? 'landscape' : 'portrait';
      // Screen geometry is not reduced by adjustResize unlike window.innerHeight.
      if (window.screen.width && window.screen.height) return window.screen.width > window.screen.height ? 'landscape' : 'portrait';
      return window.innerWidth > window.innerHeight ? 'landscape' : 'portrait';
    };
    const checkViewportHeight = () => {
      const height = Math.min(window.innerHeight, window.visualViewport?.height ?? window.innerHeight);
      setIsKeyboardOpen(trackKeyboard(getOrientation(), height, isTouchDevice && isTextEntryFocused(), nativeKeyboardShown));
    };

    const handleFocusCheck = () => {
      requestAnimationFrame(() => { if (!disposed) checkViewportHeight(); });
      scheduleTimer(checkViewportHeight, 150);
      scheduleTimer(checkViewportHeight, 350);
      scheduleTimer(checkViewportHeight, 600);
    };

    checkViewportHeight(); // Record the unobstructed viewport before the first input gains focus.
    window.addEventListener('resize', checkViewportHeight);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', checkViewportHeight);
    }
    window.addEventListener('focusin', handleFocusCheck);
    window.addEventListener('focusout', handleFocusCheck);
    const handleOrientationChange = () => {
      scheduleTimer(checkViewportHeight, 300);
    };
    window.addEventListener('orientationchange', handleOrientationChange);

    // 捕获阶段拦截：先快速放行内部合法滚动容器（避免聊天列表每帧触发 window.scrollY 同步布局读取），其余容器强制归零
    const handleOuterScroll = (e?: Event) => {
      const target = e?.target;
      if (target && target instanceof HTMLElement) {
        const tag = target.tagName;
        if (
          tag === 'TEXTAREA' ||
          tag === 'INPUT' ||
          tag === 'SELECT' ||
          target.isContentEditable ||
          target.classList.contains('overflow-y-auto') ||
          target.classList.contains('overflow-x-auto') ||
          target.classList.contains('overflow-auto') ||
          target.classList.contains('overflow-y-scroll') ||
          target.classList.contains('overflow-x-scroll') ||
          target.dataset.allowScroll === 'true'
        ) {
          return;
        }
        const computed = window.getComputedStyle(target);
        if (
          computed.overflowY === 'auto' ||
          computed.overflowY === 'scroll' ||
          computed.overflowX === 'auto' ||
          computed.overflowX === 'scroll'
        ) {
          return;
        }
        if (target.scrollTop !== 0) target.scrollTop = 0;
        if (target.scrollLeft !== 0) target.scrollLeft = 0;
      }
      if (window.scrollY !== 0 || window.scrollX !== 0) {
        window.scrollTo(0, 0);
      }
    };

    // 获得焦点时重置非滚动容器的偏移
    const resetNonScrollContainers = () => {
      if (window.scrollY !== 0 || window.scrollX !== 0) {
        window.scrollTo(0, 0);
      }
      const frames = document.querySelectorAll<HTMLElement>('.app-viewport, main, #root');
      frames.forEach((el) => {
        if (el.scrollTop !== 0) el.scrollTop = 0;
        if (el.scrollLeft !== 0) el.scrollLeft = 0;
      });
    };

    window.addEventListener('scroll', handleOuterScroll, { capture: true, passive: true });
    window.addEventListener('focusin', resetNonScrollContainers, { capture: true });

    return () => {
      disposed = true;
      pendingTimers.forEach((id) => clearTimeout(id));
      pendingTimers.clear();
      removePluginListeners?.();
      window.removeEventListener('resize', checkViewportHeight);
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', checkViewportHeight);
      }
      window.removeEventListener('orientationchange', handleOrientationChange);
      window.removeEventListener('focusin', handleFocusCheck);
      window.removeEventListener('focusout', handleFocusCheck);
      window.removeEventListener('scroll', handleOuterScroll, { capture: true });
      window.removeEventListener('focusin', resetNonScrollContainers, { capture: true });
    };
  }, []);

  const atHome = activeTab === 'tavern';
  const disciplineChild = ['patterns', 'heartrate', 'edging', 'contract'].includes(activeTab);
  const spaceChild = activeTab === 'device' || activeTab === 'achievements';
  useBackLayer(!atHome, () => setActiveTab('tavern'), 'tab');
  useBackLayer(disciplineChild, () => setActiveTab('control'), 'subnav');
  useBackLayer(spaceChild, () => setActiveTab('settings'), 'subnav');

  React.useEffect(() => {
    ensureAppBackListener();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (handleEscape()) event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // 动态同步 body.keyboard-open 类，驱动底部输入框紧贴软键盘
  React.useEffect(() => {
    if (isKeyboardOpen) {
      document.body.classList.add('keyboard-open');
    } else {
      document.body.classList.remove('keyboard-open');
    }
  }, [isKeyboardOpen]);

  // 判定当前主 Tab 激活状态
  const isDisciplineActive = ['control', 'patterns', 'heartrate', 'edging', 'contract'].includes(activeTab);
  const isSpaceActive = ['achievements', 'device', 'settings'].includes(activeTab);

  const mainTabs = [
    {
      id: 'tavern',
      label: '酒馆',
      icon: Flame,
      isActive: activeTab === 'tavern',
      action: () => setActiveTab('tavern'),
    },
    {
      id: 'chat',
      label: '匹配',
      icon: Shuffle,
      isActive: activeTab === 'chat',
      action: () => setActiveTab('chat'),
    },
    {
      id: 'femboy_training',
      label: '重塑',
      icon: Sparkles,
      isActive: activeTab === 'femboy_training',
      action: () => setActiveTab('femboy_training'),
    },
    {
      id: 'discipline_hub',
      label: '强度',
      icon: Sliders,
      isActive: isDisciplineActive,
      badge: heartRateState?.isConnected
        ? `${heartRateState.currentBpm}`
        : contractState?.isActive
        ? '锁定'
        : edgingState?.isActive
        ? `${edgingState.completedRounds}`
        : undefined,
      action: () => {
        if (!isDisciplineActive) {
          setActiveTab('control');
        }
      },
    },
    {
      id: 'space_hub',
      label: '设置',
      icon: Settings,
      isActive: isSpaceActive,
      action: () => {
        if (!isSpaceActive) {
          setActiveTab('settings');
        }
      },
    },
  ];

  return (
    <div className="app-viewport fixed inset-0 flex flex-col bg-transparent text-slate-800 select-none overflow-hidden w-full">
      {/* 暖白底色 + 顶部一抹玫瑰光晕（纯渐变，无模糊滤镜，低端机零负担） */}
      <div className="app-backdrop pointer-events-none fixed inset-0 z-0" aria-hidden="true" />

      {/* 顶部设备状态栏（酒馆沉浸全屏时隐藏，改由右上角极简悬浮安全胶囊承接实时强度与急停） */}
      {!hideAppChromeForTavernFullscreen && <DeviceStatusBar />}

      {/* 突击查岗悬浮响应弹窗 */}
      <ContractSurgeModal />

      {/* 电击被拒绝（急停锁 / 通道上限为 0 / 强度为 0）时的可见提示，
          避免"点了没反应"的静默失败 */}
      <OutputRefusalToast />
      <Suspense fallback={null}><ShockActionToast /></Suspense>

      {/* 主视图区域 (自适应填满剩余空间，杜绝双滚动条) */}
      <main className="flex-1 min-h-0 flex flex-col relative overflow-hidden">
        {/* 安装提示占住自己的高度，不盖住二级导航 */}
        <PWAInstallBanner />
        <Suspense fallback={<div className="flex-1 grid place-items-center text-sm font-semibold text-slate-500">正在打开…</div>}>
          {activeTab === 'chat' && <MatchView />}
          {activeTab === 'tavern' && <TavernView />}
          {(activeTab === 'femboy_training' || activeTab === ('dungeon' as any)) && (
            <div className="flex-1 min-h-0 overflow-y-auto pb-24 overscroll-contain">
              <FemboyTrainingView />
            </div>
          )}
          {isDisciplineActive && (
            <div className="flex-1 min-h-0 overflow-y-auto pb-24 overscroll-contain">
              <DisciplineHubView />
            </div>
          )}
          {isSpaceActive && (
            <div className="flex-1 min-h-0 overflow-y-auto pb-24 overscroll-contain">
              <SpaceHubView />
            </div>
          )}
          <CommittedAppScreen />
        </Suspense>
      </main>

      {/* 全局右下悬浮急停按钮（酒馆沉浸全屏时由右上角安全胶囊替代避免遮挡输入区） */}
      <FloatingEmergencyStop
        compact={hideAppChromeForTavernFullscreen}
        onExitFullscreen={() => setTavernFullscreenActive(false)}
      />

      {/* 📱 极简画中画与赛博悬浮窗组件（按需懒加载） */}
      {isFloatingPipOpen && (
        <Suspense fallback={null}>
          <FloatingPipWindow />
        </Suspense>
      )}

      {/* 🔄 全局更新检查：启动与回到前台时自动检查，不受当前页面影响 */}
      <GlobalUpdateChecker />

      {/* 底部悬浮 Dock：选中项以品牌色图标胶囊标识 */}
      <nav
        aria-label="主导航"
        className={`absolute inset-x-3 z-30 bottom-[calc(0.25rem+clamp(0.35rem,env(safe-area-inset-bottom,0px),1.75rem))] select-none transition-all duration-300 ${
          isKeyboardOpen || hideAppChromeForTavernFullscreen ? 'translate-y-[150%] opacity-0 pointer-events-none' : 'translate-y-0 opacity-100 pointer-events-auto'
        }`}
      >
        <div className="app-dock mx-auto grid h-14 max-w-md grid-cols-5 items-stretch rounded-[1.375rem] px-1.5 py-1">
          {mainTabs.map((tab) => {
            const Icon = tab.icon;
            const active = tab.isActive;

            return (
              <button
                key={tab.id}
                type="button"
                onClick={tab.action}
                aria-label={tab.label}
                aria-current={active ? 'page' : undefined}
                className="dock-item relative"
              >
                <span className="dock-icon relative">
                  <Icon className="h-[1.15rem] w-[1.15rem]" strokeWidth={active ? 2.3 : 1.9} />
                  {tab.badge && (
                    <span className="absolute -right-1.5 -top-1.5 min-w-[1.1rem] rounded-full border-2 border-white bg-rose-500 px-1 text-center font-mono text-[9px] font-black leading-[0.95rem] text-white">
                      {tab.badge}
                    </span>
                  )}
                </span>
                <span className={`w-full truncate text-center text-[10.5px] leading-tight ${active ? 'font-extrabold' : 'font-semibold'}`}>
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};

export default App;
