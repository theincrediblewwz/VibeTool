// Run through each .lnk with Electron in Node mode. No second UI or project is opened.
const { realpathSync, readFileSync, writeFileSync } = require('node:fs');
const { dirname, join } = require('node:path');
const executable = realpathSync.native(process.execPath);
const { productName, version } = JSON.parse(readFileSync(join(dirname(executable), 'resources/app/package.json')));
writeFileSync(process.env.VIBETOOL_ENTRY_RESULT, JSON.stringify({ executable, productName, version }), { flag: 'wx' });
