import React, { useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface MarkdownViewProps {
  content: string;
  onWikilinkClick?: (title: string) => void;
  className?: string;
}

/**
 * Renders Markdown and turns [[Wikilinks]] into interactive Cortex navigation links.
 */
export const MarkdownView: React.FC<MarkdownViewProps> = ({
  content,
  onWikilinkClick,
  className = '',
}) => {
  const transformed = useMemo(() => {
    return content.replace(/\[\[([^\]]+)\]\]/g, (_, inner: string) => {
      const target = inner.split('|')[0].trim();
      const label = (inner.split('|')[1] ?? target).trim();
      return `[${label}](cortex-wiki://${encodeURIComponent(target)})`;
    });
  }, [content]);

  return (
    <div className={`cortex-prose text-zinc-800 dark:text-zinc-200 ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={(url) => url}
        components={{
          a: ({ href, children }) => {
            if (href && href.startsWith('cortex-wiki://')) {
              const targetTitle = decodeURIComponent(href.replace('cortex-wiki://', ''));
              return (
                <button
                  type="button"
                  onClick={() => onWikilinkClick?.(targetTitle)}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 mx-0.5 rounded-md text-[0.85em] font-medium bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/25 hover:bg-indigo-500/25 transition-colors align-baseline no-underline"
                >
                  <span className="opacity-60">[[</span>
                  <span>{children}</span>
                  <span className="opacity-60">]]</span>
                </button>
              );
            }
            return (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                {children}
              </a>
            );
          },
          input: ({ type, checked, ...rest }) => {
            if (type === 'checkbox') {
              return (
                <input
                  type="checkbox"
                  checked={Boolean(checked)}
                  readOnly
                  className="mr-2 rounded border-zinc-400 dark:border-zinc-600 accent-indigo-500 align-middle"
                  {...rest}
                />
              );
            }
            return <input type={type} {...rest} />;
          },
        }}
      >
        {transformed}
      </ReactMarkdown>
    </div>
  );
};
