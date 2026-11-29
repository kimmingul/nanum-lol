import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { packager } from '@electron/packager';
import { flipFuses, FuseVersion, FuseV1Options } from '@electron/fuses';

const { nativePath } = (await import('../src/native-integrity.cjs')).default;
const [output] = await packager({
  dir: '.', name: 'NanumLoL', platform: 'win32', arch: 'x64', out: 'dist', overwrite: true,
  icon: 'src/nanum-lol.ico',
  ignore: [/^\/(?:test|dist|docs|server|scripts|\.github)(?:\/|$)/, /(?:^|\/)\.env(?:\..*)?$/, /(?:^|\/)backend(?:\.json|-token)$/],
  asar: { unpack: '**/*.node' },
  beforeAsar: [async ({ buildPath }) => {
    const digest = createHash('sha256').update(await readFile(join(buildPath, nativePath))).digest('hex');
    await writeFile(join(buildPath, 'src', 'native-integrity.json'), JSON.stringify({ koffi: digest }));
  }],
});
await flipFuses(join(output, 'NanumLoL.exe'), {
  version: FuseVersion.V1,
  [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
  [FuseV1Options.OnlyLoadAppFromAsar]: true,
  [FuseV1Options.RunAsNode]: false,
  [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
  [FuseV1Options.EnableNodeCliInspectArguments]: false,
});
console.log(`Hardened Windows package: ${output}`);
