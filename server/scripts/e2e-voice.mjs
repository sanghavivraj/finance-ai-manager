// End-to-end check of the live-voice relay, against an API started with NODE_ENV=test VOICE_FAKE_LIVE=1.
//   BASE=http://localhost:5051 ORIGIN=http://localhost:3000 node scripts/e2e-voice.mjs
import WebSocket from 'ws';
const BASE = process.env.BASE || 'http://localhost:5051', WS = BASE.replace(/^http/, 'ws') + '/api/ai/voice', ORIGIN = process.env.ORIGIN || 'http://localhost:3000';
let pass = 0; const fails = [];
const ok = (c, name, extra = '') => { if (c) pass++; else { fails.push(name); console.log('  ✗', name, extra); } };
const api = async (method, path, token, body) => (await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })).json();
function open(origin = ORIGIN) {
  const ws = new WebSocket(WS, { headers: { origin } }); const msgs = [];
  const done = new Promise((res) => ws.on('close', (code) => res(code)));
  ws.on('message', (d) => msgs.push(JSON.parse(d.toString())));
  return { ws, msgs, done, ready: new Promise((res) => ws.on('open', res)), wait: (pred, ms = 3000) => new Promise((res) => { const t0 = Date.now(); const i = setInterval(() => { const m = msgs.find(pred); if (m || Date.now() - t0 > ms) { clearInterval(i); res(m); } }, 20); }) };
}
const reg = await api('POST', '/api/auth/register', null, { name: 'Voice User', email: `voice_${Date.now()}@example.test`, password: 'Voice#Pass123' });
const T = reg.token;
await api('POST', '/api/goals', T, { name: 'Goa trip', target: 30000, deadline: '2027-12-31' });

const bad = open(); await bad.ready; bad.ws.send(JSON.stringify({ type: 'auth', token: 'nope' }));
ok(await bad.done === 4001, 'bad token refused (4001)');
const evil = open('https://evil.example'); await evil.ready;
ok(await evil.done === 4003, 'unknown website refused (4003)');

const c = open(); await c.ready; c.ws.send(JSON.stringify({ type: 'auth', token: T }));
const ready = await c.wait((m) => m.type === 'ready');
ok(ready && ready.maxSeconds > 0, 'call starts with a time limit', JSON.stringify(c.msgs));
const second = open(); await second.ready; second.ws.send(JSON.stringify({ type: 'auth', token: T }));
ok(await second.done === 4009, 'a second call at the same time is refused (4009)');
c.ws.send(JSON.stringify({ type: 'audio', data: Buffer.alloc(3200).toString('base64') }));
ok(await c.wait((m) => m.type === 'transcript' && m.who === 'you'), 'your words come back as text');
ok(await c.wait((m) => m.type === 'tool' && m.label === 'Your goals'), 'the AI looked up your goals');
ok(await c.wait((m) => m.type === 'audio' && m.data.length > 100), 'the AI answers with audio');
ok(await c.wait((m) => m.type === 'transcript' && m.who === 'ai' && /1 goal/.test(m.text)), 'the answer uses YOUR goals (1 goal)', JSON.stringify(c.msgs.filter((m) => m.type === 'transcript')));
ok(await c.wait((m) => m.type === 'turn_complete'), 'turn completes');
c.ws.send(JSON.stringify({ type: 'stop' }));
ok(await c.done === 1000, 'call ends cleanly');

const again = open(); await again.ready; again.ws.send(JSON.stringify({ type: 'auth', token: T }));
ok(await again.wait((m) => m.type === 'ready'), 'a new call can start after the first one ended');
again.ws.send(JSON.stringify({ type: 'stop' })); await again.done;

await api('POST', '/api/auth/logout-all', T);
const old = open(); await old.ready; old.ws.send(JSON.stringify({ type: 'auth', token: T }));
ok(await old.done === 4001, 'after "sign out everywhere" the old token cannot start a call');

console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
