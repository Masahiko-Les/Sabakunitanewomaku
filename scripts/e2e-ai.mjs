// AI（デモ版）の画面の確認：
// ① 種を蒔くと、AI の手紙が届いてお知らせが出る。自分の種のシートに「AI からの手紙」として出て、ありがとうを返せる
// ② 運営の種に書いた手紙にありがとうが返ったあと、その種のシートに AI のひと言が出る
// 前提：npm run emulators と、VITE_USE_AI=true AI_MOCK=true npx vite --port 5174
// 実行：node scripts/e2e-ai.mjs [http://localhost:5174]（スクリーンショットは screenshots/ai-*.png）
import { chromium } from '@playwright/test';
import { newContext } from './skip-opening.mjs';
import { sowSeed } from './plant-talk.mjs';

const URL = process.argv[2] || 'http://localhost:5174';
const FS = 'http://127.0.0.1:8080/v1/projects/demo-sabaku/databases/(default)/documents';
const OWNER = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const W = 390, H = 780;

let failed = false;
const check = (c, m) => { console.log(c ? 'OK:' : 'NG:', m); if (!c) failed = true; };
async function waitFor(fn, ms = 15000) { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await new Promise(r => setTimeout(r, 300)); } return false; }

const browser = await chromium.launch();
const page = await (await newContext(browser, { viewport: { width: W, height: H }, deviceScaleFactor: 2, keepNotice: true })).newPage();
page.on('pageerror', e => console.log('[pageerror]', e.message));
await page.goto(URL, { waitUntil: 'load' });
await page.locator('#sheet.on').waitFor({ timeout: 15000 });
const uid = await page.evaluate(() => new Promise(res => {
  const req = indexedDB.open('firebaseLocalStorageDb');
  req.onsuccess = () => { const a = req.result.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').getAll();
    a.onsuccess = () => res(a.result.find(r => r.value?.uid)?.value.uid || null); };
}));
// 講習を終え、運営の種 s3 に手紙を書いてありがとうが返った状態にする
const xy = (x, y) => ({ mapValue: { fields: { x: { integerValue: x }, y: { integerValue: y } } } });
await fetch(`${FS}/users/${uid}?updateMask.fieldPaths=tutorial&updateMask.fieldPaths=introSeen&updateMask.fieldPaths=metGranny&updateMask.fieldPaths=dummies&updateMask.fieldPaths=sampleLetters&updateMask.fieldPaths=refillDate`, {
  method: 'PATCH', headers: OWNER, body: JSON.stringify({ fields: {
    tutorial: { integerValue: 3 }, introSeen: { booleanValue: true }, metGranny: { booleanValue: true },
    refillDate: { stringValue: new Date().toISOString().slice(0, 10) },
    dummies: { mapValue: { fields: { s3: xy(53, 47) } } },
    sampleLetters: { mapValue: { fields: { s3: { mapValue: { fields: { text: { stringValue: '小さなごほうび、すてきですね。' }, t: { integerValue: 1 }, thanked: { booleanValue: true } } } } } } } } }) });
await fetch(`${FS}/aiReplies/${uid}/items/s3`, { method: 'PATCH', headers: OWNER, body: JSON.stringify({ fields: { text: { stringValue: 'お手紙、ありがとう。\n「すてき」というひと言が、そっと届きました。' } } }) });
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => document.querySelector('#btnPlant').textContent.length > 0);
await page.waitForTimeout(2500);

// ① 種を蒔く → AI の手紙が届く
await page.mouse.click(285, 309); await page.waitForTimeout(3500);
await sowSeed(page, '人前で話すと、声がふるえる。', '深呼吸をしてから話すようにしている。');
check(await waitFor(() => page.evaluate(() => !!document.querySelector('#notice.on'))), '蒔いた直後に、手紙が届いたお知らせが出る');
await page.screenshot({ path: 'screenshots/ai-notice.png' });
await page.click('#noticeGo'); await page.waitForTimeout(1200);
const body = await page.textContent('#sheetBody');
check(body.includes('AIからの手紙') && !body.includes('誰かからの手紙'), '自分の種のシートに「AIからの手紙」と出る');
check(body.includes('ローカル確認用の手紙'), 'AI の手紙の本文が出る');
await page.screenshot({ path: 'screenshots/ai-letter.png' });
await page.locator('#sheetBody [data-thx]').first().click(); await page.waitForTimeout(800);
check((await page.textContent('#sheetBody')).includes('ありがとうを返しました') || !(await page.evaluate(() => !!document.querySelector('#sheet.on'))), 'AI の手紙にありがとうを返せる');
await page.waitForTimeout(3000);
await page.evaluate(() => document.querySelector('.scrim')?.click()); await page.waitForTimeout(500);

// ② 運営の種のシートに、AI のひと言が出る
await page.click('#btnMine'); await page.waitForTimeout(600);
await page.click('[data-go="s3"]'); await page.waitForTimeout(1500);
const b2 = await page.textContent('#sheetBody');
check(b2.includes('AIからのひと言') && b2.includes('そっと届きました'), '運営の種のシートに「AIからのひと言」が出る');
await page.screenshot({ path: 'screenshots/ai-reply.png' });

await browser.close();
console.log(failed ? '\nNG があります' : '\nすべて OK');
process.exit(failed ? 1 : 0);
