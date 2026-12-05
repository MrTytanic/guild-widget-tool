# Guild Widget Tool

[Open Guild Widget Tool](https://widgets.tytanic.dev/) to customize and export live Discord server widgets. This is an unofficial project and is not affiliated with Discord.

## Usage

1. In Discord, open **Server Settings → Widget**, enable the widget, and optionally select an invite channel for the join button.
2. Enter the guild ID or public widget API URL and select **Load server**.
3. Customize the preview, then copy **Compact** (the default) or **Readable** embed code into a page that allows inline scripts.

The editor supports colors, dimensions, typography, visibility toggles, and custom images. When Discord supplies invite metadata, the widget can resolve the server icon and banner. A manual **Invite URL override** can supply a public invite if the server widget has no instant invite. **Logo URL** and **Banner URL** override automatic images.

## Privacy and embedding limits

The static editor has no backend, account system, or analytics. Editor preferences are saved in your browser. The editor and embedded widgets contact Discord directly. Custom HTTPS images also cause browsers to contact the image hosts you choose.

Both export formats run independently of the editor and use a shadow root for style isolation. Multiple embeds can share a page. They fetch on load and refresh every five minutes while visible, waiting longer when rate-limited. If a refresh fails, an embed keeps the last successful data. Discord determines which members and channels are public. The online total comes from Discord's presence count, and invite metadata may be unavailable.

The host site must allow connections to `https://discord.com` and images from the configured HTTPS origins. On a site with a nonce-based Content Security Policy, put the site's per-response nonce on the snippet's script tag and authorize it in both `script-src` and `style-src`. The widget copies the nonce to its shadow stylesheet. A script hash alone does not authorize the stylesheet.

## Development

Use Node.js 24 and install the locked dependencies.

```sh
npm ci
npm run dev
npm run lint
npm run typecheck
npm run test:security
npm run build
```

Use `npm run preview` to serve the production build at the root of the local HTTP server. Open the URL printed by Vite. Opening `dist/index.html` directly via `file:///` cannot load the application’s root-relative assets and JavaScript modules.

## Deployment

In the [repository’s Pages settings](https://github.com/MrTytanic/guild-widget-tool/settings/pages), select **GitHub Actions** as the publishing source and set **Custom domain** to `widgets.tytanic.dev`. The **Deploy GitHub Pages** workflow runs on pushes to `main` and supports manual dispatch from `main`. It installs locked dependencies, runs lint and typecheck, builds the app, runs security tests, and publishes only `dist/`. The production editor uses a meta Content Security Policy. Policies such as `frame-ancestors` require an HTTP response header and cannot be set through that meta tag.

[Contributing](CONTRIBUTING.md) · [Security policy](SECURITY.md) · [MIT license](LICENSE)
