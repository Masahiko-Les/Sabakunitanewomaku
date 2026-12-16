// AI（デモ版）の関数とルールの確認：api/ai-letters と api/ai-reply
// 前提：npm run emulators と、AI を有効にした dev サーバー（API は呼ばずに見本の文を返す）
//   VITE_USE_AI=true AI_MOCK=true npx vite --port 5174
// 実行：node scripts/api-ai.mjs [http://localhost:5174]
const APP = process.argv[2] || 'http://localhost:5174';
const FS = 'http://127.0.0.1:8080/v1/projects/demo-sabaku/databases/(default)/documents';
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key';
const OWNER = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };

let failed = false;
const check = (c, m) => { console.log(c ? 'OK:' : 'NG:', m); if (!c) failed = true; };

const signUp = async () => { const r = await (await fetch(AUTH, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }) })).json(); return { uid: r.localId, token: r.idToken }; };
const put = (path, fields) => fetch(`${FS}/${path}`, { method: 'PATCH', headers: OWNER, body: JSON.stringify({ fields }) });
const api = (path, body, who) => fetch(`${APP}/api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(who ? { authorization: `Bearer ${who.token}` } : {}) }, body: JSON.stringify(body) });
const read = (path, who) => fetch(`${FS}/${path}`, { headers: { Authorization: `Bearer ${who.token}` } });
const ts = ms => ({ timestampValue: new Date(ms).toISOString() });
const seed = (id, owner, { status = 'public', at = Date.now(), h = '人前で話すと、声がふるえる。' } = {}) => put(`seeds/${id}`, {
  ownerUid: { stringValue: owner.uid }, h: { stringValue: h }, f: { stringValue: '深呼吸をしてから話すようにしている。' },
  flower: { integerValue: 1 }, createdAt: ts(at), status: { stringValue: status }, open: { booleanValue: status === 'public' },
  deliveredCount: { integerValue: 0 }, deliveredTo: { arrayValue: {} } });

const A = await signUp(), B = await signUp();
const sid = 'aiTest' + Date.now().toString(36);

// ---- ai-letters ----
await seed(sid, A);
check((await api('ai-letters', { seedId: sid })).status === 401, 'ログインしていないと書けない');
check((await api('ai-letters', { seedId: sid }, B)).status === 403, 'ほかの人の種には頼めない');
const r1 = await (await api('ai-letters', { seedId: sid }, A)).json();
check(r1.written >= 1 && r1.written <= 2, `自分の種に 1〜2 通書かれる（${r1.written} 通）`);
const letters = (await (await fetch(`${FS}/seeds/${sid}/letters`, { headers: OWNER })).json()).documents || [];
check(letters.length === r1.written && letters.every(d => d.fields.ai?.booleanValue === true && d.fields.thanked?.booleanValue === false), '手紙は ai: true・thanked: false で保存される');
check((await (await api('ai-letters', { seedId: sid }, A)).json()).skipped === 'done', '同じ種に 2 回は書かない');
check((await read(`seeds/${sid}/letters/ai-1`, A)).ok, '蒔いた人は AI の手紙を読める');
check(!(await read(`seeds/${sid}/letters/ai-1`, B)).ok, 'ほかの人は AI の手紙を読めない');

await seed(sid + 'h', A, { status: 'hidden' });
check((await (await api('ai-letters', { seedId: sid + 'h' }, A)).json()).skipped === 'hidden', 'hidden の種には書かない');
await seed(sid + 'c', A, { h: '消えたい' });
check((await (await api('ai-letters', { seedId: sid + 'c' }, A)).json()).skipped === 'hidden', '危機的な言葉がある種には書かない');
await seed(sid + 'o', A, { at: Date.now() - 60 * 60 * 1000 });
check((await (await api('ai-letters', { seedId: sid + 'o' }, A)).json()).skipped === 'old', '蒔いてから時間がたった種には書かない');
check((await api('ai-letters', { seedId: '../users/x' }, A)).status === 400, 'おかしな id は受け付けない');

// ---- ai-reply ----
await put(`users/${A.uid}`, { tutorial: { integerValue: 3 }, sampleLetters: { mapValue: { fields: { s3: { mapValue: { fields: { text: { stringValue: '小さなごほうび、すてきですね。' }, t: { integerValue: 1 }, thanked: { booleanValue: false } } } } } } } });
check((await api('ai-reply', { sampleId: 's9' }, A)).status === 400, '運営の種でない id は受け付けない');
check((await api('ai-reply', { sampleId: 's4' }, A)).status === 404, '手紙を書いていない種には返さない');
check((await (await api('ai-reply', { sampleId: 's3' }, A)).json()).written === 1, '運営の種に書いた手紙へ、ひと言が返る');
check((await (await api('ai-reply', { sampleId: 's3' }, A)).json()).skipped === 'done', '同じ手紙に 2 回は返さない');
check((await read(`aiReplies/${A.uid}/items/s3`, A)).ok, '本人はひと言を読める');
check(!(await read(`aiReplies/${A.uid}/items/s3`, B)).ok, 'ほかの人はひと言を読めない');
const forge = await fetch(`${FS}/aiReplies/${A.uid}/items/s5`, { method: 'PATCH', headers: { Authorization: `Bearer ${A.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { text: { stringValue: 'x' } } }) });
check(forge.status === 403, '本人もひと言を書き込めない（サーバーだけ）');
check(!(await read(`aiUsage/${A.uid}`, A)).ok, '使用回数は本人にも読めない');

// ---- 1 日の上限 ----
const day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
await put(`aiUsage/${A.uid}`, { date: { stringValue: day }, count: { integerValue: 10 } });
await seed(sid + 'q', A);
check((await (await api('ai-letters', { seedId: sid + 'q' }, A)).json()).skipped === 'quota', '1 人 1 日の上限を超えると書かない');

console.log(failed ? '\nNG があります' : '\nすべて OK');
process.exit(failed ? 1 : 0);
