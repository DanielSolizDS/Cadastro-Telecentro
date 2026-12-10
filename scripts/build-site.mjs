import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const mimeTypes = new Map([
  ['html', 'text/html; charset=utf-8'],
  ['js', 'application/javascript; charset=utf-8'],
  ['css', 'text/css; charset=utf-8'],
  ['png', 'image/png'],
]);

const files = ['index.html', ...(await readdir('dist/assets')).map((file) => 'assets/' + file)];
const assets = Object.fromEntries(await Promise.all(files.map(async (file) => {
  const extension = file.split('.').at(-1);
  const contentType = mimeTypes.get(extension) || 'application/octet-stream';
  const base64 = await readFile('dist/' + file, 'base64');
  return ['/' + file, { contentType, base64 }];
})));

await build({
  entryPoints: ['server/worker.ts'],
  outfile: 'dist/server/index.js',
  bundle: true,
  format: 'esm',
  minify: true,
  platform: 'node',
  target: 'es2022',
  external: ['cloudflare:node'],
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire('file:///index.js');" },
  plugins: [{
    name: 'telecentro-compiled-assets',
    setup(plugin) {
      plugin.onResolve({ filter: /^virtual:telecentro-assets$/ }, ({ path }) => ({
        path,
        namespace: 'telecentro',
      }));
      plugin.onLoad({ filter: /.*/, namespace: 'telecentro' }, () => ({
        contents: 'export default ' + JSON.stringify(assets),
        loader: 'js',
      }));
    },
  }],
});

await mkdir('dist/.openai', { recursive: true });
await writeFile('dist/.openai/hosting.json', await readFile('.openai/hosting.json'));
