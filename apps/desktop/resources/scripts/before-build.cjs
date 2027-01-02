'use strict';

/**
 * electron-builder beforeBuild hook:
 * Returning false explicitly tells electron-builder that:
 * 1) Native prebuilt N-API addons (better-sqlite3-multiple-ciphers, argon2) require no local node-gyp / VS Build Tools rebuild.
 * 2) All pure-JS dependencies are bundled into out/main/index.js & out/renderer/, and the minimal native runtime addons
 *    are staged cleanly into resources/node_modules by resources/scripts/after-pack.cjs.
 */
module.exports = async function beforeBuild() {
  return false;
};
