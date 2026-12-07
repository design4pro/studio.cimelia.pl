// The module Web Worker of Photo to pattern (ADR 0006): one input in, one reply out. Only photo-pattern.client.ts
// creates it.
import { photoToPattern, type PatternInput, type PhotoPattern } from "./photo-pattern";

export type PatternReply = { ok: true; pattern: PhotoPattern } | { ok: false; message: string };

self.onmessage = (event: MessageEvent<PatternInput>) => {
  let reply: PatternReply;
  try {
    reply = { ok: true, pattern: photoToPattern(event.data) };
  } catch (error) {
    reply = { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
  self.postMessage(reply);
};
