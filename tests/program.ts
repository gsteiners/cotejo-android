import { join } from 'node:path';

/** `window.ts`, to be run in the page. */
export async function program() {
  const { outputs, success, logs } = await Bun.build({ entrypoints: [join(import.meta.dir, 'window.ts')], target: 'browser', format: 'iife', define: { 'process.env.NODE_ENV': '"production"' } });
  if (!success) throw new Error(logs.join('\n'));
  return `${await outputs[0].text()}; undefined`;
}
