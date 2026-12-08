const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { atomicWrite, hasMarkdownExtension } = require('./fs-utils.cjs');

async function makeDirectory() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'inkdown-test-'));
  await fs.writeFile(path.join(root, 'readme.md'), '# Readme\n');
  return root;
}

test('atomicWrite replaces content without leaving temporary files', async (t) => {
  const root = await makeDirectory();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const target = path.join(root, 'readme.md');

  const result = await atomicWrite(target, '# Updated\n\n本地文件读写。\n');
  assert.equal(await fs.readFile(target, 'utf8'), '# Updated\n\n本地文件读写。\n');
  assert.ok(result.mtime > 0);
  const leftovers = (await fs.readdir(root)).filter((name) => name.includes('.inkdown-'));
  assert.deepEqual(leftovers, []);
});

test('recognises supported Markdown extensions', () => {
  for (const name of ['a.md', 'b.markdown', 'c.txt', 'd.MD']) assert.ok(hasMarkdownExtension(name), name);
  for (const name of ['a.png', 'b.js', 'c.html']) assert.ok(!hasMarkdownExtension(name), name);
});
