import { Children, isValidElement, memo, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import ReactMarkdown, { type Components, type ExtraProps } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeHighlight from 'rehype-highlight';
import rehypeKatex from 'rehype-katex';
import { Check, Copy } from 'lucide-react';
import { createHeadingId } from '../lib/markdown';
import { highlightLanguages } from '../lib/highlight';

function nodeText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(nodeText).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return nodeText(node.props.children);
  return '';
}

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    textarea.remove();
  }
}

function CodeBlock({ children }: { children: ReactNode }) {
  const [copied, setCopied] = useState(false);
  const child = Children.toArray(children)[0];
  const language = isValidElement<{ className?: string }>(child)
    ? child.props.className?.match(/language-([\w-]+)/)?.[1]
    : undefined;

  const handleCopy = async () => {
    await copyText(nodeText(children).replace(/\n$/, ''));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="code-block">
      <div className="code-block-header">
        <span>{language || 'text'}</span>
        <button type="button" onClick={handleCopy} aria-label="复制代码">
          {copied ? <Check size={13} /> : <Copy size={13} />}
          {copied ? '已复制' : '复制'}
        </button>
      </div>
      <pre>{children}</pre>
    </div>
  );
}

// Module-level constants: `components`/plugin identities must stay stable so
// unrelated parent re-renders (cursor moves, toasts, save status) do not force
// react-markdown to re-render the entire document.
const remarkPlugins = [remarkGfm, remarkMath];
const rehypePlugins = [
  [rehypeHighlight, { detect: false, ignoreMissing: true, languages: highlightLanguages }],
  rehypeKatex,
] as never;

function createHeadingComponent(Tag: 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6') {
  return function Heading({ children, node }: ExtraProps & { children?: ReactNode }) {
    const id = createHeadingId(nodeText(children), node?.position?.start.line ?? 0);
    return <Tag id={id} data-line={node?.position?.start.line}>{children}</Tag>;
  };
}

const headingComponents = {
  h1: createHeadingComponent('h1'),
  h2: createHeadingComponent('h2'),
  h3: createHeadingComponent('h3'),
  h4: createHeadingComponent('h4'),
  h5: createHeadingComponent('h5'),
  h6: createHeadingComponent('h6'),
} satisfies Components;

export function isRelativeImage(src: string) {
  return Boolean(src) && !/^(?:[a-z][a-z0-9+.-]*:|[/#])/i.test(src);
}

function DocumentImage({ path, src, alt }: { path?: string | null; src: string; alt: string }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let active = true;
    setUrl('');
    if (path && window.inkdown && isRelativeImage(src)) {
      window.inkdown.readImage(path, src).then(value => { if (active) setUrl(value); }).catch(() => {});
    }
    return () => { active = false; };
  }, [path, src]);
  return <img src={path && isRelativeImage(src) ? url || undefined : src} alt={alt} loading="lazy" />;
}

interface MarkdownPreviewProps {
  path?: string | null;
  content: string;
  onToggleTask: (line: number, checked: boolean) => void;
}

function MarkdownPreviewImpl({ content, onToggleTask, path }: MarkdownPreviewProps) {
  const components = useMemo<Components>(() => ({
    ...headingComponents,
    pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
    a: ({ children, node: _node, ...props }) => <a {...props} target="_blank" rel="noreferrer noopener">{children}</a>,
    img: ({ alt, src }) => <DocumentImage path={path} src={String(src ?? '')} alt={alt || ''} />,
    input: ({ type, checked, node, ...props }) => {
      if (type !== 'checkbox') return <input type={type} {...props} />;
      return (
        <input
          {...props}
          type="checkbox"
          checked={Boolean(checked)}
          disabled={false}
          aria-label={checked ? '标记为未完成' : '标记为已完成'}
          onChange={(event) => onToggleTask((node?.position?.start.line ?? 1) - 1, event.target.checked)}
        />
      );
    },
  }), [onToggleTask, path]);

  return (
    <ReactMarkdown
      remarkPlugins={remarkPlugins}
      rehypePlugins={rehypePlugins}
      components={components}
    >
      {content}
    </ReactMarkdown>
  );
}

export const MarkdownPreview = memo(MarkdownPreviewImpl);

export function StaticMarkdown({ content }: { content: string }) {
  return (
    <ReactMarkdown remarkPlugins={remarkPlugins} rehypePlugins={[rehypeKatex]}>
      {content}
    </ReactMarkdown>
  );
}
