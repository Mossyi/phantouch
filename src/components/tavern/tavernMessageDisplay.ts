export function getTavernDisplayRows<T extends { role: string }>(
  messages: readonly T[], visibleCount: number, single: boolean, streaming: boolean,
): Array<{ message: T; index: number }> {
  if (single) {
    if (streaming) return []; // The separate live assistant bubble owns the single slot.
    for (let index = messages.length - 1; index >= 0; index--) {
      const message = messages[index];
      if (message.role === "assistant") return [{ message, index }];
    }
    return [];
  }
  const firstIndex = Math.max(0, messages.length - visibleCount);
  return messages.slice(firstIndex).map((message, offset) => ({ message, index: firstIndex + offset }));
}
