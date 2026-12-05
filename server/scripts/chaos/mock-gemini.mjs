// Local stand-in for the Gemini API, for load tests only. Same response shape, no network, no cost.
//   MOCK_PORT=5099 MOCK_LATENCY_MS=800 node scripts/chaos/mock-gemini.mjs
// Start the API with GEMINI_API_KEY=mock GEMINI_BASE_URL=http://localhost:5099
import http from 'node:http';

const PORT = +process.env.MOCK_PORT || 5099;
const LATENCY = +process.env.MOCK_LATENCY_MS || 800;     // average model latency
let served = 0;

const filler = 'Your spending is steady this month. Keep the food budget in view and move a little extra into savings each week. ';
const jsonAnswer = JSON.stringify({
  insights: [
    { type: 'tip', title: 'Food is your biggest category', body: filler.repeat(2) },
    { type: 'success', title: 'Savings on track', body: filler },
    { type: 'warning', title: 'Weekend spending', body: filler },
  ],
  summary: filler.repeat(3),
  alternatives: [1, 2, 3, 4].map((i) => ({ name: `Option ${i}`, price: 1000 * i, reason: filler, badge: 'Value pick' })),
  itemSummary: 'Alternatives', valueInsight: filler, costPerUse: 'Low',
});

http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const wantsJson = /JSON/i.test(body);
    const text = wantsJson ? jsonAnswer : `${filler.repeat(4)}This is a test answer from the local mock.`;
    const delay = Math.max(50, LATENCY * (0.5 + Math.random()));   // 0.5x to 1.5x the average
    setTimeout(() => {
      served++;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP', index: 0 }],
        usageMetadata: { promptTokenCount: 900, candidatesTokenCount: 300, totalTokenCount: 1200 } }));
    }, delay);
  });
}).listen(PORT, () => console.log(`mock gemini on ${PORT}, ~${LATENCY} ms`));
setInterval(() => console.log(`served ${served}`), 30000).unref();
