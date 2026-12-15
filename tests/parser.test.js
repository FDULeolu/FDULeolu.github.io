// Check the rendered Markdown and Liquid fields after running bin/build.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const html = read('index.html');
const profile = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
assert.equal(profile.name, 'Yizhou Lu');
assert.ok(html.includes('href="' + profile.email + '"'));
for (const url of profile.sameAs) {
  assert.ok(html.includes('href="' + url.replaceAll('&', '&amp;') + '"'), url);
}
assert.doesNotMatch(html, /{{|{%|@type:|\*\*Yizhou/);

const papers = read('_data/publications.yml');
const authors = [...papers.matchAll(/^  authors: (.+)$/gm)].map(m => JSON.parse(m[1]));
const rendered = [...html.matchAll(/<p class="authors">(.+?)<\/p>/g)].map(m => m[1]);
assert.deepEqual(rendered, authors.map(names =>
  names.map(name => name.replace(/^Yizhou Lu(?=\*?$)/, '<strong>Yizhou Lu</strong>')).join(', ')
));
for (const [, url] of papers.matchAll(/^    \w+: (https:\/\/.+)$/gm)) {
  assert.ok(html.includes('href="' + url + '"'), url);
}
const newsCount = read('_data/news.yml').match(/^- date:/gm).length;
const limit = Number(read('content.md').match(/limit: (\d+)/)[1]);
assert.equal(html.match(/<tr>/g).length, newsCount);
assert.equal(html.split('<details>')[0].match(/<tr>/g).length, Math.min(limit, newsCount));
assert.equal(html.includes('<details>'), newsCount > limit);
const experience = html.split('<h2 id="experience">')[1].split('<h2')[0];
const institutions = read('_data/experience.yml').match(/^- institution:/gm);
assert.equal(experience.match(/<em>Supervisors?:<\/em>/g).length, institutions.length);
assert.doesNotMatch(experience, /class="period"|\b20\d\d\b|<em>Hosts?:/);
console.log('Profile, author order, contribution marks, paper links, news and experience passed.');
