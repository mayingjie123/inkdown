export function createHtmlDocument(title: string, body: string): string {
  const escape = (value: string) => value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character] ?? character);

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escape(title)}</title>
  <style>
    :root { color-scheme: light; }
    body { margin: 0; background: #f5f5f7; color: #27272a; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif; }
    main { box-sizing: border-box; max-width: 800px; margin: 48px auto; padding: 64px 72px; background: white; border-radius: 16px; line-height: 1.8; }
    h1, h2, h3 { line-height: 1.35; letter-spacing: -.02em; } h1 { font-size: 2.4em; } h2 { margin-top: 2em; border-bottom: 1px solid #e5e7eb; padding-bottom: .4em; }
    a { color: #6157d9; } blockquote { margin: 1.5em 0; padding: .8em 1.2em; border-left: 3px solid #8178e8; background: #f7f6ff; color: #5f5c70; }
    code { padding: .15em .35em; background: #f0f0f3; border-radius: 4px; } pre { overflow: auto; padding: 20px; background: #202027; border-radius: 10px; } pre code { padding: 0; color: #e7e5ef; background: none; }
    table { width: 100%; border-collapse: collapse; } th, td { padding: 10px 14px; border: 1px solid #e5e7eb; text-align: left; } th { background: #f7f7f9; }
    img { max-width: 100%; } hr { border: 0; border-top: 1px solid #e5e7eb; margin: 2.5em 0; }
    @media (max-width: 700px) { main { margin: 0; padding: 32px 22px; border-radius: 0; } }
    @media print { body { background: white; } main { margin: 0; padding: 0; max-width: none; } }
  </style>
</head>
<body><main>${body}</main></body>
</html>`;
}
