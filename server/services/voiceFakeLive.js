// TEST ONLY: behaves like a Gemini Live session so the voice relay can be tested without a key or network.
// Loaded only when NODE_ENV=test and VOICE_FAKE_LIVE=1.
const tone = Buffer.alloc(4800).toString('base64');            // 0.1 s of silence, 24 kHz 16-bit PCM
export async function fakeConnect({ callbacks }) {
  let asked = false, open = true;
  const emit = (m) => setTimeout(() => { if (open) callbacks.onmessage(m); }, 5);
  return {
    sendRealtimeInput(input) {
      if (input.audio && !asked) { asked = true; emit({ serverContent: { inputTranscription: { text: 'How are my goals?' } } }); emit({ toolCall: { functionCalls: [{ id: 'c1', name: 'goals_status', args: {} }] } }); }
      if (input.text) emit({ serverContent: { outputTranscription: { text: `You said: ${input.text}` }, turnComplete: true } });
    },
    sendToolResponse({ functionResponses }) {
      const goals = functionResponses[0]?.response?.result?.goals || [];
      emit({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: tone } }] }, outputTranscription: { text: `You have ${goals.length} goal(s).` } } });
      emit({ serverContent: { turnComplete: true } });
    },
    close() { if (open) { open = false; setTimeout(() => callbacks.onclose?.(), 1); } },
  };
}
