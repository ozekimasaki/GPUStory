import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

export interface BaselineMeta {
  id: string;
  key: string;
  storyId: string;
  variantId: string;
  label: string;
  theme: 'light' | 'dark';
  width: number;
  mutation: number;
  scale: number;
  pxWidth: number;
  pxHeight: number;
  createdAt: string;
}

const sane = (s: string) => /^[A-Za-z0-9_-]+$/.test(s);

export function baselinePlugin(opts: { dir?: string } = {}): Plugin {
  const dirName = opts.dir ?? '.vrt';
  let dir = path.resolve(process.cwd(), dirName);
  return {
    name: 'storycanvas-baselines',
    configResolved(config) {
      dir = path.resolve(config.root, dirName);
    },
    configureServer(server) {
      fs.mkdirSync(dir, { recursive: true });
      server.middlewares.use('/__storycanvas/baselines', (req, res, next) => {
        void (async () => {
          const url = new URL(req.url ?? '/', 'http://localhost');
          const id = decodeURIComponent(url.pathname.replace(/^\//, ''));
          const send = (code: number, body: unknown, type = 'application/json') => {
            res.statusCode = code;
            res.setHeader('content-type', type);
            res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
          };
          try {
            if (req.method === 'GET' && id === '') {
              const baselines = fs
                .readdirSync(dir)
                .filter((f) => f.endsWith('.json'))
                .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as BaselineMeta);
              send(200, { baselines });
              return;
            }
            if (id !== '' && !sane(id)) {
              send(400, { error: 'invalid id' });
              return;
            }
            const pngPath = path.join(dir, `${id}.png`);
            const jsonPath = path.join(dir, `${id}.json`);
            if (!pngPath.startsWith(dir) || !jsonPath.startsWith(dir)) {
              send(400, { error: 'invalid path' });
              return;
            }
            if (req.method === 'GET') {
              if (!fs.existsSync(pngPath)) {
                send(404, { error: 'not found' });
                return;
              }
              send(200, fs.readFileSync(pngPath), 'image/png');
              return;
            }
            if (req.method === 'DELETE') {
              fs.rmSync(pngPath, { force: true });
              fs.rmSync(jsonPath, { force: true });
              send(200, { ok: true });
              return;
            }
            if (req.method === 'POST' && id === '') {
              const chunks: Buffer[] = [];
              for await (const c of req) chunks.push(c as Buffer);
              const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { meta: BaselineMeta; pngBase64: string };
              if (!body?.meta || !sane(body.meta.id) || typeof body.pngBase64 !== 'string') {
                send(400, { error: 'invalid body' });
                return;
              }
              const p = path.join(dir, `${body.meta.id}.png`);
              const j = path.join(dir, `${body.meta.id}.json`);
              if (!p.startsWith(dir) || !j.startsWith(dir)) {
                send(400, { error: 'invalid path' });
                return;
              }
              fs.writeFileSync(p, Buffer.from(body.pngBase64, 'base64'));
              fs.writeFileSync(j, JSON.stringify(body.meta, null, 2));
              send(200, { ok: true, id: body.meta.id });
              return;
            }
            next();
          } catch (e) {
            send(500, { error: String(e) });
          }
        })();
      });
    },
  };
}