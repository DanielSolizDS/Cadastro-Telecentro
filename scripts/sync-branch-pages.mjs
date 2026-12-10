import { cp, readFile, rm, writeFile } from 'node:fs/promises';

const html = await readFile('dist/index.html', 'utf8');
const entry = html.match(/<script type="module"[^>]*\bsrc="([^"]+)"/)?.[1];
const style = html.match(/<link rel="stylesheet"[^>]*\bhref="([^"]+)"/)?.[1];
if (!entry?.startsWith('/Cadastro-Telecentro/assets/') || !style?.startsWith('/Cadastro-Telecentro/assets/')) {
  throw new Error('Compile primeiro com GITHUB_PAGES=true npm run build.');
}

const script = [
  '// Gerado por scripts/sync-branch-pages.mjs.',
  "const style = document.createElement('link');",
  "style.rel = 'stylesheet';",
  'style.href = ' + JSON.stringify(style) + ';',
  'document.head.append(style);',
  'await import(' + JSON.stringify(entry) + ');',
  '',
].join('\n');
await rm('assets', { recursive: true, force: true });
await cp('dist/assets', 'assets', { recursive: true });
await writeFile('pages-entry.js', script);
