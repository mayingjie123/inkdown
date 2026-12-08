import { spawnSync } from 'node:child_process';

// Development channel: a distinct bundle id, product name and user-data folder
// let this build sit next to the production app instead of replacing it or
// sharing its state. Everything else inherits the `build` config in package.json.
const overrides = [
  '-c.productName=Inkdown Dev',
  '-c.appId=com.inkdown.desktop.dev',
  '-c.directories.output=release-dev',
  '-c.dmg.title=Inkdown Dev',
  '-c.extraMetadata.productName=Inkdown Dev',
];

const result = spawnSync('electron-builder', [...overrides, ...process.argv.slice(2)], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
process.exit(result.status ?? 1);
