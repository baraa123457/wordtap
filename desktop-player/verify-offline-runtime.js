'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { Arch } = require('builder-util');

module.exports = async function verifyOfflineRuntime(context) {
  const name = process.platform === 'win32' ? 'wordtap-offline.exe' : 'wordtap-offline';
  const runtime = path.join(__dirname, 'offline-runtime-dist', 'wordtap-offline', name);
  if (!fs.existsSync(runtime)) {
    throw new Error('Offline translation runtime missing. Run npm run prepare-offline (Python 3.11) on the target OS and architecture before packaging.');
  }
  if (Arch[context.arch] !== process.arch ||
      context.electronPlatformName !== process.platform) {
    throw new Error(
      `Offline runtime architecture mismatch: runtime ${process.platform}/${process.arch}, target ${context.electronPlatformName}/${Arch[context.arch]}. Build each architecture on its native runner.`
    );
  }
};
