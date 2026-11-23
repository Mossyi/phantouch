import type { LLMConfig } from '../../types';
import { LLMClient } from '../ai/llmClient';
import { DZMMApiClient } from './dzmmApiClient';
import { IMMERSIVE_TEMPLATE_DESIGN_PROMPT, parseGeneratedImmersiveTemplate } from './immersiveTemplateLibrary';
import { buildTavernAuxiliaryLlmGenerationOptions } from './tavernConnectionProfiles';
import { stripThinkingArtifacts } from './tavernTextSanitizer';
import type { TavernModelConfig } from './tavernTypes';

export const generateImmersiveTemplate = async (
  idea: string,
  config: TavernModelConfig,
  systemConfig: LLMConfig,
  signal: AbortSignal,
) => {
  const content = idea.trim().slice(0, 600);
  if (!content) return null;
  if (config.provider === 'dzmm') {
    const reply = await DZMMApiClient.chatWithCard({
      apiToken: config.apiKey, model: config.model, userName: '模板作者',
      card: {
        id: 'immersive_template_designer', name: '模板设计助手', avatar: '', tag: '', description: '',
        personality: '', scenario: '', firstMessage: '', hardwareEnchanted: false, source: 'imported_json',
      },
      messages: [{ role: 'user', content }], systemPrompt: IMMERSIVE_TEMPLATE_DESIGN_PROMPT, signal,
      maxTokens: 1_200, historyMessages: 1, rawReturn: true,
    });
    return parseGeneratedImmersiveTemplate(stripThinkingArtifacts(reply));
  }
  const custom = config.provider === 'custom';
  const client = new LLMClient({
    ...systemConfig,
    ...(custom ? { apiKey: config.apiKey, baseUrl: config.baseUrl, model: config.model } : {}),
    selectedPersonaId: 'custom',
  }, {
    hardwareToolsEnabled: false,
    generation: { ...buildTavernAuxiliaryLlmGenerationOptions(config), maxTokens: 1_200, historyMessages: 1 },
  });
  const { rawReply } = await client.sendMessage(
    [{ id: 'design_immersive_template', role: 'user', content, timestamp: Date.now() }],
    [], IMMERSIVE_TEMPLATE_DESIGN_PROMPT, signal,
  );
  return parseGeneratedImmersiveTemplate(stripThinkingArtifacts(rawReply));
};
