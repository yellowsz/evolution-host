// src/openapi-spec.ts
// v2.3: hand-curated OpenAPI 3 spec for the major endpoints.
// Lives in TS so it shares types with the rest of the codebase (e.g.
// the ModeGrid literal union is sourced from types.ts).

import type { ModeGrid } from "./types.js";

const ALL_MODES: ModeGrid[] = ["A🟢", "A🟡", "B🟢", "B🟡"];

export function buildOpenApiSpec(): Record<string, unknown> {
  return {
    openapi: "3.0.3",
    info: {
      title: "evolution-host API",
      version: "2.3.0",
      description:
        "本地优先的提示词生成 / 学习伴侣后端。所有响应都是 JSON；流式接口走 SSE。",
    },
    servers: [{ url: "/", description: "current host" }],
    tags: [
      { name: "chat", description: "对话与模式" },
      { name: "conversations", description: "多会话 CRUD" },
      { name: "prompts", description: "提示词库（含 few-shot 范例）" },
      { name: "provider", description: "运行时 Provider + 预设" },
      { name: "data", description: "导出 / 模板 / 搜索" },
      { name: "profile", description: "用户偏好 / 状态" },
      { name: "logs", description: "诊断日志" },
    ],
    paths: {
      "/api/state": {
        get: {
          tags: ["profile"],
          summary: "当前后端状态 + 用户档案 + 计数器",
          responses: { "200": { description: "OK" } },
        },
      },
      "/api/message": {
        post: {
          tags: ["chat"],
          summary: "发送一条消息（同步；mock 后端唯一可用）",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["content"],
                  properties: {
                    content: { type: "string" },
                    mode: { type: "string", enum: ALL_MODES },
                    images: {
                      type: "array",
                      items: { type: "string", description: "data:image/...;base64,..." },
                    },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "OK，body 含 reply + mode_used + rctoDiff" },
            "400": { description: "参数错误" },
          },
        },
      },
      "/api/stream": {
        post: {
          tags: ["chat"],
          summary: "SSE 流式输出（仅 deepseek/anthropic 后端可用）",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    content: { type: "string" },
                    mode: { type: "string", enum: ALL_MODES },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "text/event-stream" } },
        },
      },
      "/api/conversations": {
        get: {
          tags: ["conversations"],
          summary: "列出所有会话（active_id 在前）",
          responses: { "200": { description: "OK" } },
        },
        post: {
          tags: ["conversations"],
          summary: "创建新会话",
          requestBody: {
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: { title: { type: "string" } },
                },
              },
            },
          },
          responses: { "200": { description: "新会话的 meta" } },
        },
      },
      "/api/conversations/{id}": {
        patch: {
          tags: ["conversations"],
          summary: "重命名会话",
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: { "200": { description: "OK" } },
        },
        delete: {
          tags: ["conversations"],
          summary: "删除会话（含 JSONL）",
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: { "200": { description: "OK" } },
        },
      },
      "/api/conversations/{id}/activate": {
        post: {
          tags: ["conversations"],
          summary: "切换 active 会话",
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: { "200": { description: "OK" } },
        },
      },
      "/api/conversations/{id}/mode": {
        patch: {
          tags: ["conversations"],
          summary: "设置 / 清除会话模式锁定（v2.3）",
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" } },
          ],
          requestBody: {
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    mode: { type: "string", enum: [...ALL_MODES, null] },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "OK" } },
        },
      },
      "/api/conversations/{id}/export.md": {
        get: {
          tags: ["conversations"],
          summary: "下载单个会话为 markdown",
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: { "200": { description: "text/markdown" } },
        },
      },
      "/api/profile": {
        get: { tags: ["profile"], summary: "拉取 profile 瘦视图", responses: { "200": { description: "OK" } } },
        patch: {
          tags: ["profile"],
          summary: "修改 style / learning / skill",
          requestBody: {
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    style: {
                      type: "object",
                      properties: {
                        verbosity: { type: "string", enum: ["concise", "balanced", "detailed"] },
                        tone: { type: "string", enum: ["direct", "mentor", "casual"] },
                        lang: { type: "string", enum: ["zh", "en", "auto"] },
                      },
                    },
                    learning: {
                      type: "object",
                      properties: {
                        preference: { type: "string", enum: ["video", "doc", "code", "mixed"] },
                        proactivity: { type: "string", enum: ["passive", "balanced", "active"] },
                      },
                    },
                    skill: { type: "object", additionalProperties: { type: "string", enum: ["novice", "intermediate", "advanced", "expert"] } },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "更新后的 profile" } },
        },
      },
      "/api/feedback": {
        post: {
          tags: ["chat"],
          summary: "👍 / 👎；👍 还会触发 v2.3 自动沉淀候选",
          requestBody: {
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    kind: { type: "string", enum: ["positive", "negative"] },
                    msgIndex: { type: "number" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "counts + autoSediment" } },
        },
      },
      "/api/prompts": {
        get: { tags: ["prompts"], summary: "列出所有提示词", responses: { "200": { description: "OK" } } },
      },
      "/api/prompts/{id}": {
        get: { tags: ["prompts"], summary: "单条详情", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
        delete: { tags: ["prompts"], summary: "删除", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
      },
      "/api/prompts/{id}/example": {
        patch: {
          tags: ["prompts"],
          summary: "标记 / 取消 few-shot 范例（v2.3）",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["isExample"],
                  properties: { isExample: { type: "boolean" } },
                },
              },
            },
          },
          responses: { "200": { description: "OK" } },
        },
      },
      "/api/prompts/export.md": {
        get: { tags: ["prompts"], summary: "下载全部提示词为 markdown", responses: { "200": { description: "text/markdown" } } },
      },
      "/api/prompts/clear": {
        post: { tags: ["prompts"], summary: "清空提示词库", responses: { "200": { description: "OK" } } },
      },
      "/api/examples": {
        get: { tags: ["prompts"], summary: "只列出 few-shot 范例（v2.3）", responses: { "200": { description: "OK" } } },
      },
      "/api/provider": {
        get: { tags: ["provider"], summary: "当前 provider + 可用模型列表（apiKey 永远脱敏）", responses: { "200": { description: "OK" } } },
        patch: { tags: ["provider"], summary: "修改 provider / apiKey / model / baseUrl", responses: { "200": { description: "OK" } } },
      },
      "/api/provider/test": {
        post: { tags: ["provider"], summary: "用当前配置探活", responses: { "200": { description: "OK" } } },
      },
      "/api/provider/models": {
        get: { tags: ["provider"], summary: "所有 provider 的可选模型", responses: { "200": { description: "OK" } } },
      },
      "/api/provider/presets": {
        get: { tags: ["provider"], summary: "列出所有预设（v2.3）", responses: { "200": { description: "OK" } } },
        post: { tags: ["provider"], summary: "把当前配置存为命名预设", requestBody: { content: { "application/json": { schema: { type: "object", required: ["name"], properties: { name: { type: "string" } } } } } }, responses: { "201": { description: "OK" } } },
      },
      "/api/provider/presets/{name}/activate": {
        post: { tags: ["provider"], summary: "加载预设（v2.3）", parameters: [{ name: "name", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
      },
      "/api/provider/presets/{name}": {
        delete: { tags: ["provider"], summary: "删除预设（v2.3）", parameters: [{ name: "name", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
      },
      "/api/rcto-templates": {
        get: { tags: ["data"], summary: "预置 R-C-T-O 模板列表（v2.3）", responses: { "200": { description: "OK" } } },
      },
      "/api/search": {
        get: { tags: ["data"], summary: "跨会话 + 提示词全局搜索（v2.3）", parameters: [{ name: "q", in: "query", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" } } },
      },
      "/api/data/export": {
        get: { tags: ["data"], summary: "下载全量数据备份 JSON（apiKey 脱敏）（v2.3）", responses: { "200": { description: "OK" } } },
      },
      "/api/reset": {
        post: { tags: ["profile"], summary: "清空当前会话历史", responses: { "200": { description: "OK" } } },
      },
      "/api/calibrate-done": {
        post: { tags: ["profile"], summary: "标记校准已完成", responses: { "200": { description: "OK" } } },
      },
      "/api/promote": {
        post: { tags: ["prompts"], summary: "手动 promote 沉淀候选", responses: { "200": { description: "OK" } } },
      },
      "/api/reset-conversation": {
        post: { tags: ["profile"], summary: "重置当前会话", responses: { "200": { description: "OK" } } },
      },
      "/api/logs/interactions": { get: { tags: ["logs"], summary: "诊断日志", responses: { "200": { description: "OK" } } } },
      "/api/logs/candidates": { get: { tags: ["logs"], summary: "沉淀候选", responses: { "200": { description: "OK" } } } },
      "/api/logs/optimization": { get: { tags: ["logs"], summary: "模式切换日志", responses: { "200": { description: "OK" } } } },
      "/api/logs/diagnostics": { get: { tags: ["logs"], summary: "完整每轮信号", responses: { "200": { description: "OK" } } } },
    },
  };
}

export const SWAGGER_UI_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <title>evolution-host API · Swagger UI</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js" crossorigin></script>
  <script>
    window.onload = () => {
      window.ui = SwaggerUIBundle({
        url: '/api/openapi.json',
        dom_id: '#swagger-ui',
        deepLinking: true,
        presets: [SwaggerUIBundle.presets.apis],
      });
    };
  </script>
</body>
</html>`;
