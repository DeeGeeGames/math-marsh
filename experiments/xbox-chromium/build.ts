import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import tailwind from 'bun-plugin-tailwind';

const root = resolve(import.meta.dir, '../..');
const output = resolve(import.meta.dir, 'artifacts/web');
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

// Reuse the actual entrypoint/assets without running the shipping PWA, Steam,
// analytics or dist-directory pipeline. No production source edits required.
const game = await Bun.build({
	entrypoints: [resolve(root, 'index.html')],
	outdir: output,
	publicPath: './',
	minify: true,
	plugins: [tailwind],
});
if (!game.success) throw new AggregateError(game.logs, 'Experimental game bundle failed');
const bridge = await Bun.build({
	entrypoints: [resolve(import.meta.dir, 'web/bootstrap.ts')],
	outdir: output,
	naming: 'native-bridge.js',
	format: 'iife',
	target: 'browser',
	minify: true,
});
if (!bridge.success) throw new AggregateError(bridge.logs, 'Native bridge bundle failed');
const htmlPath = resolve(output, 'index.html');
const html = await readFile(htmlPath, 'utf8');
await writeFile(htmlPath, html.replace('<head>', '<head>\n<script src="./native-bridge.js"></script>'));
await copyFile(resolve(root, 'src/assets/fonts/LilitaOne-OFL.txt'), resolve(output, 'LilitaOne-OFL.txt'));
const revision = Bun.spawnSync(['git', 'rev-parse', 'HEAD'], { cwd: root });
const status = Bun.spawnSync(['git', 'status', '--porcelain'], { cwd: root });
const files = (await Array.fromAsync(new Bun.Glob('**/*').scan({ cwd: output, onlyFiles: true }))).sort();
const entries = await Promise.all(files.map(async function (file) {
	const contents = await readFile(resolve(output, file));
	return { file, bytes: contents.length, sha256: createHash('sha256').update(contents).digest('hex') };
}));
await writeFile(resolve(output, 'bundle-info.json'), JSON.stringify({
	purpose: 'Windows desktop MonoGame/Chromium experiment; not an Xbox executable',
	sourceRevision: revision.exitCode === 0 ? revision.stdout.toString().trim() : null,
	sourceDirty: status.exitCode === 0 ? status.stdout.toString().trim().length > 0 : null,
	files: entries,
}, null, 2));
console.log(`Experimental web bundle: ${output} (${entries.length} files)`);
