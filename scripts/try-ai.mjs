// 本物の Claude に、手紙とひと言を書かせてみる（Firebase は使わない。料金がかかる）
// 実行：node --env-file=.env scripts/try-ai.mjs
import { ask, okText } from '../api/_lib.js';
import { SYSTEM as LS, SCHEMA as LSC } from '../api/ai-letters.js';
import { SYSTEM as RS, SCHEMA as RSC } from '../api/ai-reply.js';
import { SAMPLES } from '../src/shared.js';

const seeds = [
  ['人前で話すと、声がふるえる。', '深呼吸をしてから話すようにしている。'],
  ['朝、布団から出られない日が続いている。', null],
  ['母の介護と仕事で、自分がすり減っていく気がする。', '帰り道に、ひと駅ぶんだけ歩くことにしている。\n空を見る時間をつくっている。'],
];
for (const [h, f] of seeds) {
  const n = 2, t0 = Date.now();
  const out = await ask({ system: LS, schema: LSC, user: `次の種に、手紙を${n}通書いてください。\n<seed>\n① ${h}\n${f ? `② ${f}` : '②（書かれていません）'}\n</seed>` });
  console.log(`\n===== 種：${h}（${((Date.now() - t0) / 1000).toFixed(1)} 秒）`);
  for (const l of out?.letters || []) console.log(`--- ${l.length} 字・${okText(l) ? '条件 OK' : '条件 NG'}\n${l}`);
}
const [, , h, f] = SAMPLES[3], t0 = Date.now();
const r = await ask({ system: RS, schema: RSC, user: `次の種に届いた手紙へ、ひと言を返してください。\n<seed>\n① ${h}\n② ${f}\n</seed>\n<letter>\n小さなごほうび、すてきですね。わたしも、がんばった日はアイスを買います。\n</letter>` });
console.log(`\n===== 運営の種へのひと言（${((Date.now() - t0) / 1000).toFixed(1)} 秒）\n${r?.reply} (${r?.reply?.length} 字・${okText(r?.reply, 120, 4) ? '条件 OK' : '条件 NG'})`);
