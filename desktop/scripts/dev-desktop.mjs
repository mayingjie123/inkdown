import { spawn } from 'node:child_process';
import process from 'node:process';

const HOST = '127.0.0.1';
const PORT = 5173;
const URL = `http://${HOST}:${PORT}/`;

async function waitForServer(attempts = 160) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetch(URL);
      if (response.ok) return true;
    } catch {
      /* Vite is still starting. */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

// Resolve the Vite binary from PATH. `pnpm run` prepends node_modules/.bin, so
// this works under pnpm, npm and yarn alike. We deliberately never spawn
// `npm_execpath` through node: since pnpm 12 ships as a native binary, that
// path is a Mach-O/ELF executable rather than a JS entry and Node would fail
// with "Invalid or unexpected token" before Vite ever starts.
const vite = spawn('vite', ['--host', HOST], {
  stdio: 'inherit',
  env: process.env,
  shell: process.platform === 'win32',
});

let electron;

const shutdown = (code = 0) => {
  if (electron && !electron.killed) electron.kill('SIGTERM');
  if (vite && !vite.killed) vite.kill('SIGTERM');
  process.exit(code);
};

(async () => {
  const ready = await waitForServer();
  if (!ready) {
    console.error('无法启动 Vite 开发服务器。');
    shutdown(1);
    return;
  }
  const electronBinary = (await import('electron')).default;
  const environment = { ...process.env, VITE_DEV_SERVER_URL: URL, INKDOWN_CHANNEL: 'dev' };
  // Some terminals (and agent runtimes) export this; it would run Electron as plain Node.
  delete environment.ELECTRON_RUN_AS_NODE;

  electron = spawn(electronBinary, ['.'], { stdio: 'inherit', env: environment });
  electron.on('exit', (code) => shutdown(code ?? 0));
  vite.on('exit', (code) => { if (code) shutdown(code); });
  process.on('SIGINT', () => shutdown(0));
  process.on('SIGTERM', () => shutdown(0));
})();
