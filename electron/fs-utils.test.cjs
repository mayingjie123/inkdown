const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { atomicWrite, hasMarkdownExtension, uniquePath, walkMarkdown } = require('./fs-utils.cjs');

async function makeWorkspace() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'inkdown-test-'));
  await fs.mkdir(path.join(root, 'notes', 'archive'), { recursive: true });
  await fs.mkdir(path.join(root, 'node_modules', 'ignored'), { recursive: true });
  await fs.writeFile(path.join(root, 'readme.md'), '# Readme\n');
  await fs.writeFile(path.join(root, 'notes', 'today.txt'), 'today\n');
  await fs.writeFile(path.join(root, 'notes', 'archive', 'old.markdown'), '# Old\n');
  await fs.writeFile(path.join(root, 'node_modules', 'ignored', 'dependency.md'), '# Ignore me\n');
  await fs.writeFile(path.join(root, 'image.png'), 'not markdown');
  return root;
}

test('walkMarkdown finds nested Markdown files and skips dependencies', async (t) => {
  const root = await makeWorkspace();
  t.after(() => fs.rm(root, { recursive: true, force: true }));

  const files = await walkMarkdown(root);
  assert.deepEqual(files.map((file) => file.relativePath).sort(), [
    'notes/archive/old.markdown',
    'notes/today.txt',
    'readme.md',
  ]);
  assert.ok(files.every((file) => path.isAbsolute(file.path)));
  assert.ok(files.every((file) => typeof file.mtime === 'number' && file.size > 0));
});

test('atomicWrite replaces content without leaving temporary files', async (t) => {
  const root = await makeWorkspace();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const target = path.join(root, 'readme.md');

  const result = await atomicWrite(target, '# Updated\n\n本地文件读写。\n');
  assert.equal(await fs.readFile(target, 'utf8'), '# Updated\n\n本地文件读写。\n');
  assert.ok(result.mtime > 0);
  const leftovers = (await fs.readdir(root)).filter((name) => name.includes('.inkdown-'));
  assert.deepEqual(leftovers, []);
});

test('uniquePath avoids overwriting existing notes', async (t) => {
  const root = await makeWorkspace();
  t.after(() => fs.rm(root, { recursive: true, force: true }));

  const first = await uniquePath(root, '未命名.md');
  assert.equal(first, path.join(root, '未命名.md'));
  await fs.writeFile(first, '# 1');
  const second = await uniquePath(root, '未命名.md');
  assert.equal(second, path.join(root, '未命名 2.md'));
});

test('recognises supported Markdown extensions', () => {
  for (const name of ['a.md', 'b.markdown', 'c.txt', 'd.MD']) assert.ok(hasMarkdownExtension(name), name);
  for (const name of ['a.png', 'b.js', 'c.html']) assert.ok(!hasMarkdownExtension(name), name);
});
