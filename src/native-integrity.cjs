const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const nativePath = 'node_modules/@koromix/koffi-win32-x64/win32_x64/koffi.node';

function verifyPackagedNative(resources) {
  const { koffi } = require('./native-integrity.json');
  const actual = createHash('sha256').update(readFileSync(join(resources, 'app.asar.unpacked', nativePath))).digest('hex');
  if (actual !== koffi) throw new Error('Nanum LoL native integrity check failed; reinstall from the signed installer');
}

module.exports = { nativePath, verifyPackagedNative };
