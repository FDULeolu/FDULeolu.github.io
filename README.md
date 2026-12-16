# Yizhou Lu · Academic homepage

这个分支使用 Jekyll 生成学术主页和博客。首页布局和动态列表改编自
[Jiaxuan Zou 的定制版](https://github.com/JiaxuanZou0714/jiaxuanzou0714.github.io/tree/master)，
基于 [al-folio](https://github.com/alshedivat/al-folio)。许可见 [LICENSE.al-folio](LICENSE.al-folio)。
原项目许可见 [LICENSE.md](LICENSE.md)。

## 预览

直接打开根目录的 `index.html`，或在 macOS 双击 `preview.command`。
正文、导航和历史动态都可以离线使用。只有生产域名会上报访问。localhost 预览只读取公开计数，直接打开本地文件时不加载计数。

## 修改内容

| 文件 | 内容 |
| --- | --- |
| `_posts/*.md` | 每篇文章一个 Markdown 文件 |
| `blog.html`、`_layouts/post.liquid` | 博客目录和文章页模板 |
| `content.md` | 个人简介、研究兴趣、照片与动态展示条数 |
| `_config.yml` | 网站地址、个人链接、可选 CV、GoatCounter |
| `_data/news.yml` | 按时间从新到旧添加动态，支持 Markdown 链接 |
| `_data/publications.yml` | 论文标题、作者、会议和链接。作者名后的星号表示共同贡献 |
| `_data/experience.yml` | 机构、研究内容与导师 |
| `_includes/background.md` | 教育、奖项、教学、服务和联系信息 |
| `_layouts/about.liquid`、`assets/css/site.css` | 首页结构与排版 |

## 写博客

在 `_posts/` 添加 `YYYY-MM-DD-english-slug.md`，日期取上海时间。文件名末尾的英文短名决定文章地址，例如 `/blog/2026/scaling-notes/`。文章可以用中文或英文撰写。

```markdown
---
title: "文章标题"
description: "一两句摘要"
lang: zh-CN
tags: [scaling, pretraining]
selected: false
math: false
---

正文从这里开始。
```

- `selected: true` 会将文章同时列入 Selected Notes 和 All Posts。首页自动列出最新 5 篇。
- `lang` 可用 `zh-CN` 或 `en`。不写摘要时，目录会截取首段。阅读时间根据中英文长度估算。
- 文章中的 Markdown 表格自动使用三线表样式。需要分组表头时可用 HTML，参考两版文章共用的 `_includes/linear-attention-replay.liquid`。
- 双语文章的英文原文放在 `_posts/YYYY-MM-DD-slug.md`，中文译文放在 `_translations/slug.md`。两份文件使用相同的 `translation_key: slug` 和 `date`，分别设置 `lang: en` 和 `lang: zh-CN`。列表只收录英文原文，并提供中文入口。
- 阅读数按文章统计。双语版使用英文原文的路径和标题上报到 GoatCounter，保留原有中文路径的历史计数。请保持 GoatCounter 的会话去重和公开计数功能开启。页脚显示全站访问次数。
- 页面可见时，文章阅读量和全站访问量每 10 分钟刷新一次。所有访客在同一时段共用一个查询结束日期，日期取未来值以涵盖全部历史记录。刷新只读取计数，不上报访问。实际更新速度仍取决于 GoatCounter 的缓存策略。
- `math: true` 会按需从 CDN 加载 MathJax。行内公式用 `$$x^2$$`，块级公式单独成段。首次排版公式需要联网。
- 将未准备公开的草稿放在仓库外。按分支根目录发布时，Markdown 源文件也可能公开。
- 保存后运行 `./bin/build`。博客无文章时只显示空页，首页自动隐藏 Latest Posts。

## 构建与检查

使用 Ruby、Bundler 和 Node.js。首次运行时，可用下列命令将依赖装在项目内。

```sh
bundle config set --local path vendor/bundle
bundle install
```

修改内容后，运行以下命令生成页面并检查链接、署名与页面结构。

```sh
./bin/build
node tests/parser.test.js
node tests/verify.mjs
node tests/blog.test.mjs
node tests/visits.test.mjs
```

开发时可以用 `bundle exec jekyll serve` 预览。修改 `_config.yml` 后需重启。
博客测试会在临时目录构建空站和包含中英文测试文章的站点。
根目录的 `index.html` 和 `blog/` 是构建产物，请从源文件修改，再运行 `./bin/build` 同步。

## 发布方式

仓库根目录保留 `.nojekyll`，支持按静态文件发布。发布时需包含更新后的
`index.html`、`blog/` 和 `assets/`。删除或改名文章时，检查 `blog/` 中是否仍有旧的导出文件。如只需构建产物，可使用 `_site/`，该目录不含旧版动画脚本。
