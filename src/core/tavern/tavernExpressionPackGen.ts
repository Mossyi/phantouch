/**
 * AI 一键批量补全 8 表情差分立绘包（Expression Pack Studio）
 *
 * 结合角色外貌锁与卡片描述，为缺失表情差分立绘的角色卡生成高度一致的
 * 8 种标准视觉小说差分提示词，供角色卡编辑器批量串行生图使用。
 */

import type { TavernCharacterCard, TavernEmotionKey } from './tavernTypes';

export interface TavernExpressionSpec {
  emotion: TavernEmotionKey;
  label: string;
  emoji: string;
  expressionPrompt: string;
}

export const TAVERN_EXPRESSION_PACK_SPECS: readonly TavernExpressionSpec[] = [
  { emotion: 'neutral', label: '平静', emoji: '🙂', expressionPrompt: 'calm neutral expression, relaxed eyes, gentle composed posture' },
  { emotion: 'smile', label: '微笑', emoji: '😊', expressionPrompt: 'warm happy smile, bright sparkling eyes, cheerful friendly gaze' },
  { emotion: 'blush', label: '害羞', emoji: '😳', expressionPrompt: 'shy blushing cheeks, averted embarrassed gaze, slightly flustered expression' },
  { emotion: 'aroused', label: '动情', emoji: '💗', expressionPrompt: 'deeply flushed cheeks, half-lidded dreamy eyes, parted lips, tender intimate mood' },
  { emotion: 'angry', label: '薄怒', emoji: '😠', expressionPrompt: 'furrowed brows, sharp annoyed glare, stern pouty lips' },
  { emotion: 'sad', label: '委屈', emoji: '🥺', expressionPrompt: 'watery glistening eyes, downturned brows, vulnerable sad expression' },
  { emotion: 'shocked', label: '震惊', emoji: '😮', expressionPrompt: 'wide surprised eyes, slightly open mouth, startled expression' },
  { emotion: 'smug', label: '戏谑', emoji: '😏', expressionPrompt: 'playful confident smirk, teasing sidelong glance, raised eyebrow' },
];

export const getMissingExpressionEmotions = (
  card: Pick<TavernCharacterCard, 'expressions'>,
): TavernEmotionKey[] => {
  const expr = card.expressions || {};
  return TAVERN_EXPRESSION_PACK_SPECS
    .map((spec) => spec.emotion)
    .filter((emo) => !String(expr[emo] || '').trim());
};

export const buildExpressionSpritePrompt = (
  card: Pick<TavernCharacterCard, 'name' | 'nickname' | 'description' | 'personality'>,
  emotion: TavernEmotionKey,
  appearanceLockPrompt?: string,
): string => {
  const spec = TAVERN_EXPRESSION_PACK_SPECS.find((s) => s.emotion === emotion) || TAVERN_EXPRESSION_PACK_SPECS[0];
  const appearance = String(appearanceLockPrompt || '').trim()
    || `${card.nickname || card.name}, ${String(card.description || card.personality || '').replace(/\s+/g, ' ').trim().slice(0, 220)}`;
  return [
    'visual novel character sprite, consistent character face and hairstyle, upper body portrait facing viewer, high quality anime illustration, clean soft studio background',
    appearance,
    `facial expression: ${spec.expressionPrompt}`,
  ].filter(Boolean).join(', ');
};
