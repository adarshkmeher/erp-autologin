import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';

const root = new URL('../site/', import.meta.url);
const { headers } = JSON.parse(await readFile(new URL('vercel.json', root), 'utf8'));
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.zip': 'application/zip',
};

export async function preview(port = 0) {
  const server = createServer(async (request, response) => {
    try {
      const path = new URL(request.url, 'http://localhost/').pathname.slice(1);
      if (!['GET', 'HEAD'].includes(request.method) || !/^[a-zA-Z0-9_./-]*$/.test(path)
          || path.split('/').some(part => part.startsWith('.')) || path.includes('//')) throw new Error();
      const file = !path || path.endsWith('/') ? path + 'index.html' : extname(path) ? path : path + '/index.html';
      const type = types[extname(file)];
      if (!type || !/^(?:index\.html|(?:privacy|terms)\/index\.html|site\.js|style\.css|(?:logo|favicon)\.png|assets\/.+|downloads\/erp-auto-login-\d+\.\d+\.\d+-dev\.zip)$/.test(file)) {
        throw new Error();
      }
      const contents = await readFile(new URL(file, root));
      for (const { key, value } of headers[0].headers) response.setHeader(key, value);
      if (file.endsWith('.zip')) response.setHeader('Content-Disposition', 'attachment');
      response.writeHead(200, { 'Content-Type': type, 'Content-Length': contents.length, 'Cache-Control': 'no-store' });
      response.end(contents);
    } catch {
      response.writeHead(404, { 'Content-Type': 'text/plain' });
      response.end('Page not found');
    }
  });
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  return { server, url: 'http://127.0.0.1:' + server.address().port };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { url } = await preview(Number(process.env.PORT || 4173));
  console.log('ERP Auto Login preview at ' + url);
}
