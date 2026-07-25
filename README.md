# diff collaboration

A Vue application for comparing two drafts, resolving each change, and producing
one polished final document. The finished draft can be copied or exported as TXT
and Markdown.

## Features

- Direct draft input and TXT, Markdown, or TEX file import
- Entire-document and sentence-level comparison
- Per-change options to use A, use B, use both, or edit
- Side-by-side and unified diff views
- Editable merged draft with local browser autosave
- TXT and Markdown downloads
- Responsive mobile layout

Every comparison happens locally in the browser. Draft content is never sent to
an external server.

## Local development

```bash
npm install
npm run dev
```

Create a production build with `npm run build`.

## GitHub Pages deployment

The repository includes `.github/workflows/deploy.yml`.

1. Push the project to the repository's `main` branch.
2. In **Settings → Pages → Build and deployment**, select **GitHub Actions**
   as the source.
3. Every subsequent push to `main` builds and deploys the site automatically.
