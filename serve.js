import { createReadStream, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const root = join(import.meta.dirname, 'site');

/** Serves the site on this Mac only. */
export const serve = (port) =>
  new Promise((resolve) => {
    const server = createServer((req, res) => {
      const path = normalize(new URL(req.url, 'http://x').pathname);
      const file = join(root, path.endsWith('/') ? `${path}index.html` : path);
      if (!existsSync(file)) return res.writeHead(404).end();
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'text/plain' });
      createReadStream(file).pipe(res);
    }).listen(port, '127.0.0.1', () => resolve(server));
  });
