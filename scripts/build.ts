import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import tailwind from 'bun-plugin-tailwind';
import { analyticsTagForBuild } from './analyticsTag';

const projectRoot = resolve(import.meta.dir, '..');
const distRoot = resolve(projectRoot, 'dist');
const basePath = Bun.env.BASE_PATH ?? '/math-marsh/';
const pwaFiles = ['math-marsh-pwa-192.png', 'math-marsh-pwa-512.png'] as const;
// Gameplay screenshots from Math Marsh's Steam store gallery (app 4927380).
const pwaScreenshots = [
  { file: 'multiplication.jpg', label: 'Practice multiplication while avoiding pond creatures' },
  { file: 'cooperative-addition.jpg', label: 'Solve addition equations together in cooperative play' },
  { file: 'subtraction.jpg', label: 'Practice subtraction in a moonlit pond' },
] as const;

function withBasePath(path: string): string {
  return `${basePath.replace(/\/?$/, '/')}${path.replace(/^\//, '')}`;
}

async function build(): Promise<void> {
  await rm(distRoot, { recursive: true, force: true });
  await mkdir(distRoot, { recursive: true });

  let sourceRevision: string | null = null;
  try {
    const revision = Bun.spawnSync(['git', 'rev-parse', 'HEAD'], { cwd: projectRoot });
    if (revision.exitCode === 0) sourceRevision = revision.stdout.toString().trim();
  } catch { /* Builds from a source archive may not have Git installed. */ }
  await writeFile(resolve(distRoot, 'build-info.json'), JSON.stringify({ sourceRevision }));

  const result = await Bun.build({
    entrypoints: [resolve(projectRoot, 'index.html')],
    outdir: distRoot,
    minify: true,
    sourcemap: 'external',
    publicPath: withBasePath('/'),
    plugins: [tailwind],
  });

  if (!result.success) throw new Error('Browser bundle failed');

  await copyFile(
    resolve(projectRoot, 'src/assets/fonts/LilitaOne-OFL.txt'),
    resolve(distRoot, 'LilitaOne-OFL.txt'),
  );

  await Promise.all(pwaFiles.map(file => copyFile(
    resolve(projectRoot, 'src/assets/icons', file),
    resolve(distRoot, file),
  )));
  await mkdir(resolve(distRoot, 'screenshots'), { recursive: true });
  await Promise.all(pwaScreenshots.map(({ file }) => copyFile(
    resolve(projectRoot, 'src/assets/screenshots', file),
    resolve(distRoot, 'screenshots', file),
  )));

  const manifest = {
    id: withBasePath('/'),
    name: 'Math Marsh',
    short_name: 'Math Marsh',
    description: 'An arithmetic game set in a lively pond.',
    start_url: withBasePath('/'),
    scope: withBasePath('/'),
    display: 'fullscreen',
    background_color: '#07170f',
    theme_color: '#1f8395',
    icons: [192, 512].map(size => ({
      src: withBasePath(`/math-marsh-pwa-${size}.png`),
      sizes: `${size}x${size}`,
      type: 'image/png',
      purpose: 'any',
    })),
    screenshots: pwaScreenshots.map(({ file, label }) => ({
      src: withBasePath(`/screenshots/${file}`),
      sizes: '1920x1080',
      type: 'image/jpeg',
      form_factor: 'wide',
      label,
    })),
  };
  await writeFile(resolve(distRoot, 'manifest.webmanifest'), JSON.stringify(manifest));

  const htmlPath = resolve(distRoot, 'index.html');
  const html = await readFile(htmlPath, 'utf8');
  const pwaHead = `<link rel="manifest" href="${withBasePath('/manifest.webmanifest')}">`;
  const registration = `<script>if ('serviceWorker' in navigator && location.protocol !== 'file:') { window.addEventListener('load', () => { navigator.serviceWorker.register('${withBasePath('/sw.js')}').catch(console.error); }); }</script>`;
  const analytics = analyticsTagForBuild(basePath, Bun.env.GA_MEASUREMENT_ID);
  await writeFile(htmlPath, html.replace('</head>', `${pwaHead}${analytics}${registration}</head>`));

  const files = (await Array.fromAsync(new Bun.Glob('**/*').scan({ cwd: distRoot, onlyFiles: true })))
    .filter(file => !file.endsWith('.map') && file !== 'sw.js')
    .sort();
  const workerTemplate = await readFile(resolve(projectRoot, 'scripts/pwa-worker.js'), 'utf8');
  const fileHashes = await Promise.all(files.map(async file => [
    file,
    createHash('sha256').update(await readFile(resolve(distRoot, file))).digest('hex'),
  ]));
  const version = createHash('sha256')
    .update(JSON.stringify(fileHashes))
    .update(workerTemplate)
    .digest('hex')
    .slice(0, 16);
  await writeFile(resolve(distRoot, 'sw.js'), workerTemplate
    .replace('__CACHE_VERSION__', version)
    .replace('__PRECACHE_FILES__', JSON.stringify(files)));
}

await build();
