# Yizhou Lu · Academic homepage

这个分支使用 Jekyll 生成单页学术主页。首页布局和动态列表改编自
[Jiaxuan Zou 的定制版](https://github.com/JiaxuanZou0714/jiaxuanzou0714.github.io/tree/master)，
基于 [al-folio](https://github.com/alshedivat/al-folio)。许可见 [LICENSE.al-folio](LICENSE.al-folio)。
原项目许可见 [LICENSE.md](LICENSE.md)。

## 预览

直接打开根目录的 `index.html`，或在 macOS 双击 `preview.command`。
正文、导航和历史动态都可以离线使用。访客统计只在生产域名加载。

## 修改内容

| 文件 | 内容 |
| --- | --- |
| `content.md` | 个人简介、研究兴趣、照片与动态展示条数 |
| `_config.yml` | 网站地址、个人链接、可选 CV、GoatCounter |
| `_data/news.yml` | 按时间从新到旧添加动态，支持 Markdown 链接 |
| `_data/publications.yml` | 论文标题、作者、会议和链接。作者名后的星号表示共同贡献 |
| `_data/experience.yml` | 机构、时间、研究内容与导师 |
| `_includes/background.md` | 教育、奖项、教学、服务和联系信息 |
| `_layouts/about.liquid`、`assets/css/site.css` | 首页结构与排版 |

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
```

开发时可以用 `bundle exec jekyll serve` 预览。修改 `_config.yml` 后需重启。
根目录的 `index.html` 是构建产物，请从源文件修改，再运行 `./bin/build` 同步。

## 发布方式

仓库根目录保留 `.nojekyll`，支持按静态文件发布。发布时需包含更新后的
`index.html` 和 `assets/`。如只需构建产物，可使用 `_site/`，该目录不含旧版动画脚本。
