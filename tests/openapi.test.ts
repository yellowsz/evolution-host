// tests/openapi.test.ts
// v2.3: OpenAPI spec + Swagger UI

import { describe, it, expect } from "vitest";
import { buildOpenApiSpec } from "../src/openapi-spec.js";

describe("buildOpenApiSpec", () => {
  it("returns OpenAPI 3.0.3 with title and version", () => {
    const s = buildOpenApiSpec() as any;
    expect(s.openapi).toBe("3.0.3");
    expect(s.info.title).toBe("evolution-host API");
    expect(s.info.version).toMatch(/^2\./);
  });

  it("documents all major endpoints", () => {
    const s = buildOpenApiSpec() as any;
    const required = [
      "/api/state",
      "/api/message",
      "/api/stream",
      "/api/conversations",
      "/api/conversations/{id}",
      "/api/conversations/{id}/activate",
      "/api/conversations/{id}/mode",
      "/api/profile",
      "/api/feedback",
      "/api/prompts",
      "/api/prompts/{id}",
      "/api/prompts/{id}/example",
      "/api/prompts/export.md",
      "/api/prompts/clear",
      "/api/examples",
      "/api/provider",
      "/api/provider/test",
      "/api/provider/models",
      "/api/provider/presets",
      "/api/provider/presets/{name}/activate",
      "/api/provider/presets/{name}",
      "/api/rcto-templates",
      "/api/search",
      "/api/data/export",
    ];
    for (const path of required) {
      expect(s.paths[path], `missing path ${path}`).toBeDefined();
    }
  });

  it("uses ModeGrid enum for mode parameter", () => {
    const s = buildOpenApiSpec() as any;
    const modeSchema = s.paths["/api/message"].post.requestBody.content[
      "application/json"
    ].schema.properties.mode;
    expect(modeSchema.enum).toEqual(["A🟢", "A🟡", "B🟢", "B🟡"]);
  });

  it("documents v2.3 features (presets, search, data export, examples)", () => {
    const s = buildOpenApiSpec() as any;
    expect(s.paths["/api/provider/presets"]).toBeDefined();
    expect(s.paths["/api/search"]).toBeDefined();
    expect(s.paths["/api/data/export"]).toBeDefined();
    expect(s.paths["/api/examples"]).toBeDefined();
    expect(s.paths["/api/rcto-templates"]).toBeDefined();
    expect(s.paths["/api/conversations/{id}/mode"]).toBeDefined();
  });

  it("tags endpoints for navigation", () => {
    const s = buildOpenApiSpec() as any;
    const tags = s.tags.map((t: any) => t.name);
    expect(tags).toContain("chat");
    expect(tags).toContain("conversations");
    expect(tags).toContain("provider");
    expect(tags).toContain("data");
  });
});
