// Opt-in per checkout. A normal Moreganize clone has no LearnHarness dependency.
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const config = new URL('../.drawing-companion.local.json', import.meta.url);
if (existsSync(config)) {
  const { plugin, pluginsDirectory } = JSON.parse(readFileSync(config, 'utf8'));
  const engine = realpathSync(new URL('../src/drawing', import.meta.url));
  if (realpathSync(join(plugin,'node_modules/@moreganize/drawing')) !== engine ||
      JSON.parse(readFileSync(join(plugin,'manifest.json'),'utf8')).id !== 'ipad-drawing') {
    throw Error('The iPad Drawing plugin is not linked to this Moreganize checkout.');
  }
  const run = (...args) => execFileSync(process.execPath, args, {cwd:plugin, stdio:'inherit'});
  run('scripts/build.mjs');
  // Do not reinstall a plugin the user removed.
  if (pluginsDirectory && existsSync(join(pluginsDirectory,'ipad-drawing/dist/manifest.json'))) {
    run('scripts/install-plugin-local.mjs',pluginsDirectory);
  }
}
