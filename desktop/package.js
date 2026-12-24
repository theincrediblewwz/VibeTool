import { cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { packager } from '@electron/packager';

const root = fileURLToPath(new URL('../', import.meta.url));
const { values } = parseArgs({ options: {
  platform: { type: 'string', default: process.platform },
  arch: { type: 'string', default: process.arch },
} });
const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
if (values.platform === 'win32') {
  const directory = 'VibeTool-win32-' + values.arch;
  const stable = join(root, 'release', directory);
  const active = await realpath(stable).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (active && active.toLowerCase() === join(root, 'release', manifest.version, directory).toLowerCase()) {
    throw new Error('这个版本正在通过共用目录提供服务。请先升版本号，保留现有桌面包。');
  }
}
const staging = await mkdtemp(join(tmpdir(), 'vibetool-desktop-'));

try {
  await Promise.all(['dist', 'server', 'bin'].map((directory) =>
    cp(join(root, directory), join(staging, directory), { recursive: true })));
  await cp(join(root, 'node_modules/mediabunny/LICENSE'), join(staging, 'Mediabunny-LICENSE.txt'));
  await Promise.all(['@fontsource-variable/inter', 'react', 'react-dom', 'scheduler', 'lucide-react'].map(name =>
    cp(join(root, 'node_modules', name, 'LICENSE'), join(staging, 'licenses', name.split('/').at(-1) + '.txt'))));
  await mkdir(join(staging, 'desktop'));
  const desktopFiles = ['main.js', 'preload.cjs', 'preview.js', 'icon.png', 'feedback.js', 'codex.js', 'draft.cjs', 'draft.html'];
  if (values.platform === 'win32') desktopFiles.push('icon.ico');
  await Promise.all(desktopFiles.map((file) =>
    cp(join(root, 'desktop', file), join(staging, 'desktop', file))));
  await writeFile(join(staging, 'package.json'), JSON.stringify({
    name: manifest.name, productName: manifest.productName, version: manifest.version, type: manifest.type, main: manifest.main,
  }, null, 2));

  const iconExtension = { darwin: 'icns', win32: 'ico' }[values.platform];
  const outputs = await packager({
    dir: staging,
    out: join(root, 'release', values.platform === 'win32' ? manifest.version : ''),
    name: 'VibeTool',
    appBundleId: 'dev.vibetool.desktop',
    appCategoryType: 'public.app-category.developer-tools',
    appVersion: manifest.version,
    executableName: 'VibeTool',
    platform: values.platform,
    arch: values.arch,
    electronVersion: manifest.devDependencies.electron,
    electronZipDir: process.env.VIBETOOL_ELECTRON_ZIPS ? resolve(process.env.VIBETOOL_ELECTRON_ZIPS) : undefined,
    icon: iconExtension ? join(root, 'desktop', 'icon.' + iconExtension) : undefined,
    ...(values.platform === 'win32' ? { win32metadata: { CompanyName: manifest.productName } } : {}),
    asar: false,
    prune: false,
    overwrite: true,
  });
  if (values.platform === 'win32') {
    await Promise.all(outputs.map((path) =>
      cp(join(root, 'desktop', 'vibetool.cmd'), join(path, 'vibetool.cmd'))));
  } else if (values.platform === 'darwin') {
    await Promise.all(outputs.map(path =>
      cp(join(root, 'desktop', 'vibetool'), join(path, 'VibeTool.app/Contents/Resources/vibetool'))));
  }
  outputs.forEach((path) => console.log(path));
} finally { await rm(staging, { recursive: true, force: true }); }
