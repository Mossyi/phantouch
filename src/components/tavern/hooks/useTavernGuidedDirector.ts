import { useCallback, useState } from 'react';
import {
  buildGuidedDirectiveDepthEntry,
  buildSteppedThinkingDepthEntry,
  buildSteppedThinkingOutlinePrompt,
  cleanSteppedThinkingOutline,
} from '../../../core/tavern/tavernSteppedThinking';

const STEPPED_THINKING_STORAGE_KEY = 'ycy_tavern_stepped_thinking_v1';

const readSteppedThinkingPref = (): boolean => {
  if (typeof localStorage === 'undefined') return false;
  try {
    return localStorage.getItem(STEPPED_THINKING_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
};

export const useTavernGuidedDirector = () => {
  const [showDirectiveBar, setShowDirectiveBar] = useState(false);
  const [guidedDirective, setGuidedDirective] = useState('');
  const [steppedThinkingEnabled, setSteppedThinkingEnabledState] = useState<boolean>(() => readSteppedThinkingPref());

  const setSteppedThinkingEnabled = useCallback((next: boolean) => {
    setSteppedThinkingEnabledState(next);
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(STEPPED_THINKING_STORAGE_KEY, next ? 'true' : 'false');
      } catch {}
    }
  }, []);

  const consumeGuidedDirective = useCallback((): string => {
    const current = guidedDirective.trim();
    if (current) {
      setGuidedDirective('');
      setShowDirectiveBar(false);
    }
    return current;
  }, [guidedDirective]);

  return {
    showDirectiveBar,
    setShowDirectiveBar,
    guidedDirective,
    setGuidedDirective,
    steppedThinkingEnabled,
    setSteppedThinkingEnabled,
    consumeGuidedDirective,
    buildGuidedDirectiveDepthEntry,
    buildSteppedThinkingOutlinePrompt,
    cleanSteppedThinkingOutline,
    buildSteppedThinkingDepthEntry,
  };
};
