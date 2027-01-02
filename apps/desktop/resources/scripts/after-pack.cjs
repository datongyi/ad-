'use strict';

const fs = require('node:fs');
const path = require('node:path');

/**
 * electron-builder afterPack hook:
 * Copies ONLY the minimal prebuilt native N-API addons and their tiny runtime helpers
 * into `<appOutDir>/resources/node_modules/` so Electron resolves them directly from disk
 * (outside app.asar) with zero pnpm symlink breakage.
 */
module.exports = async function afterPack(context) {
  const desktopDir = path.resolve(__dirname, '..', '..');
  const workspaceRoot = path.resolve(desktopDir, '..', '..');
  const destNodeModules = path.join(context.appOutDir, 'resources', 'node_modules');
  fs.mkdirSync(destNodeModules, { recursive: true });

  const searchBasePaths = [
    desktopDir,
    path.join(workspaceRoot, 'packages', 'crypto'),
    path.join(workspaceRoot, 'packages', 'db'),
    workspaceRoot,
  ];

  function resolvePkgDir(pkgName, extraSearchPaths = []) {
    const pkgJsonPath = require.resolve(`${pkgName}/package.json`, {
      paths: [...extraSearchPaths, ...searchBasePaths],
    });
    return fs.realpathSync(path.dirname(pkgJsonPath));
  }

  function copyPkg(pkgName, srcDir) {
    const targetDir = path.join(destNodeModules, ...pkgName.split('/'));
    fs.mkdirSync(path.dirname(targetDir), { recursive: true });
    fs.rmSync(targetDir, { recursive: true, force: true });
    fs.cpSync(srcDir, targetDir, {
      recursive: true,
      dereference: true,
      filter: (src) => {
        const base = path.basename(src);
        if (base === '.git' || base === 'test' || base === 'tests' || base === 'docs') {
          return false;
        }
        // Keep only win32-x64 prebuilds for Windows x64 target to stay lean
        if (
          context.electronPlatformName === 'win32' &&
          src.includes(`${path.sep}prebuilds${path.sep}`) &&
          !src.includes(`${path.sep}prebuilds${path.sep}win32-x64`)
        ) {
          return false;
        }
        return true;
      },
    });
    return targetDir;
  }

  const sqliteDir = resolvePkgDir('better-sqlite3-multiple-ciphers');
  const argon2Dir = resolvePkgDir('argon2');
  const phcFormatDir = resolvePkgDir('@phc/format', [argon2Dir]);
  const nodeGypBuildDir = resolvePkgDir('node-gyp-build', [argon2Dir]);

  copyPkg('better-sqlite3-multiple-ciphers', sqliteDir);
  copyPkg('argon2', argon2Dir);
  copyPkg('@phc/format', phcFormatDir);
  copyPkg('node-gyp-build', nodeGypBuildDir);

  // Verify native .node binaries exist in unpacked output
  const sqlitePrebuild = path.join(
    destNodeModules,
    'better-sqlite3-multiple-ciphers',
    'prebuilds',
    'win32-x64.node',
  );
  const sqliteRelease = path.join(
    destNodeModules,
    'better-sqlite3-multiple-ciphers',
    'build',
    'Release',
    'better_sqlite3.node',
  );
  if (!fs.existsSync(sqlitePrebuild) && !fs.existsSync(sqliteRelease)) {
    throw new Error(`[afterPack] Missing better-sqlite3-multiple-ciphers native binary`);
  }
  const argon2PrebuildDir = path.join(destNodeModules, 'argon2', 'prebuilds', 'win32-x64');
  const argon2NodeFiles = fs.existsSync(argon2PrebuildDir)
    ? fs.readdirSync(argon2PrebuildDir).filter((f) => f.endsWith('.node'))
    : [];
  if (argon2NodeFiles.length === 0) {
    throw new Error(`[afterPack] Missing argon2 .node binary under: ${argon2PrebuildDir}`);
  }
  console.log('[afterPack] Staged & verified native addons into', destNodeModules, {
    argon2: argon2NodeFiles,
  });
};
