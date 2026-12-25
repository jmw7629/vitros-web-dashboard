// Lists the built dashboard so the iOS app can download it by itself: node scripts/write-app-manifest.mjs dist
// The app installs a build only when its number is higher and every file matches its hash.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] ?? 'dist');
const NAME = 'app-build.json';
const files = fs.readdirSync(root, { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile())
  .map(entry => path.join(entry.parentPath, entry.name))
  .filter(file => path.relative(root, file) !== NAME)
  .sort()
  .map(file => {
    const data = fs.readFileSync(file);
    return { path: path.relative(root, file).split(path.sep).join('/'), size: data.length, sha256: createHash('sha256').update(data).digest('hex') };
  });
if (!files.some(file => file.path === 'index.html')) throw new Error(`No index.html in ${root}`);
// Raise minimumShell when the dashboard starts to depend on a newer app (WebUpdater.shellVersion).
const manifest = { schema: 1, build: Math.floor(Date.now() / 1000), minimumShell: 1, files };
fs.writeFileSync(path.join(root, NAME), JSON.stringify(manifest));
console.log(`App manifest: build ${manifest.build}, ${files.length} files.`);
