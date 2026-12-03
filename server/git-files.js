import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';

export function ignoreVibeToolFiles(repository) {
  const git = (...args) => spawnSync('git', ['-C', repository, ...args], { encoding: 'utf8', windowsHide: true });
  const exclude = git('rev-parse', '--path-format=absolute', '--git-path', 'info/exclude');
  if (exclude.status !== 0) return;
  const patterns = [
    ['.vibetool/project.sqlite', '.vibetool/'],
    ['.vibetool.json', '.vibetool.json'],
  ].filter(([path]) => git('check-ignore', '--no-index', '-q', '--', path).status === 1)
    .map(([, pattern]) => pattern);
  if (!patterns.length) return;
  const path = exclude.stdout.trimEnd();
  try {
    const previous = existsSync(path) ? readFileSync(path, 'utf8') : '';
    mkdirSync(dirname(path), { recursive: true });
    appendFileSync(path, (previous && !previous.endsWith('\n') ? '\n' : '') + patterns.join('\n') + '\n');
  } catch (error) {
    if (!['EACCES', 'EPERM', 'EROFS'].includes(error.code)) throw error;
  }
}
