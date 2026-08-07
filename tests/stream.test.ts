// tests/stream.test.ts
// SSE helpers + parser.

import { describe, it, expect } from "vitest";
import {
  sseHeaders,
  writeTokenEvent,
  writeDoneEvent,
  writeErrorEvent,
  parseSseEvents,
  endSse,
  type SseEvent,
} from "../src/stream.js";

// Minimal mock Response that captures writes.
function makeRes() {
  const writes: string[] = [];
  const headers: Record<string, string | number> = {};
  const res = {
    statusCode: 0,
    setHeader(k: string, v: string | number) {
      headers[k] = v;
    },
    getHeader(k: string) {
      return headers[k];
    },
    write(s: string) {
      writes.push(s);
      return true;
    },
    end() {
      writes.push("[END]");
    },
    flushHeaders() {
      /* noop */
    },
    _writes: writes,
  } as any;
  return { res, writes, headers };
}

describe("stream.ts SSE helpers", () => {
  it("sseHeaders sets the right Content-Type and caches", () => {
    const { res, headers } = makeRes();
    sseHeaders(res);
    expect(headers["Content-Type"]).toMatch(/text\/event-stream/);
    expect(headers["Cache-Control"]).toMatch(/no-cache/);
    expect(headers["Connection"]).toBe("keep-alive");
  });

  it("writeTokenEvent emits a JSON-encoded data: frame", () => {
    const { res, writes } = makeRes();
    writeTokenEvent(res, "hello");
    expect(writes.length).toBe(1);
    expect(writes[0]).toMatch(/^data: /);
    expect(writes[0].endsWith("\n\n")).toBe(true);
    expect(JSON.parse(writes[0].slice(6))).toEqual({
      type: "token",
      data: "hello",
    });
  });

  it("writeTokenEvent escapes newlines and quotes correctly", () => {
    const { res, writes } = makeRes();
    writeTokenEvent(res, 'a"b\nc');
    const frame = writes[0];
    // Should still round-trip
    const parsed = JSON.parse(frame.slice(6));
    expect(parsed).toEqual({ type: "token", data: 'a"b\nc' });
  });

  it("writeDoneEvent carries reply + turn + mode_used", () => {
    const { res, writes } = makeRes();
    writeDoneEvent(res, {
      reply: "R",
      turn: { hurry: true },
      mode_used: "B🟡",
    });
    const parsed = JSON.parse(writes[0].slice(6));
    expect(parsed).toEqual({
      type: "done",
      reply: "R",
      turn: { hurry: true },
      mode_used: "B🟡",
    });
  });

  it("writeErrorEvent carries message", () => {
    const { res, writes } = makeRes();
    writeErrorEvent(res, "boom");
    expect(JSON.parse(writes[0].slice(6))).toEqual({
      type: "error",
      message: "boom",
    });
  });

  it("endSse calls res.end()", () => {
    const { res, writes } = makeRes();
    endSse(res);
    expect(writes).toContain("[END]");
  });
});

describe("parseSseEvents", () => {
  it("parses single complete frame", () => {
    const ev: SseEvent = { type: "token", data: "x" };
    const buf = `data: ${JSON.stringify(ev)}\n\n`;
    const { events, rest } = parseSseEvents(buf);
    expect(rest).toBe("");
    expect(events).toEqual<SseEvent[]>([ev]);
  });

  it("parses multiple frames, carries partial", () => {
    const a: SseEvent = { type: "token", data: "a" };
    const b: SseEvent = { type: "token", data: "b" };
    const partial = `data: ${JSON.stringify(a)}\n\ndata: ${JSON.stringify(b)}\n\ndata: {"type":"tok`;
    const { events, rest } = parseSseEvents(partial);
    expect(rest).toMatch(/^data: /);
    expect(events.length).toBe(2);
    expect(events[0]).toEqual(a);
    expect(events[1]).toEqual(b);
  });

  it("ignores malformed JSON frames", () => {
    const good: SseEvent = { type: "token", data: "ok" };
    const buf = `data: not-json\n\ndata: ${JSON.stringify(good)}\n\n`;
    const { events } = parseSseEvents(buf);
    expect(events).toEqual<SseEvent[]>([good]);
  });

  it("ignores non-data lines (e.g. SSE comments starting with ':')", () => {
    const ev: SseEvent = { type: "token", data: "x" };
    const buf = `: keepalive\n\ndata: ${JSON.stringify(ev)}\n\n`;
    const { events } = parseSseEvents(buf);
    expect(events).toEqual<SseEvent[]>([ev]);
  });
});
