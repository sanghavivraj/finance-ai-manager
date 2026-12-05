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
    const today = new Date().toISOString().slice(0, 10);
    const passbook = JSON.stringify({ rows: [
      { date: today, description: 'UPI/DR/412345679999/CHAI POINT/YESB', debit: 120, credit: null, balance: 5000 },
      { date: today, description: 'NEFT CR-FRIEND', debit: null, credit: 2000, balance: 7000 } ] });
    const text = /bank passbook/i.test(body) ? passbook : wantsJson ? jsonAnswer : `${filler.repeat(4)}This is a test answer from the local mock.`;
    // Tool calling, like Gemini: first ask for a lookup, then answer from the lookup result
    let toolReply = null;
    try {
      const req = JSON.parse(body);
      if (req.tools) {
        const parts = req.contents.flatMap((c) => c.parts || []);
        const results = parts.filter((p) => p.functionResponse).map((p) => p.functionResponse.response?.result || {});
        const lastText = parts.filter((p) => p.text).map((p) => p.text).pop() || '';
        const question = (lastText.split('QUESTION:').pop() || '').toLowerCase();
        if (results.length) {
          const r = results[results.length - 1];
          if (r.chart) { toolReply = { parts: [{ text: JSON.stringify({ answer: r.reachWithPlan ? `You would reach it around ${r.reachWithPlan}.` : 'It takes longer than a year.', sources: [], action: null }) }] }; }
          const value = r.total ?? r.amount ?? r.monthsNeeded ?? 0;
          if (!toolReply) toolReply = { parts: [{ text: JSON.stringify({ answer: r.error ? `I could not find that: ${r.error}` : `From your records: ₹${Number(value).toLocaleString('en-IN')} across ${r.count ?? 1} item(s).`, sources: [{ label: 'Total', value }], action: null }) }] };
        } else if (/autopilot/.test(question)) toolReply = { parts: [{ text: JSON.stringify({ answer: 'I can set that up. Please confirm below.', sources: [], action: { type: 'create_rule', rule: 'salary_save', percent: 10, goal: 'Goa trip' } }) }] };
        else if (/what if|when will i reach/.test(question)) toolReply = { parts: [{ functionCall: { name: 'forecast_plan', args: { monthlyAmount: 5000, goal: 'Goa trip' } } }] };
        else if (/swiggy/.test(question)) toolReply = { parts: [{ functionCall: { name: 'search_transactions', args: { text: 'swiggy', days: /weekend/.test(question) ? 'weekend' : 'all' } } }] };
        else if (/afford/.test(question)) toolReply = { parts: [{ functionCall: { name: 'can_afford', args: { amount: 40000 } } }] };
        else toolReply = { parts: [{ text: JSON.stringify({ answer: 'Your money looks steady this month.', sources: [], action: null }) }] };
      }
    } catch { /* not JSON: plain request */ }
    const delay = Math.max(50, LATENCY * (0.5 + Math.random()));   // 0.5x to 1.5x the average
    setTimeout(() => {
      served++;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ candidates: [{ content: { role: 'model', parts: toolReply ? toolReply.parts : [{ text }] }, finishReason: 'STOP', index: 0 }],
        usageMetadata: { promptTokenCount: 900, candidatesTokenCount: 300, totalTokenCount: 1200 } }));
    }, delay);
  });
}).listen(PORT, () => console.log(`mock gemini on ${PORT}, ~${LATENCY} ms`));
setInterval(() => console.log(`served ${served}`), 30000).unref();
