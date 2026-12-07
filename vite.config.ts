import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const CODEMIRROR_MODULES = [
  '@uiw/react-codemirror',
  '@codemirror/state',
  '@codemirror/view',
  '@codemirror/language',
  '@codemirror/commands',
  '@codemirror/search',
  '@codemirror/lang-markdown',
  '@codemirror/legacy-modes',
  '@codemirror/autocomplete',
  '@codemirror/streamparser',
];

const MARKDOWN_MODULES = [
  'react-markdown',
  'remark-',
  'rehype-',
  'micromark',
  'mdast-util',
  'katex',
  'highlight.js',
  'unified',
  'vfile',
];

export default defineConfig({
  // Relative assets are required when Electron loads the production build from file://.
  base: './',
  plugins: [react()],
  // Electron's Chromium supports modern syntax natively; skip downleveling.
  build: {
    target: 'es2022',
    rollupOptions: {
      output: {
        // Split the heavy vendors into stable chunks so app code changes stay
        // tiny and the export-document chunk shares remark/katex deps instead
        // of duplicating them.
        manualChunks(id: string) {
          if (!id.includes('node_modules')) return undefined;
          if (CODEMIRROR_MODULES.some((name) => id.includes(`${name}/`))) return 'codemirror';
          if (MARKDOWN_MODULES.some((name) => id.includes(`/${name}`))) return 'markdown';
          if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/scheduler/')) return 'react';
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
});
