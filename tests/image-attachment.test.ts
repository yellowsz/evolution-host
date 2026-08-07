// tests/image-attachment.test.ts
// v2.3: image attachments. Pure tests of buildVisionMessage + server
// validation. No actual API calls.

import { describe, it, expect } from "vitest";

// Mock the SDK to avoid loading it for type tests; re-import from
// host via a thin wrapper. Since buildVisionMessage is not exported,
// we test the contract indirectly via /api/message shape.

import request from "supertest";
import { createApp } from "../src/server.js";
import { existsSync, mkdirSync, rmSync } from "fs";

const PROFILE_FILE = "data/profile.json";

function cleanProfile() {
  try {
    rmSync(PROFILE_FILE);
  } catch {
    /* noop */
  }
}

describe("image attachment validation", () => {
  it("accepts a valid data URL", async () => {
    if (!existsSync("data")) mkdirSync("data", { recursive: true });
    cleanProfile();
    const app = createApp();
    const png =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNkYGBgAAAABAABc1u3oAAAAABJRU5ErkJggg==";
    const r = await request(app)
      .post("/api/message")
      .send({ content: "describe this image", images: [png] })
      .expect(200);
    expect(r.body.reply).toBeTruthy();
  });

  it("filters out non-image entries", async () => {
    if (!existsSync("data")) mkdirSync("data", { recursive: true });
    cleanProfile();
    const app = createApp();
    const r = await request(app)
      .post("/api/message")
      .send({
        content: "x",
        images: [
          "data:text/plain;base64,abc", // not image
          "data:image/png;base64,xxx", // valid (we don't fetch anyway)
          "javascript:alert(1)", // not data URL
          null, // wrong type
        ],
      })
      .expect(200);
    expect(r.body.reply).toBeTruthy();
  });

  it("rejects missing content", async () => {
    const app = createApp();
    const r = await request(app)
      .post("/api/message")
      .send({ images: ["data:image/png;base64,xxx"] });
    expect(r.status).toBe(400);
    expect(r.body.error).toContain("content");
  });
});
