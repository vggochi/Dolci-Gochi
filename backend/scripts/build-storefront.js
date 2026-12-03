import { copyFile, cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { storefrontFonts } from '../src/storefront-fonts.js';

const require = createRequire(import.meta.url);
const source = new URL('../public/', import.meta.url);
const output = new URL('../dist-storefront/', import.meta.url);
const api = new URL(process.env.STOREFRONT_API_URL || 'https://dolci-gochi.onrender.com');
const localApi = api.protocol === 'http:' && api.hostname === '127.0.0.1';
if (api.href !== api.origin + '/' || (api.protocol !== 'https:' && !localApi)) {
  throw Error('STOREFRONT_API_URL precisa ser uma origem HTTPS sem caminho nem credenciais.');
}

async function getPublicData(path) {
  const response = await fetch(new URL(path, api), {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(90000)
  });
  if (!response.ok) throw Error('Falha ao preparar a vitrine: ' + path + ' (HTTP ' + response.status + ').');
  return response.json();
}

const [products, theme] = await Promise.all([getPublicData('/api/produtos'), getPublicData('/api/tema')]);
if (!Array.isArray(products) || typeof theme.natal !== 'boolean') throw Error('A API retornou dados inválidos.');
const data = JSON.stringify({ apiOrigin: api.origin, catalog: products, natal: theme.natal }).replaceAll('<', '\\u003c');
const html = (await readFile(new URL('index.html', source), 'utf8'))
  .replace('</head>', () => '  <script type="application/json" id="storefront-data">' + data + '</script>\n</head>');
const assets = (await readdir(source)).filter(name => /^storefront.*\.(js|css)$/.test(name));
await rm(output, { recursive: true, force: true });
await mkdir(new URL('fontes/', output), { recursive: true });
await Promise.all([
  ...assets.map(name => copyFile(new URL(name, source), new URL(name, output))),
  ...Object.entries(storefrontFonts).map(([name, module]) => copyFile(require.resolve(module), new URL('fontes/' + name, output))),
  cp(new URL('vitrine/', source), new URL('vitrine/', output), { recursive: true }),
  copyFile(new URL('vitrine/marca.png', source), new URL('marca.png', output)),
  writeFile(new URL('index.html', output), html)
]);
console.log('Vitrine estática preparada com ' + products.length + ' produtos.');
