import { createRequire } from 'module';

/** The version in package.json, which is one folder up from here and from the built files */
export const { version } = createRequire(import.meta.url)('../package.json') as { version: string };
