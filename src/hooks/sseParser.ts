import type { StreamEvent } from '../shared/types.ts';

export type ParsedSseFrame =
  | { kind: 'event'; event: StreamEvent }
  | { kind: 'malformed'; rawPayload: string }
  | { kind: 'ignore' };

export function parseSseFrame(frame: string): ParsedSseFrame {
  if (!frame.trim()) {
    return { kind: 'ignore' };
  }

  const lines = frame.split(/\r?\n/);
  const dataLines: string[] = [];

  for (const line of lines) {
    if (line.startsWith(':')) {
      continue;
    }
    if (line.startsWith('data:')) {
      const value = line.slice(5);
      dataLines.push(value.startsWith(' ') ? value.slice(1) : value);
    }
  }

  if (dataLines.length === 0) {
    return { kind: 'ignore' };
  }

  const payload = dataLines.join('\n').trim();
  if (!payload) {
    return { kind: 'ignore' };
  }

  try {
    const parsed = JSON.parse(payload) as unknown;
    if (!parsed || typeof parsed !== 'object' || typeof (parsed as { type?: unknown }).type !== 'string') {
      return { kind: 'malformed', rawPayload: payload };
    }
    return { kind: 'event', event: parsed as StreamEvent };
  } catch {
    return { kind: 'malformed', rawPayload: payload };
  }
}

export interface SseStreamParser {
  push(chunk: string): void;
  finish(): void;
}

export function createSseStreamParser(handlers: {
  onEvent: (event: StreamEvent) => void;
  onMalformed?: (rawPayload: string) => void;
}): SseStreamParser {
  let buffer = '';

  const dispatchFrame = (frame: string) => {
    const result = parseSseFrame(frame);
    if (result.kind === 'event') {
      handlers.onEvent(result.event);
    } else if (result.kind === 'malformed') {
      handlers.onMalformed?.(result.rawPayload);
    }
  };

  const normalizeChunkBuffer = (raw: string, preserveTrailingCR: boolean): { normalized: string; heldCR: string } => {
    let heldCR = '';
    let working = raw;
    if (preserveTrailingCR && working.endsWith('\r')) {
      heldCR = '\r';
      working = working.slice(0, -1);
    }
    return {
      normalized: working.replace(/\r\n/g, '\n').replace(/\r/g, '\n'),
      heldCR,
    };
  };

  return {
    push(chunk: string) {
      if (!chunk) return;
      const { normalized, heldCR } = normalizeChunkBuffer(buffer + chunk, true);
      const frames = normalized.split('\n\n');
      const remainder = frames.pop() ?? '';
      buffer = remainder + heldCR;

      for (const frame of frames) {
        dispatchFrame(frame);
      }
    },
    finish() {
      if (!buffer.trim()) {
        buffer = '';
        return;
      }
      const { normalized } = normalizeChunkBuffer(buffer, false);
      buffer = '';
      for (const frame of normalized.split('\n\n')) {
        dispatchFrame(frame);
      }
    },
  };
}
