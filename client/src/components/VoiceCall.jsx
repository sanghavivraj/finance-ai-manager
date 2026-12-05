import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Mic, PhoneOff, X, Loader2, Search } from 'lucide-react';

// Live voice call: microphone -> 16 kHz PCM -> our server -> Gemini Live; answers come back as 24 kHz PCM audio.
const WORKLET = `class Cap extends AudioWorkletProcessor{constructor(){super();this.buf=[];this.ratio=sampleRate/16000;this.acc=0}
process(inputs){const ch=inputs[0][0];if(!ch)return true;for(let i=0;i<ch.length;i++){this.acc+=1;if(this.acc>=this.ratio){this.acc-=this.ratio;const s=Math.max(-1,Math.min(1,ch[i]));this.buf.push(s<0?s*32768:s*32767)}}
if(this.buf.length>=1600){const out=new Int16Array(this.buf.splice(0,1600));let sum=0;for(const v of out)sum+=Math.abs(v);this.port.postMessage({pcm:out.buffer,level:sum/out.length/32768},[out.buffer])}return true}}
registerProcessor('cap',Cap)`;
const b64 = (buf) => { let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (str) => { const s = atob(str); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; };

export default function VoiceCall({ isOpen, onClose }) {
  const [state, setState] = useState('idle');        // idle | connecting | live | ended | error
  const [error, setError] = useState('');
  const [lines, setLines] = useState([]);            // { who, text }
  const [tools, setTools] = useState([]);
  const [level, setLevel] = useState(0);
  const [secs, setSecs] = useState(0);
  const r = useRef({});

  const stop = (reason) => {
    const x = r.current;
    try { x.ws?.readyState === 1 && x.ws.send(JSON.stringify({ type: 'stop' })); } catch { /* ignore */ }
    try { x.ws?.close(); } catch { /* ignore */ }
    x.stream?.getTracks().forEach((t) => t.stop());
    x.inCtx?.close().catch(() => {}); x.outCtx?.close().catch(() => {});
    clearInterval(x.tick);
    r.current = {};
    setLevel(0);
    if (reason) setState((s) => (s === 'error' ? s : 'ended'));
  };
  useEffect(() => () => stop(), []);
  useEffect(() => { if (!isOpen) { stop(); setState('idle'); setLines([]); setTools([]); setError(''); setSecs(0); } }, [isOpen]);
  if (!isOpen) return null;

  const play = (data) => {
    const x = r.current; if (!x.outCtx) return;
    const pcm = new Int16Array(unb64(data)); const f = new Float32Array(pcm.length);
    for (let i = 0; i < pcm.length; i++) f[i] = pcm[i] / 32768;
    const buf = x.outCtx.createBuffer(1, f.length, 24000); buf.copyToChannel(f, 0);
    const src = x.outCtx.createBufferSource(); src.buffer = buf; src.connect(x.outCtx.destination);
    const at = Math.max(x.outCtx.currentTime, x.playAt || 0); src.start(at); x.playAt = at + buf.duration;
    (x.sources ||= []).push(src); src.onended = () => { x.sources = (x.sources || []).filter((s) => s !== src); };
  };
  const say = (who, text) => setLines((l) => { const last = l[l.length - 1]; return last && last.who === who && !last.done ? [...l.slice(0, -1), { who, text: last.text + text }] : [...l, { who, text }]; });

  const start = async () => {
    setState('connecting'); setError(''); setLines([]); setTools([]);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
      const inCtx = new AudioContext(), outCtx = new AudioContext({ sampleRate: 24000 });
      await inCtx.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' })));
      const node = new AudioWorkletNode(inCtx, 'cap');
      inCtx.createMediaStreamSource(stream).connect(node);
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      const ws = new WebSocket(`${proto}://${location.host}/api/ai/voice`);
      r.current = { stream, inCtx, outCtx, ws, node };
      ws.onopen = () => ws.send(JSON.stringify({ type: 'auth', token: localStorage.getItem('token') }));
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.type === 'ready') {
          setState('live'); const t0 = Date.now();
          r.current.tick = setInterval(() => setSecs(Math.floor((Date.now() - t0) / 1000)), 500);
          node.port.onmessage = (e) => { setLevel(e.data.level); if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'audio', data: b64(e.data.pcm) })); };
        } else if (m.type === 'audio') play(m.data);
        else if (m.type === 'transcript') say(m.who, m.text);
        else if (m.type === 'turn_complete') setLines((l) => l.map((x) => ({ ...x, done: true })));
        else if (m.type === 'interrupted') { (r.current.sources || []).forEach((s) => { try { s.stop(); } catch { /* ignore */ } }); r.current.playAt = 0; }
        else if (m.type === 'tool') setTools((t) => [...t, m.label]);
        else if (m.type === 'error') { setError(m.error); setState('error'); stop(); }
        else if (m.type === 'ended') { setError(m.reason || ''); stop(true); }
      };
      ws.onclose = () => { if (r.current.ws === ws) stop(true); };
    } catch (e) {
      setError(e.name === 'NotAllowedError' ? 'Please allow the microphone to talk.' : 'Could not start the call on this device.');
      setState('error'); stop();
    }
  };

  const mm = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/60 backdrop-blur-sm">
      <motion.div role="dialog" aria-modal="true" aria-label="Talk to your money" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }}
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white p-6 shadow-2xl border border-slate-200 space-y-4">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Talk to your money</h2>
            <p className="text-sm text-slate-500">Speak in English, हिंदी or ગુજરાતી. Ask anything about your spending, goals or budgets.</p>
          </div>
          <button onClick={() => { stop(); onClose(); }} aria-label="Close" className="p-2 rounded-xl text-slate-500 hover:bg-slate-100"><X size={20} /></button>
        </div>
        <div className="flex flex-col items-center gap-3 py-2">
          <div className="relative grid h-28 w-28 place-items-center rounded-full bg-gradient-to-br from-primary-500 to-accent-500 text-white shadow-lg"
            style={{ boxShadow: state === 'live' ? `0 0 0 ${6 + Math.min(30, level * 400)}px rgb(98 80 214 / .18)` : undefined }}>
            {state === 'connecting' ? <Loader2 size={34} className="animate-spin" /> : <Mic size={34} />}
          </div>
          <div className="text-sm font-semibold text-slate-700">{state === 'live' ? `Listening · ${mm}` : state === 'connecting' ? 'Connecting…' : state === 'ended' ? 'Call ended' : state === 'error' ? 'Could not connect' : 'Ready'}</div>
          {state === 'live'
            ? <button onClick={() => stop(true)} className="flex items-center gap-2 rounded-2xl bg-rose-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-rose-700"><PhoneOff size={16} /> End call</button>
            : <button onClick={start} disabled={state === 'connecting'} className="premium-btn flex items-center gap-2 px-5 py-2.5 text-sm disabled:opacity-60"><Mic size={16} /> {state === 'ended' || state === 'error' ? 'Call again' : 'Start talking'}</button>}
        </div>
        {error && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">{error}</div>}
        {tools.length > 0 && <div className="flex items-start gap-1 text-xs text-slate-500"><Search size={12} className="mt-0.5" /> Looked at: {tools.slice(-3).join(' · ')}</div>}
        {lines.length > 0 && (
          <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-2xl bg-slate-50 p-3 text-sm" aria-live="polite">
            {lines.map((l, i) => <p key={i} className={l.who === 'you' ? 'text-slate-500' : 'text-slate-800'}><b>{l.who === 'you' ? 'You' : 'FinanceAI'}:</b> {l.text}</p>)}
          </div>
        )}
        <p className="text-xs text-slate-500">Your voice goes to Google&apos;s Gemini to understand it. It can look up your numbers but cannot change anything; to make changes use the chat. Calls are limited to 10 minutes.</p>
      </motion.div>
    </div>
  );
}
