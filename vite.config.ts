import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

// Writes sw.js with the list of all files in the build.
function serviceWorker(): Plugin {
  return {
    name: 'service-worker',
    apply: 'build',
    writeBundle: {
      order: 'post',
      handler({ dir }) {
        if (!dir) throw new Error('There is no output folder.');
        const files: Record<string, string> = {};
        for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
          if (!entry.isFile()) continue;
          const file = join(entry.parentPath, entry.name);
          const path = file.slice(join(dir, '/').length).replaceAll('\\', '/');
          if (path === 'sw.js') continue;
          const hash = createHash('sha256').update(readFileSync(file)).digest('base64');
          files[path === 'index.html' ? './' : path] = `sha256-${hash}`;
        }
        const list = JSON.stringify(files, Object.keys(files).sort(), 2);
        const source = readFileSync(join(import.meta.dirname, 'src/sw.js'), 'utf8');
        const version = createHash('sha256').update(source).update(list).digest('hex').slice(0, 12);
        writeFileSync(
          join(dir, 'sw.js'),
          source.replace('__VERSION__', () => version).replace('__FILES__', () => list),
        );
      },
    },
  };
}

// The paths are relative, so dist/ works from any folder, including a GitHub Pages project site.
export default defineConfig({ base: './', plugins: [serviceWorker()] });
