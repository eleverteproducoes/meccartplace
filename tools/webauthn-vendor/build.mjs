import { build } from 'esbuild';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const cwd = dirname(fileURLToPath(import.meta.url));
const result = await build({
  absWorkingDir: cwd, entryPoints: ['entry.mjs'],
  bundle: true, minify: true, platform: 'browser', format: 'esm',
  conditions: ['workerd'], metafile:true, outfile: '../../lib/vendor/webauthn.mjs',
});
const included = new Set();
for (const input of Object.keys(result.metafile.inputs)) {
  const root = input.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//)?.[1];
  if (root) included.add(root);
}
const notices = [];
for (const root of [...included].sort()) {
  const dir = resolve(cwd,root);
  const pkg = JSON.parse(await readFile(resolve(dir,'package.json'),'utf8'));
  const licenses = (await readdir(dir)).filter(file=>/^(licen[cs]e|notice)(\.|$)/i.test(file)).sort();
  if (!licenses.length) throw new Error('Missing upstream license for '+pkg.name);
  notices.push(pkg.name+'@'+pkg.version+'\n'+(await Promise.all(licenses.map(file=>readFile(resolve(dir,file),'utf8')))).join('\n\n'));
}
await writeFile(resolve(cwd,'../../lib/vendor/webauthn.LICENSE.txt'),notices.join('\n\n---\n\n')+'\n');
