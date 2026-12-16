// 運営の種に水をあげたとき、芽が出るのと同時に花が咲かず、水やりの演出が終わってから 10 秒後に咲くことの確認
// （「次の日にする」で日付を進めていると、手紙を書いたその場でありがとうが返る条件になるので、それで確かめる）
// 前提：npm run emulators と dev サーバー。実行：node scripts/e2e-bloom-wait.mjs [http://localhost:5173]
import { chromium } from '@playwright/test';
import { newContext } from './skip-opening.mjs';

const URL = process.argv[2] || 'http://localhost:5173';
const FS = 'http://127.0.0.1:8080/v1/projects/demo-sabaku/databases/(default)/documents';
const OWNER = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
let failed = false;
const check = (c, m) => { console.log(c ? 'OK:' : 'NG:', m); if (!c) failed = true; };

const b = await chromium.launch();
const page = await (await newContext(b, { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2 })).newPage();
page.on('pageerror', e => console.log('[pageerror]', e.message));
await page.goto(URL, { waitUntil: 'load' }); await page.locator('#sheet.on').waitFor();
const me = await page.evaluate(() => new Promise(res => { const r = indexedDB.open('firebaseLocalStorageDb');
  r.onsuccess = () => { const a = r.result.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').getAll(); a.onsuccess = () => res(a.result.find(x => x.value?.uid)?.value.uid); }; }));
// 講習を終え、運営の種 s3 を、立ち位置のすぐ右下（52, 51）に置く。日付は 1 日進めておく
await fetch(`${FS}/users/${me}?updateMask.fieldPaths=tutorial&updateMask.fieldPaths=introSeen&updateMask.fieldPaths=metGranny&updateMask.fieldPaths=dummies&updateMask.fieldPaths=refillDate`, {
  method: 'PATCH', headers: OWNER, body: JSON.stringify({ fields: { tutorial: { integerValue: 3 }, introSeen: { booleanValue: true }, metGranny: { booleanValue: true },
    refillDate: { stringValue: '2999-01-01' }, dummies: { mapValue: { fields: { s3: { mapValue: { fields: { x: { integerValue: 52 }, y: { integerValue: 51 } } } } } } } } }) });
await page.evaluate(() => localStorage.setItem('sabaku-dev-days', '1'));
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => document.querySelector('#btnPlant').textContent.length > 0);
await page.waitForTimeout(2500);
const thanked = async () => (await (await fetch(`${FS}/users/${me}`, { headers: OWNER })).json()).fields?.sampleLetters?.mapValue?.fields?.s3?.mapValue?.fields?.thanked?.booleanValue === true;

await page.mouse.click(285, 357);
await page.locator('#tL').waitFor({ state: 'visible', timeout: 15000 });
await page.fill('#tL', '小さなごほうび、すてきですね。');
await page.click('#ok');
const t0 = Date.now();
// 水やりの演出（芽を大きく映すところまで）のあいだは、ありがとうが返らない
let at = 0;
for (let i = 0; i < 160 && !at; i++) { await page.waitForTimeout(250); if (await thanked()) at = Date.now() - t0; }
console.log(`水をあげてから、ありがとう（花）まで ${(at / 1000).toFixed(1)} 秒`);
check(at > 0, '日付を進めていれば、ありがとうが返って花が咲く');
check(at >= 14000, '芽が出るのと同時には咲かない（水やりの演出のあと 10 秒待つ）');
check(at < 30000, '1 分おきの確認を待たずに、10 秒たったら咲く');
await page.evaluate(() => localStorage.removeItem('sabaku-dev-days'));
await b.close();
console.log(failed ? '\nNG があります' : '\nすべて OK');
process.exit(failed ? 1 : 0);
