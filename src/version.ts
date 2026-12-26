import { createRequire } from 'node:module';

declare const __PKG_VERSION__: string | undefined;

function readPackageVersion(): string {
  if (typeof __PKG_VERSION__ === 'string' && __PKG_VERSION__.length > 0) {
    return __PKG_VERSION__;
  }
  const require = createRequire(import.meta.url);
  const pkg = require('../package.json') as { version: string };
  return pkg.version;
}

export const SERVER_NAME = 'ghost-cms-mcp';
export const SERVER_VERSION: string = readPackageVersion();
