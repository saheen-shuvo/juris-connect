import fs from 'fs';
import path from 'path';

const utilsPath = path.resolve(process.cwd(), 'node_modules/jwks-rsa/src/utils.js');
if (fs.existsSync(utilsPath)) {
  let content = fs.readFileSync(utilsPath, 'utf8');
  if (!content.includes('getJose')) {
    content = content.replace(
      "const jose = require('jose');",
      `let _jose = null;
async function getJose() {
  if (!_jose) {
    _jose = await import('jose');
  }
  return _jose;
}`
    );
    content = content.replace(
      /await jose\.importJWK/g,
      'await (await getJose()).importJWK'
    );
    content = content.replace(
      /await jose\.exportSPKI/g,
      'await (await getJose()).exportSPKI'
    );
    fs.writeFileSync(utilsPath, content, 'utf8');
    console.log('[PatchJwks] Successfully patched jwks-rsa/src/utils.js for ESM jose compatibility.');
  }
}
