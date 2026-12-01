// `archeion serve` (ADR 0002, decision 7): the site on localhost, on port 2724
// ("ARCH" on a phone keypad) or the next free port above it. The page is
// rebuilt when the registry, the config, an ADR or the page's own sources
// change, and open tabs reload.
// Node's own `http` module, no dependencies.
import { createServer, type Server, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import { BOARD_DIR, renderSite } from './build.ts';
import { cfg, type Workspace } from './config.ts';
import { watchDir, type DirWatch, type WatchOptions } from './watch.ts';

export const DEFAULT_PORT = 2724;
/** How many ports above the default to try before giving up. */
export const PORT_TRIES = 50;
const EVENTS = '/__archeion/events';
const RELOAD = `<script>new EventSource(${JSON.stringify(EVENTS)}).onmessage = () => location.reload();</script>`;

/** Listens on the first free port from `from`; rejects after `tries` ports in use. */
export function listenFrom(
  server: Server,
  from: number,
  tries: number,
  host: string,
): Promise<number> {
  return new Promise((resolve, reject) => {
    let port = from;
    const attempt = () => {
      const onError = (e: NodeJS.ErrnoException) => {
        server.off('listening', onListening);
        if (e.code === 'EADDRINUSE' && port < from + tries - 1) {
          port += 1;
          attempt();
        } else reject(e);
      };
      const onListening = () => {
        server.off('error', onError);
        resolve(port);
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(port, host);
    };
    attempt();
  });
}

/** The built site inside the Archeion folder: writing it mustn't trigger a rebuild. */
const builtSite = (rel: string) => /^web(?:[\\/]|$)/.test(rel);

function send(res: ServerResponse, status: number, type: string, body: string): void {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(body);
}

export interface Served {
  url: string;
  port: number;
  close: () => Promise<void>;
}

/**
 * Starts the server for `ws`; `port` overrides the default first port, `board`
 * the folder the page's sources are read from (board/ by default), and `watch`
 * how folders are watched (tests).
 */
export async function serve(
  ws: Workspace,
  opts: { port?: number; board?: string; watch?: Omit<WatchOptions, 'skip'> } = {},
): Promise<Served> {
  const board = opts.board ?? BOARD_DIR;
  let page = '';
  let data = '';
  let specimen = '';
  let error: string | undefined;
  const rebuild = () => {
    try {
      const site = renderSite(ws, { board });
      page = site.html.replace('</body>', `${RELOAD}\n</body>`);
      data = `${JSON.stringify(site.data, null, 2)}\n`;
      specimen = renderSite(ws, { specimen: true, board }).html;
      error = undefined;
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
  };
  rebuild();

  const clients = new Set<ServerResponse>();
  const server = createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0];
    if (path === EVENTS) {
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-store',
        connection: 'keep-alive',
      });
      res.write(': connected\n\n');
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }
    if (error) return send(res, 500, 'text/plain; charset=utf-8', `archeion: ${error}\n`);
    if (path === '/' || path === '/index.html')
      return send(res, 200, 'text/html; charset=utf-8', page);
    if (path === '/rules.json') return send(res, 200, 'application/json; charset=utf-8', data);
    if (path === '/specimen.html') return send(res, 200, 'text/html; charset=utf-8', specimen);
    send(res, 404, 'text/plain; charset=utf-8', 'not found\n');
  });

  // Rebuild on any change in the Archeion folder (except the built site), the
  // ADRs or the page's sources (edited when working on Archeion itself).
  // A failed watcher is said on stderr and replaced by a timer (watch.ts).
  let timer: NodeJS.Timeout | undefined;
  const changed = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      rebuild();
      for (const c of clients) c.write(`data: ${Date.now()}\n\n`);
    }, 100);
  };
  const sourceDirs = Object.values(cfg().sources).map((d) => join(ws.repoRoot, d));
  const watchers: DirWatch[] = [ws.home, join(ws.repoRoot, cfg().adrDir), ...sourceDirs, board].map(
    (dir) =>
      watchDir(dir, changed, { ...opts.watch, ...(dir === ws.home ? { skip: builtSite } : {}) }),
  );

  const port = await listenFrom(server, opts.port ?? DEFAULT_PORT, PORT_TRIES, '127.0.0.1');
  return {
    url: `http://localhost:${port}/`,
    port,
    close: () =>
      new Promise((resolve) => {
        for (const w of watchers) w.close();
        for (const c of clients) c.end();
        server.close(() => resolve());
      }),
  };
}
