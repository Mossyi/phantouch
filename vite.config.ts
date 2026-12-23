import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.endsWith('/src/core/match/matchProfiles.ts')) return 'match-profiles';
          if (/\/src\/components\/match\/(useMatchMedia|useMatchAmbient|useMatchAssistantAids|useMatchChatNavigation)\.ts$/.test(id)) return 'match-runtime';
          if (id.endsWith('/src/core/match/matchRooms.ts')) return 'match-room-data';
          if (id.includes('node_modules')) {
            if (id.includes('react-dom') || id.includes('/react/') || id.includes('scheduler')) return 'react-vendor';
            if (id.includes('lucide-react')) return 'lucide-icons';
            if (id.includes('jspdf') || id.includes('html2canvas')) return 'pdf-export';
            if (id.includes('crypto-js') || id.includes('zustand')) return 'app-libs';
            if (id.includes('@capacitor') || id.includes('@capgo/')) return 'capacitor-vendor';
            return undefined;
          }
          if (/\/src\/core\/(apiBaseUrl|apiKeyPool|httpClient|llmConfig)\.ts$/.test(id)) return 'app-libs';
          if (/\/src\/core\/ai\/(sseParser|llmRequestPenalties|instructTemplates)\.ts$/.test(id)) return 'app-libs';
          if (/\/src\/core\/voice\/(siliconflowTts|volcengineTts|volcenginePlanSpeech|audioBinary)\.ts$/.test(id)) return 'app-libs';
          if (id.includes('/src/core/haptics/') || id.includes('/src/core/platform/') || id.endsWith('/src/core/tavern/tavernFullscreenBridge.ts') || id.endsWith('/src/components/tavern/useOverlayBack.ts') || id.endsWith('/src/components/tavern/DelimitedListInput.tsx')) return 'app-libs';
          if (/\/src\/core\/tavern\/(tavernTextSanitizer|tavernCodeShield|immersiveEnvelope|immersivePlayerStatus)\.ts$/.test(id)) return 'tavern-text-core';
          if (id.includes('/src/core/voice/')) return 'voice-core';
          if (id.endsWith('/src/core/deviceManager.ts') || id.includes('/src/core/bluetooth/') || id.includes('/src/core/protocol/') || id.includes('/src/core/bridge/')) return 'hardware-core';
          if (id.includes('/src/core/ai/')) return 'ai-client';
          if (id.endsWith('/src/store/useAppStore.ts')) return 'app-store';
          if (id.endsWith('/src/core/tavern/immersiveTemplateGeneration.ts')) return undefined;
          if (id.includes('/src/components/tavern/TavernMessageItem.tsx') || id.includes('/src/components/tavern/ImmersiveStoryCard.tsx')) {
            return 'tavern-message-item';
          }
          if (/\/src\/components\/tavern\/(TavernGroupQueueBar|TavernQuickReplyBar|tavernChatCommandCatalog|TavernStreamingDisplayBar|ShockActionToast|TavernVirtualizedMessageList|TavernMessageContent|TavernAudioPlayer|TavernSandboxFrame|TavernAvatar|useSceneAudio|tavernMessageDisplay|tavernMessageGestures)\.(?:ts|tsx)$/.test(id)) {
            return 'tavern-chat-widgets';
          }
          if (/\/src\/components\/tavern\/hooks\/(useTavernBatchSelection|useTavernDryRun|useTavernGuidedDirector|useTavernMemoryBooks|useTavernTts)\.ts$/.test(id)) {
            return 'tavern-chat-hooks';
          }
          if (id.includes('/src/core/tavern/')) {
            if (/\/(tavernRpg|tavernRpgGuidance|tavernRpgContent|tavernRpgWorldGen|tavernRpgChains|tavernRpgEndings|tavernRpgWeather|tavernRpgCard|tavernRpgFun|tavernRpgArt|tavernRpgSlots|bountyQuestEngine|diaryCapsuleEngine|rpgIcons)/.test(id)) return 'tavern-rpg-legacy';
            if (/\/(tavernJsonl)\.ts$/.test(id)) return 'tavern-jsonl';
            if (/\/(tavernCardParser|tavernCardWriter|tavernCardMerge|tavernCardLinter|tavernCardUrlImport|zipAndPngUtils)/.test(id)) return 'tavern-parsers';
            if (/\/(signInCodeEngine)/.test(id)) return 'tavern-backup-engine';
            if (/\/(tavernRemoteSync|tavernSyncCrypto)/.test(id)) return 'tavern-remote-sync';
            if (/\/(stExtensionHost|tavernMcpClient|tavernVectorMemory|tavernDataBank|tavernToolCalling)/.test(id)) return 'tavern-sync-ext';
            if (/\/(tavernSlopInspector|tavernWritingAnalytics|tavernThemeGenerator|tavernSwipeCompare|tavernQuoteCard|tavernDiceTray|tavernStoryChoices|tavernCostEstimator)\.ts$/.test(id)) return 'tavern-workshop-tools';
            if (/\/(tavernWorkshopRuntime|tavernWorldClock|tavernDirectorStage|tavernPlotOracle|tavernInventory|tavernClueBoard|tavernWordBan|tavernNarrativeStyle|tavernArcBeats|tavernLocationMap|tavernWardrobe|tavernSpeechStyle|tavernFactions|tavernStatusEffects|tavernInWorldMessages|tavernContractsLedger|tavernPsychProfile|tavernMilestones|tavernOutputBlueprint|tavernCharacterStats|tavernGroupRelations|tavernPhraseSnippets)/.test(id)) return 'tavern-workshop';
            if (/\/(presetCards)/.test(id)) return 'tavern-preset-cards';
            if (/\/(tavernLogitBias|tavernUiThemes|tavernApiBalance|tavernWorkspaceSnapshots|tavernPresetDiff|tavernMasterBundle|tavernSettingSearch|tavernCustomModels)\.ts$/.test(id)) return 'tavern-tools-settings';
            if (/\/(tavernWebScraper|tavernWikiScraper|tavernWorldbookBulkReplace|tavernWorldbookDedupe)\.ts$/.test(id)) return 'tavern-tools-worldbook';
            if (/\/(tavernTagManager|tavernCardRevisions|tavernAlternateDescriptions|tavernCardTrash|tavernLifetimeStats|tavernCardCleanup|tavernExpressionPackGen)\.ts$/.test(id)) return 'tavern-tools-cards';
            if (/\/(tavernTokenSlices|tavernDataMaid|tavernOfficialPresets|tavernChatTransfer|tavernHtmlExporter|tavernGlobalSearch|tavernImageStorage|tavernCacheAudit|tavernDiagnostics|tavernMacroDiagnostics|tavernRecentChats)\.ts$/.test(id)) return 'tavern-tools-chat';
            if (/\/(tavernSlashCatalog)\.ts$/.test(id)) return 'tavern-slash-catalog';
            if (/\/(tavernMacroAutocomplete)\.ts$/.test(id)) return undefined;
            if (/\/(dzmmApiClient)\.ts$/.test(id)) return 'tavern-dzmm';
            if (/\/(tavernCustomTts)\.ts$/.test(id)) return 'tavern-custom-tts';
            if (/\/(tavernNovelExport|tavernInputFormat|tavernInputDrafts|tavernCardThemes|tavernImageModes|tavernTextBlip|tavernHotkeys|tavernKeyPool|tavernHardwareAuditLog|tavernBackgroundTasks|tavernWallpaperFilters|tavernGuidedGen|tavernLogprobsHeatmap|tavernHardwareTriggerRules|tavernMessageSplitMerge|tavernChapters)/.test(id)) return 'tavern-utilities';
            if (/\/(tavernRichDocParser)/.test(id)) return 'tavern-rich-doc-parser';
            if (/\/(tavernImageGenerator|comfyUiImage|tavernImagePrompt)/.test(id)) return 'tavern-image-gen';
            if (/\/(tavernImageCaption|sceneAudio|tavernAudioAttachments|tavernTextAttachments|tavernExternalMedia|tavernTranslator|tavernSpeechCommands)/.test(id)) return 'tavern-media-ext';
            if (/\/(tavernChatBackups|tavernNotepad|tavernGroupChat|tavernObjectives|tavernMemoryBooks|tavernSceneTracker|tavernPersonaOverlay|tavernReasoningTemplates|tavernReplySuggestions|tavernSteppedThinking|tavernChatActions|messageFinder|tavernQuickReplies)/.test(id)) return 'tavern-features-ext';
            if (/\/(tavernWorldbooks|tavernCardPrompt)\.ts$/.test(id)) return 'tavern-worldbooks';
            if (/\/(tavernJailbreak|tavernConnectionProfiles|tavernCardOverrides|tavernUtilityModel)\.ts$/.test(id)) return 'tavern-jailbreak';
            if (/\/(tavernSlashCommands)\.ts$/.test(id)) return 'tavern-slash-engine';
            if (/\/(hardwareLorebook|tavernHardwareDispatch|tavernShockTagBridge)\.ts$/.test(id)) return 'tavern-hardware-bridge';
            if (/\/(tavernRegexScripts)\.ts$/.test(id)) return 'tavern-regex-engine';
            if (/\/(tavernVariables|tavernSlashRuntimeLite|tavernMacros|tavernAuthorNote)\.ts$/.test(id)) return 'tavern-script-engine';
            if (/\/(tavernGeneration|tavernQualityGuard|tavernReplyLength)\.ts$/.test(id)) return 'tavern-generation-config';
            if (/\/(tavernVoice|tavernEmotions|tavernCostumes|tavernBackgrounds)\.ts$/.test(id)) return 'tavern-visual-voice';
            if (/\/(tavernData|tavernBranchMemory)\.ts$/.test(id)) return 'tavern-core';
            if (/\/(immersiveStory|storyInteractions|immersiveTemplates|immersiveGroupSettings|immersiveTemplateLibrary)\.ts$/.test(id)) return 'tavern-immersive-core';
            return 'tavern-foundation';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    port: 3000,
    host: '0.0.0.0',
    // Ark Agent Plan does not allow the Authorization header in browser preflight.
    // Keep this proxy narrowly scoped to the documented official endpoint.
    proxy: {
      '/__ycy_ark_agent_plan_proxy': {
        target: 'https://ark.cn-beijing.volces.com',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/__ycy_ark_agent_plan_proxy/, ''),
      },
      '/__ycy_volc_tts_proxy': {
        target: 'https://openspeech.bytedance.com',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/__ycy_volc_tts_proxy/, ''),
      },
      '/__ycy_comfyui_proxy': {
        target: 'http://127.0.0.1:8188',
        changeOrigin: true,
        secure: false,
        rewrite: (path) => path.replace(/^\/__ycy_comfyui_proxy/, ''),
      },
    },
    watch: {
      ignored: ['**/android/**', '**/*.apk'],
    },
  }
});
