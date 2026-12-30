import { randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage } from 'node:http';
import type { Plugin } from 'vite';
import { ERROR_CODES } from '../src/core/errors.ts';
import type { WorkspaceState } from './flags.ts';
import { HttpError } from './write-guard.ts';
import { prepareTokenDirectory } from './private-storage.ts';

export function guardRequest(req: IncomingMessage, { token, origins, protocol = 'http' }: {
  token: string;
  origins: readonly string[];
  protocol?: 'http' | 'https';
}): void {
  const forbidden = () => { throw new HttpError(403, 'Request is not authorized', ERROR_CODES.FORBIDDEN_ORIGIN); };
  const host = req.headers.host;
  if (!host || !/^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(host)) return forbidden();
  if (Number(host.slice(host.lastIndexOf(':') + 1)) !== req.socket.localPort) return forbidden();
  const origin = req.headers.origin;
  if (origin !== undefined && origin !== `${protocol}://${host}` && !origins.includes(origin)) return forbidden();
  const supplied = req.headers['x-storycanvas-token'];
  if (typeof supplied !== 'string' || !/^[a-f0-9]{64}$/.test(supplied)) return forbidden();
  if (!timingSafeEqual(Buffer.from(supplied), Buffer.from(token))) return forbidden();
}

export function originGuardPlugin(state: WorkspaceState): Plugin {
  const token = randomBytes(32).toString('hex');
  let tokenFile: string | undefined;
  return {
    name: 'storycanvas-origin-guard',
    configResolved(config) {
      config.server.fs.deny.push('**/.storycanvas/**');
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        if (!tokenFile) return html;
        return {
          html,
          tags: [{ tag: 'script', injectTo: 'head-prepend', children: `window.__STORYCANVAS_TOKEN__=${JSON.stringify(token)};` }],
        };
      },
    },
    configureServer(server) {
      server.httpServer?.once('listening', () => {
        try {
          const address = server.httpServer?.address();
          if (!address || typeof address === 'string') return;
          const dir = path.join(server.config.root, '.storycanvas');
          prepareTokenDirectory(dir);
          tokenFile = path.join(dir, `agent-token-${address.port}`);
          const fd = fs.openSync(tokenFile, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_TRUNC | fs.constants.O_NOFOLLOW, 0o600);
          try {
            fs.fchmodSync(fd, 0o600);
            fs.writeFileSync(fd, token);
          } finally {
            fs.closeSync(fd);
          }
        } catch (error) {
          tokenFile = undefined;
          server.config.logger.error(`[storycanvas] Failed to initialize private token storage: ${error instanceof Error ? error.message : String(error)}`);
          void server.close();
        }
      });
      server.httpServer?.once('close', () => {
        if (tokenFile && fs.existsSync(tokenFile) && fs.readFileSync(tokenFile, 'utf8') === token) fs.unlinkSync(tokenFile);
        tokenFile = undefined;
      });
      server.middlewares.use((req, res, next) => {
        try {
          const pathname = decodeURIComponent((req.url ?? '/').split('?')[0]);
          if (pathname.toLowerCase().split('/').includes('.storycanvas')) {
            throw new HttpError(403, 'Private workspace files are not served', ERROR_CODES.FORBIDDEN_ORIGIN);
          }
          if (!pathname.startsWith('/__storycanvas/')) return next();
          guardRequest(req, { token, origins: state.flags.origins, protocol: server.config.server.https ? 'https' : 'http' });
          res.setHeader('cache-control', 'no-store');
          res.setHeader('cross-origin-resource-policy', 'same-origin');
          next();
        } catch (error) {
          if (!(error instanceof HttpError)) throw error;
          res.statusCode = error.status;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({ error: error.message, code: error.code }));
        }
      });
    },
  };
}
