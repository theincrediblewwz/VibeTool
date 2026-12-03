import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

export function applicationHome() {
  const home = homedir();
  const base = process.platform === 'darwin' ? join(home, 'Library', 'Application Support')
    : process.platform === 'win32' ? process.env.APPDATA || join(home, 'AppData', 'Roaming')
      : process.env.XDG_CONFIG_HOME || join(home, '.config');
  return resolve(process.env.VIBETOOL_HOME || join(base, 'VibeTool'));
}

export function desktopOrigin() {
  try {
    const { origin, pid } = JSON.parse(readFileSync(join(applicationHome(), 'runtime.json'), 'utf8'));
    if (!Number.isSafeInteger(pid) || pid < 1) return null;
    const url = new URL(origin);
    if (url.origin !== origin || url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port) return null;
    process.kill(pid, 0);
    return origin;
  } catch { return null; }
}
