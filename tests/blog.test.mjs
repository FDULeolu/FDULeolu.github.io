// Build synthetic posts away from the live site. Run with node tests/blog.test.mjs.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'blog-test-'));
const read = name => readFileSync(join(dir, name), 'utf8');
const build = () => execFileSync('./bin/build', { cwd: dir, stdio: 'inherit' });
for (const path of ['Gemfile', 'Gemfile.lock', '_config.yml', '_data', '_layouts', '_includes',
  'content.md', 'blog.html', 'assets', 'bin', 'tests']) {
  cpSync(join(source, path), join(dir, path), { recursive: true });
}
mkdirSync(join(dir, '_posts'));
build();
assert.match(read('blog/index.html'), /No posts yet/);
assert.doesNotMatch(read('index.html'), /Latest Posts/);
for (let i = 1; i <= 6; i++) {
  const zh = i % 2 === 0;
  writeFileSync(join(dir, '_posts', '2025-05-0' + i + '-note-' + i + '.md'), [
    '---', 'title: ' + (zh ? '中文排版测试 ' : 'Layout test ') + i,
    'description: ' + (zh ? '中文摘要与标签显示测试。' : 'Summary and tag rendering test.'),
    'lang: ' + (zh ? 'zh-CN' : 'en'), 'selected: ' + (i === 4),
    ...(i === 5 ? ['translation_key: note-5'] : []),
    'tags: ' + (zh ? '[scaling, 训练]' : '[scaling, machine-learning]'),
    '---', '', '## Heading', '', 'Text with **emphasis** and a [link](https://example.org/).',
    '', '~~~', 'a = 1', '', 'b = 2', '~~~', '', '### 细节',
    '', '| Name | Value |', '|---|---:|', '| Test | 42 |', '', '## Heading', ''
  ].join('\n'));
}
mkdirSync(join(dir, '_translations'));
writeFileSync(join(dir, '_translations/note-5.md'), [
  '---', 'title: 第五篇的译文', 'date: 2025-05-05', 'translation_key: note-5', '---', '', '正文。'
].join('\n'));
build();
const home = read('index.html');
const blog = read('blog/index.html');
assert.match(home, /Latest Posts/);
assert.equal(home.match(/class="latest-posts"[^]*?<\/ul>/)[0].match(/<li>/g).length, 5);
assert.doesNotMatch(home, /note-1\//);
assert.ok(home.indexOf('note-6/') < home.indexOf('note-5/'));
assert.equal(blog.match(/class="post-entry"/g).length, 6);
for (const page of [home, blog]) {
  assert.match(page, /zh\/note-5\/index.html">中文版<\/a>/);
  assert.doesNotMatch(page, /第五篇的译文/);
  assert.match(page, /data-post-path="\/blog\/2025\/note-5\/"\s+data-translation-path="\/blog\/zh\/note-5\/"/);
  assert.doesNotMatch(page, /data-post-title=/);
}
for (const prefix of ['2025', 'zh']) {
  const page = read('blog/' + prefix + '/note-5/index.html');
  assert.match(page, /data-post-path="\/blog\/2025\/note-5\/"\s+data-translation-path="\/blog\/zh\/note-5\/"\s+data-post-title="Layout test 5 · /);
}
assert.match(blog, /Selected Notes[^]*?note-4\/index.html[^]*?All Posts/);
assert.match(blog, /1 min read/);
assert.match(blog, /中文摘要与标签显示测试/);
assert.doesNotMatch(blog, /No posts yet/);
const note = read('blog/2025/note-4/index.html');
assert.match(note, /data-post-path="\/blog\/2025\/note-4\/"/);
assert.doesNotMatch(note, /data-translation-path=/);
assert.match(note, /lang="zh-CN"/);
assert.match(note, /Older · Layout test 3/);
assert.match(note, /Newer · Layout test 5/);
assert.match(note, /a = 1\n\nb = 2/);
assert.match(note, /<strong>emphasis<\/strong>/);
assert.match(note, /<div class="table-scroll"><table>[^]*?<thead>[^]*?text-align: right">42<\/td>[^]*?<\/table><\/div>/);
assert.match(note, /<li class="toc-level-3"><a href="#细节">细节<\/a>/);
assert.match(note, /href="#heading-1">Heading<\/a>/);
assert.doesNotMatch(read('blog/zh/note-5/index.html'), /post-toc/);
execFileSync(process.execPath, ['tests/verify.mjs'], { cwd: dir, stdio: 'inherit' });
console.log('Empty and populated blog passed in ' + dir);
