// 겨루기 방을 진짜 게임 없이 해 보는 서버 (완성본에는 안 들어간다).
//   SITE=http://localhost:3000 PORT=5290 node shared/room/dev/serve.mjs
// /nap/ 과 /puzzle/ (방 주소도)에는 가짜 판(page.html, fake.ts)을, 나머지는 모두 놀게더 서버의 것을 보낸다. 묶는 도구 없이 그대로 연다.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOM = fileURLToPath(new URL('..', import.meta.url));
const site = new URL(process.env.SITE ?? 'http://localhost:3000');
const port = Number(process.env.PORT ?? 5290);

function pass(q, r) {
  const up = http.request({ host: site.hostname, port: site.port, method: q.method, path: q.url, headers: { ...q.headers, host: site.host } }, (a) => {
    r.writeHead(a.statusCode, a.headers);
    a.pipe(r);
  });
  up.on('error', () => r.destroy());
  q.pipe(up);
}

/** 놀게더 서버가 대기실로 돌려보내는지 먼저 묻는다 */
const ask = (url) => fetch(new URL(url, site), { redirect: 'manual' });

const server = http.createServer(async (q, r) => {
  const { pathname } = new URL(q.url, 'http://x');
  try {
    const page = /^\/(nap|puzzle)\/(r\/[^/]+)?$/.test(pathname);
    if (page) {
      const a = await ask(q.url);
      if (a.status !== 200) return void r.writeHead(a.status, { location: a.headers.get('location') }).end();
      r.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      return void r.end(await readFile(path.join(ROOM, 'dev', 'page.html')));
    }
    if (!pathname.startsWith('/@room/')) return pass(q, r);
    const file = path.join(ROOM, path.normalize(pathname.slice(7)));
    if (!file.startsWith(ROOM)) return void r.writeHead(404).end();
    let text = await readFile(file, 'utf8');
    if (file.endsWith('.ts')) text = stripTypeScriptTypes(text);
    // 묶는 도구처럼: 코드에서 부른 css는 화면에 넣는다
    if (file.endsWith('.css')) text = `document.head.append(Object.assign(document.createElement('style'), { textContent: ${JSON.stringify(text)} }))`;
    r.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
    r.end(text);
  } catch (e) {
    r.writeHead(500).end(String(e));
  }
});
server.on('upgrade', (q, socket, head) => {
  const up = http.request({ host: site.hostname, port: site.port, path: q.url, headers: q.headers });
  up.on('upgrade', (a, back, rest) => {
    socket.write(`HTTP/1.1 101 Switching Protocols\r\n${Object.entries(a.headers).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`);
    if (rest.length) socket.write(rest);
    if (head.length) back.write(head);
    back.pipe(socket).pipe(back);
    const off = () => (back.destroy(), socket.destroy());
    for (const s of [back, socket]) s.on('error', off).on('close', off);
  });
  up.on('error', () => socket.destroy());
  up.end();
});
server.listen(port, () => console.log(`겨루기 방 시험: http://localhost:${port}/ (놀게더 ${site.origin})`));
