"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize from "rehype-sanitize";
import { getSafeHttpUrl } from "@/lib/url";

export function MarkdownRenderer({ content }: { content: string }) {
  return (
    <div className="space-y-4 text-sm leading-6 text-primary break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSanitize]}
        components={{
          h1: ({ children }) => (
            <h1 className="border-b border-border-subtle pb-2 text-lg font-semibold tracking-tight text-primary first:mt-0 mt-6">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="border-b border-border-subtle pb-1.5 text-base font-semibold tracking-tight text-primary first:mt-0 mt-5">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="text-sm font-semibold text-primary first:mt-0 mt-4">
              {children}
            </h3>
          ),
          p: ({ children }) => (
            <p className="text-sm leading-6 text-primary/90">{children}</p>
          ),
          ul: ({ children }) => (
            <ul className="list-disc space-y-1.5 pl-5 text-sm text-primary/90">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal space-y-1.5 pl-5 text-sm text-primary/90">
              {children}
            </ol>
          ),
          li: ({ children }) => <li className="leading-6">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote className="border-l-2 border-border-strong pl-3.5 text-sm text-muted">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="border-border-subtle" />,
          code: ({ children }) => (
            <code className="rounded bg-elevated px-1.5 py-0.5 font-mono text-[13px] text-primary">
              {children}
            </code>
          ),
          pre: ({ children }) => (
            <pre className="overflow-x-auto rounded-lg border border-border-subtle bg-canvas p-3.5 font-mono text-xs leading-5 text-primary [&>code]:bg-transparent [&>code]:p-0 [&>code]:text-inherit">
              {children}
            </pre>
          ),
          table: ({ children }) => (
            <div className="overflow-x-auto rounded-lg border border-border-subtle">
              <table className="w-full border-collapse text-left text-xs">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="border-b border-border-subtle bg-elevated font-mono text-[11px] uppercase tracking-wider text-muted">
              {children}
            </thead>
          ),
          tbody: ({ children }) => (
            <tbody className="divide-y divide-border-subtle">{children}</tbody>
          ),
          th: ({ children }) => <th className="px-3 py-2 font-medium">{children}</th>,
          td: ({ children }) => (
            <td className="px-3 py-2 text-primary/90">{children}</td>
          ),
          a: ({ href, children }) => {
            const safeHref = getSafeHttpUrl(
              typeof href === "string" ? href : null
            );
            if (!safeHref) {
              return <span className="text-muted">{children}</span>;
            }
            return (
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="text-amber-accent underline underline-offset-4 transition-colors duration-150 hover:opacity-80"
              >
                {children}
              </a>
            );
          },
          strong: ({ children }) => (
            <strong className="font-semibold text-primary">{children}</strong>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
