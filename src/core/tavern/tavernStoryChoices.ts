/**
 * ST `Interactive Story Choices`（CYOA 多分支剧情行动选项生成器）：
 * 生成 4 条风格迥异的剧情推进分支（冒险推进 / 深度试探 / 暗中观察 / 意外转折），附带简短后果预判。
 */

export type TavernChoiceArchetype = 'bold' | 'dialogue' | 'observe' | 'twist';

export interface TavernStoryChoice {
  id: string;
  archetype: TavernChoiceArchetype;
  badge: string;
  title: string;
  text: string;
  hint: string;
}

const ARCHETYPE_BADGES: Record<TavernChoiceArchetype, string> = {
  bold: '🗡️ 主动推进',
  dialogue: '💬 深度试探',
  observe: '🕵️ 暗中观察',
  twist: '🎭 意外破局',
};

export const buildStoryChoicesPrompt = (
  messages: ReadonlyArray<{ role: string; content: string; hiddenFromAi?: boolean }>,
  charName: string,
  userName: string,
): { systemPrompt: string; userPrompt: string } => {
  const recent = messages
    .filter((m) => !m.hiddenFromAi && (m.role === 'user' || m.role === 'assistant') && m.content.trim())
    .slice(-8)
    .map((m) => `${m.role === 'user' ? userName : charName}：${m.content.trim().slice(0, 380)}`)
    .join('\n\n');

  return {
    systemPrompt: [
      '你是互动小说分支导演。请为玩家生成 4 个截然不同的下一步行动分支，分别对应 archetype: "bold"（主动冒险推进）、"dialogue"（细腻对话试探）、"observe"（谨慎观察细节）、"twist"（出人意料的破局选择）。',
      '严格只输出 JSON 数组，不要额外文字：[{"archetype":"bold","title":"简短标题(<=10字)","text":"可直接发送的玩家行动与台词(30-90字)","hint":"可能引发的剧情方向提示(<=24字)"}]',
    ].join('\n'),
    userPrompt: `当前角色：${charName} · 玩家：${userName}\n\n近期剧情：\n${recent || '（开篇相遇）'}\n\n请输出 4 个互动分支选项 JSON 数组：`,
  };
};

export const parseStoryChoicesJson = (rawText: string): TavernStoryChoice[] => {
  const cleaned = String(rawText || '').trim();
  if (!cleaned) return [];
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : cleaned).trim();
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('[');
    const end = candidate.lastIndexOf(']');
    if (start >= 0 && end > start) {
      try { parsed = JSON.parse(candidate.slice(start, end + 1)); } catch {}
    }
  }
  const list = Array.isArray(parsed) ? parsed : [];
  const order: TavernChoiceArchetype[] = ['bold', 'dialogue', 'observe', 'twist'];
  return list
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 4)
    .map((item, idx) => {
      const rawArch = String(item.archetype || '').toLowerCase();
      const archetype: TavernChoiceArchetype = rawArch === 'bold' || rawArch === 'dialogue' || rawArch === 'observe' || rawArch === 'twist'
        ? rawArch
        : order[idx % order.length];
      const text = String(item.text || item.action || '').trim().slice(0, 300);
      const title = String(item.title || '').trim().slice(0, 24) || ARCHETYPE_BADGES[archetype];
      const hint = String(item.hint || item.consequence || '').trim().slice(0, 60);
      return {
        id: `choice_${idx}_${Date.now().toString(36)}`,
        archetype,
        badge: ARCHETYPE_BADGES[archetype],
        title,
        text,
        hint,
      };
    })
    .filter((c) => c.text.length > 0);
};
