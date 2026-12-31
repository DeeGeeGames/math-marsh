import { cp, mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import './build';

const output = resolve(import.meta.dir, 'artifacts/windows-x64');
await rm(output, { recursive: true, force: true });
const publish = Bun.spawn([
	Bun.env.MATH_MARSH_DOTNET ?? 'dotnet', 'publish',
	resolve(import.meta.dir, 'host/MathMarsh.ChromiumProbe.csproj'),
	'-c', 'Release', '-r', 'win-x64', '--self-contained', 'true',
	'-p:RestoreLockedMode=true', '-p:PublishSingleFile=false', '-p:PublishTrimmed=false',
	'-o', output,
], { stdout: 'inherit', stderr: 'inherit' });
if (await publish.exited !== 0) throw new Error('Windows desktop host publish failed');
await cp(resolve(import.meta.dir, 'artifacts/web'), resolve(output, 'web'), { recursive: true });
await cp(resolve(import.meta.dir, 'README.md'), resolve(output, 'EXPERIMENT.md'));

// Preserve the restored packages' license/notice files and dependency metadata
// alongside the private experiment, rather than shipping only their binaries.
const record = function (value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null;
};
const assets: unknown = JSON.parse(await readFile(resolve(import.meta.dir, 'host/obj/project.assets.json'), 'utf8'));
if (!record(assets) || !record(assets.packageFolders) || !record(assets.libraries)) {
	throw new Error('Cannot read restored dependency metadata');
}
const packagePaths = Object.values(assets.libraries).flatMap(library =>
	record(library) && library.type === 'package' && typeof library.path === 'string' ? [library.path] : []);
const runtime: unknown = JSON.parse(await readFile(resolve(output, 'MathMarsh.ChromiumProbe.runtimeconfig.json'), 'utf8'));
if (record(runtime) && record(runtime.runtimeOptions) && Array.isArray(runtime.runtimeOptions.includedFrameworks)) {
	for (const framework of runtime.runtimeOptions.includedFrameworks) {
		if (record(framework) && typeof framework.name === 'string' && typeof framework.version === 'string') {
			packagePaths.push(`${framework.name.toLowerCase()}.runtime.win-x64/${framework.version}`);
		}
	}
}
for (const path of new Set(packagePaths)) {
	if (!/^[a-z0-9_.-]+\/[a-z0-9_.+-]+$/i.test(path)) throw new Error(`Unexpected package path: ${path}`);
	for (const folder of Object.keys(assets.packageFolders)) {
		const source = resolve(folder, path);
		const files = await readdir(source).catch(() => []);
		const notices = files.filter(file => /license|notice|credits|\.nuspec$/i.test(file));
		if (notices.length === 0) continue;
		const destination = resolve(output, 'licenses', path);
		await mkdir(destination, { recursive: true });
		for (const file of notices) await cp(resolve(source, file), resolve(destination, file));
		break;
	}
}
await cp(resolve(import.meta.dir, 'host/packages.lock.json'), resolve(output, 'packages.lock.json'));
console.log(`Windows desktop experiment (not an Xbox package): ${output}`);
