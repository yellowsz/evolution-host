// src/stream.ts
// Internal SSE schema helpers for /api/stream.
//
// We intentionally do NOT forward the upstream provider's chunks
// verbatim — DeepSeek uses OpenAI-compatible `data: {...}\n\n` frames
// while Anthropic uses event-sourced `event: ...\ndata: ...\n\n`.
// Restructuring on the server means the frontend only ever deals with
// one shape.

import type { Response } from "express";

/** Headers for `text/event-stream`. Call BEFORE any `res.write`. */
export function sseHeaders(res: Response): void {
  res.statusCode = 200;
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no"); // disable nginx buffering
  // Disable Express from flushing/closing prematurely:
  res.flushHeaders?.();
}

/** Write a token chunk event. The frontend appends `data` to the bubble. */
export function writeTokenEvent(res: Response, data: string): void {
  // SSE requires newlines as terminators; embed the JSON-encoded chunk:
  res.write(`data: ${JSON.stringify({ type: "token", data })}\n\n`);
}

/** Write the final event. Carries the full reply + per-turn metadata
 *  so the frontend can persist the exact server-stored message. */
export function writeDoneEvent(
  res: Response,
  payload: { reply: string; turn: unknown; mode_used: unknown },
): void {
  res.write(`data: ${JSON.stringify({ type: "done", ...payload })}\n\n`);
}

/** Write an error event. Frontend shows toast; user can retry. */
export function writeErrorEvent(res: Response, message: string): void {
  res.write(`data: ${JSON.stringify({ type: "error", message })}\n\n`);
}

/** End the SSE stream. */
export function endSse(res: Response): void {
  res.end();
}

/** Convenient type for the SSE events the server emits. */
export type SseEvent =
  | { type: "token"; data: string }
  | { type: "done"; reply: string; turn: unknown; mode_used: unknown }
  | { type: "error"; message: string };

/**
 * Parse a raw SSE text buffer into a list of events. Caller is expected
 * to feed successive chunks into here and handle the array len > 0 case.
 *
 * Accepts both strict `\n\n`-separated frames and `\n`-terminated ones,
 * and tolerates trailing partial frames (kept in the queue).
 */
export function parseSseEvents(buf: string): { events: SseEvent[]; rest: string } {
  // Split on the canonical separator; the final element may be an
  // incomplete frame and must be carried into the next call.
  const frames = buf.split("\n\n");
  const rest = frames.pop() ?? "";
  const events: SseEvent[] = [];
  for (const frame of frames) {
    for (const line of frame.split("\n")) {
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload) continue;
      try {
        events.push(JSON.parse(payload) as SseEvent);
      } catch {
        // ignore malformed frame (e.g. heartbeat lines)
      }
    }
  }
  return { events, rest };
}
