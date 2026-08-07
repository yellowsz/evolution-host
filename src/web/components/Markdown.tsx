// src/web/components/Markdown.tsx
// Markdown renderer wrapper. Pure UI — no React Context, no global state.
//
// XSS SAFETY: react-markdown v9 does NOT render raw HTML by default; it
// parses the markdown to AST and renders each node with React (which
// auto-escapes text). `rehype-raw` is NOT used here. If you ever add
// `rehype-raw`, you MUST also add `rehype-sanitize` — see plan §"react-markdown
// XSS safety".

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
// highlight.js stylesheets live in src/web/styles.css (light + dark themes).

type Props = {
  /** Markdown / mixed source. Caller controls content; we never inject raw HTML. */
  children: string;
  /** Optional className wrapping the rendered tree. */
  className?: string;
};

export function Markdown({ children, className }: Props) {
  return (
    <div className={`md ${className ?? ""}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeHighlight]}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
