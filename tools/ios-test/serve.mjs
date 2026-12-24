import { readFileSync } from 'node:fs';
import http from 'node:http';

const PROBE = readFileSync(new URL('./probe.js', import.meta.url));

/**
 * Stands in front of the app's own server: puts `probe.js` into every HTML page (and drops the CSP that would refuse
 * it) and carries code into the page and its result back.
 */
export function serve({ port, target }) {
  let waiting = null;
  const calls = new Map();
  let nextCall = 1;
  /** Set by `run.mjs`: only pages of this kind (Safari or home screen app) get code. */
  const state = { standalone: false, port };

  function give(res, { call, code }) {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ call, code }));
  }
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/__probe.js') {
      res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' });
      return res.end(PROBE);
    }
    if (url.pathname === '/__probe/next') {
      if ((url.searchParams.get('standalone') === 'true') !== state.standalone) {
        return setTimeout(() => res.writeHead(204).end(), 1000);
      }
      const poll = { res, id: url.searchParams.get('id') };
      // A page does one thing after the other: asking again, it never got the last call.
      const lost = [...calls.values()].find((open) => open.client === poll.id);
      if (lost) return give(res, lost);
      waiting?.res.writeHead(204).end();
      waiting = poll;
      res.on('close', () => {
        if (waiting === poll) waiting = null;
      });
      setTimeout(() => {
        if (waiting !== poll) return;
        waiting = null;
        res.writeHead(204).end();
      }, 5000);
      return;
    }
    if (url.pathname === '/__probe/result') {
      let body = '';
      req.on('data', (part) => (body += part));
      req.on('end', () => {
        const { call, value, error } = JSON.parse(body);
        const open = calls.get(call);
        calls.delete(call);
        if (error) open?.reject(new Error(`page: ${error}`));
        else open?.resolve(value);
        res.writeHead(204).end();
      });
      return;
    }
    const headers = { ...req.headers, 'accept-encoding': 'identity' };
    // A page is always sent whole, never as "not modified" without the probe.
    delete headers['if-none-match'];
    delete headers['if-modified-since'];
    const up = http.request(
      { port: target, host: '127.0.0.1', path: req.url, method: req.method, headers },
      (answer) => {
        const out = { ...answer.headers };
        // The server runs without AI: the assistant's button shows all the same.
        if (url.pathname === '/api/info') {
          const parts = [];
          answer.on('data', (part) => parts.push(part));
          answer.on('end', () => {
            const info = JSON.parse(Buffer.concat(parts).toString());
            delete out['content-length'];
            delete out['transfer-encoding'];
            res.writeHead(answer.statusCode, out);
            res.end(JSON.stringify({ ...info, assistantEnabled: true, voiceEnabled: false }));
          });
          return;
        }
        delete out['content-security-policy'];
        if (!String(out['content-type']).includes('text/html')) {
          res.writeHead(answer.statusCode, out);
          return answer.pipe(res);
        }
        const parts = [];
        answer.on('data', (part) => parts.push(part));
        answer.on('end', () => {
          const html = Buffer.concat(parts)
            .toString()
            .replace('<head>', '<head><script src="/__probe.js"></script>');
          delete out['content-length'];
          delete out['transfer-encoding'];
          delete out.etag;
          res.writeHead(answer.statusCode, out);
          res.end(html);
        });
      },
    );
    up.on('error', () => res.writeHead(502).end());
    req.pipe(up);
  });
  server.listen(port);

  /** Evaluates an expression in the page and returns its value. */
  async function page(code, timeout = 20_000) {
    const until = Date.now() + timeout;
    while (!waiting) {
      if (Date.now() > until) throw new Error(`no page answers: ${code.slice(0, 80)}`);
      await new Promise((r) => setTimeout(r, 20));
    }
    const call = nextCall++;
    const { res, id } = waiting;
    waiting = null;
    return new Promise((resolve, reject) => {
      const open = { call, code, client: id, resolve, reject };
      calls.set(call, open);
      give(res, open);
      setTimeout(() => {
        if (calls.delete(call)) reject(new Error(`the page did not finish: ${code.slice(0, 80)}`));
      }, timeout);
    });
  }
  return { page, state, close: () => server.close() };
}
