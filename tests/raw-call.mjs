// Call the model exactly as the server does and print the raw response.
import { SYSTEM_PROMPT, LAYOUT_SCHEMA, userMessage } from '../server/prompt.js';

const cue = process.argv[2] || 'Ring the bell three times.';
const payload = {
  model: process.env.OPENAI_MODEL || 'gpt-5.4-mini',
  input: [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: userMessage({ cue, inventory: { ramp: 2, stop: 2, lever: 2, striker: 2, linkage: 1 }, attempt: 1 }) },
  ],
  text: { format: { type: 'json_schema', name: 'stage_layout', schema: LAYOUT_SCHEMA, strict: true } },
  max_output_tokens: 8000,
  reasoning: { effort: process.env.OPENAI_REASONING_EFFORT || 'low' },
};
const res = await fetch('https://api.openai.com/v1/responses', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
  body: JSON.stringify(payload),
});
const data = await res.json();
console.log('status', res.status, 'response.status', data.status, 'incomplete', JSON.stringify(data.incomplete_details));
console.log('output types:', (data.output || []).map((o) => o.type + (o.content ? ':' + o.content.map((c) => c.type).join('+') : '')).join(', '));
console.log(JSON.stringify(data.output?.filter((o) => o.type === 'message'), null, 1).slice(0, 3000));
console.log('usage', JSON.stringify(data.usage));
if (data.error) console.log('error', JSON.stringify(data.error));
