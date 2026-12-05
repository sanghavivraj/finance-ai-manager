// Real live-voice test: a macOS voice speaks a question, the audio streams through /api/ai/voice to the REAL Gemini Live.
//   BASE=http://localhost:5051 TOKEN=... WAV=q.wav LABEL=... node scripts/real-eval/voice.mjs
import fs from 'node:fs';
import WebSocket from 'ws';
const BASE = process.env.BASE, WS = BASE.replace(/^http/, 'ws') + '/api/ai/voice';
const wav = fs.readFileSync(process.env.WAV); const at = wav.indexOf(Buffer.from('data')); const pcm = wav.subarray(at + 8);
const ws = new WebSocket(WS, { headers: { origin: 'http://localhost:3000' } });
const out = { label: process.env.LABEL, ready: false, heard: '', said: '', tools: [], audioBytes: 0, errors: [], firstAudioMs: null, ended: null };
const t0 = Date.now(); let sentAt = 0;
ws.on('open', () => ws.send(JSON.stringify({ type: 'auth', token: process.env.TOKEN })));
ws.on('message', async (d) => {
  const m = JSON.parse(d.toString());
  if (m.type === 'ready') {
    out.ready = true;
    for (let i = 0; i < pcm.length; i += 3200) { ws.send(JSON.stringify({ type: 'audio', data: pcm.subarray(i, i + 3200).toString('base64') })); await new Promise((r) => setTimeout(r, 100)); }
    for (let i = 0; i < 15; i++) { ws.send(JSON.stringify({ type: 'audio', data: Buffer.alloc(3200).toString('base64') })); await new Promise((r) => setTimeout(r, 100)); }   // 1.5 s of silence = end of speech
    sentAt = Date.now();
  } else if (m.type === 'transcript') { if (m.who === 'you') out.heard += m.text; else out.said += m.text; }
  else if (m.type === 'tool') out.tools.push(m.label);
  else if (m.type === 'audio') { out.audioBytes += Buffer.from(m.data, 'base64').length; if (out.firstAudioMs === null && sentAt) out.firstAudioMs = Date.now() - sentAt; }
  else if (m.type === 'error') out.errors.push(m.error);
  else if (m.type === 'ended') out.ended = m.reason;
  else if (m.type === 'turn_complete' && out.audioBytes > 0) { ws.send(JSON.stringify({ type: 'stop' })); }
});
ws.on('close', (code) => { out.closeCode = code; out.totalMs = Date.now() - t0; out.audioSeconds = Math.round((out.audioBytes / 48000) * 10) / 10; console.log(JSON.stringify(out)); process.exit(0); });
setTimeout(() => { out.errors.push('timeout after 60 s'); ws.close(); }, 60000);
