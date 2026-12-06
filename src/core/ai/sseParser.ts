// Incremental WHATWG event framing. Text is decoded by the caller.
export function createSseParser(onData: (data: string) => void, maxLineLength = 5_000_000) {
  let line = '';
  let skipLf = false;
  let data: string[] = [];
  const finishLine = () => {
    const field = line;
    line = '';
    if (!field) {
      const event = data;
      data = [];
      if (event.length) onData(event.join('\n'));
    } else if (field === 'data' || field.startsWith('data:')) {
      data.push(field === 'data' ? '' : field.slice(5).replace(/^ /, ''));
    }
  };
  return {
    push(chunk: string) {
      for (let i = 0; i < chunk.length; i++) {
        const char = chunk[i];
        if (skipLf) {
          skipLf = false;
          if (char === '\n') continue;
        }
        if (char === '\r' || char === '\n') {
          skipLf = char === '\r';
          finishLine();
        } else {
          line += char;
          if (line.length > maxLineLength) throw new Error('SSE 响应单行超过安全长度限制');
        }
      }
    },
    flush() {
      skipLf = false;
      if (line) finishLine();
      if (data.length) {
        const event = data;
        data = [];
        onData(event.join('\n'));
      }
    },
  };
}

export class LlmStreamInterrupted extends Error {
  readonly nonRetryable: boolean;
  constructor(message: string, readonly partialReply: string, sideEffectsPossible = false) {
    super(message);
    this.name = 'LlmStreamInterrupted';
    this.nonRetryable = Boolean(partialReply) || sideEffectsPossible;
  }
}
