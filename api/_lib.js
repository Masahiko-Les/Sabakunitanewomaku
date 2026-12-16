// api/ の関数で共通に使うもの（Vercel ではファイル名が _ で始まるものは URL にならない）
// - Firebase Admin：匿名ログインの ID トークンを確かめ、ルールを通さずに AI の手紙を書き込む
// - Claude API：手紙とひと言を書く
// 秘密の値（ANTHROPIC_API_KEY / FIREBASE_SERVICE_ACCOUNT）はサーバーの環境変数にだけ置く。VITE_ を付けない
import Anthropic from '@anthropic-ai/sdk';
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { CRISIS } from '../src/shared.js';

export { FieldValue, CRISIS };

const env = process.env;
export const MODEL = 'claude-opus-5-5';
// 使いすぎを防ぐ上限：1 人 1 日に AI を呼べる回数と、アプリ全体で 1 日に呼べる回数
export const PER_USER_DAILY = Number(env.AI_PER_USER_DAILY) || 10;
export const TOTAL_DAILY = Number(env.AI_TOTAL_DAILY) || 300;

function admin() {
  if (!getApps().length) {
    // Emulator（ローカル）：FIRESTORE_EMULATOR_HOST / FIREBASE_AUTH_EMULATOR_HOST があれば鍵なしでつながる
    if (env.FIRESTORE_EMULATOR_HOST) initializeApp({ projectId: env.FIREBASE_PROJECT_ID || 'demo-sabaku' });
    else {
      const raw = env.FIREBASE_SERVICE_ACCOUNT;
      if (!raw) throw new ConfigError('FIREBASE_SERVICE_ACCOUNT が設定されていません');
      let sa;
      try { sa = JSON.parse(raw); } catch (e) { throw new ConfigError('FIREBASE_SERVICE_ACCOUNT が JSON として読めません'); }
      initializeApp({ credential: cert(sa) });
    }
  }
}

// 設定のまちがい（環境変数がない など）。原因をログと返事に出す（値そのものは出さない）
class ConfigError extends Error {}

/** 関数の本体を包む：思わぬエラーでも、ログに原因を残して 500 を返す */
export const handle = fn => async request => {
  try { return await fn(request); }
  catch (e) {
    console.error('[api]', e instanceof ConfigError ? e.message : (e.stack || e.message));
    return json({ error: 'server', reason: e instanceof ConfigError ? e.message : 'unexpected' }, 500);
  }
};
export function db() { admin(); return getFirestore(); }

/** Authorization: Bearer <ID トークン> を確かめて uid を返す。だめなら null */
export async function verify(request) {
  admin();
  const m = /^Bearer (.+)$/.exec(request.headers.get('authorization') || '');
  if (!m) return null;
  try { return (await getAuth().verifyIdToken(m[1])).uid; } catch (e) { console.error("[verify]", e.message); return null; }
}

export const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

// 日付は日本時間で数える
export const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

/** 1 日の上限を数える（1 人ごとと全体）。上限を超えていたら false */
export async function takeQuota(uid) {
  const d = db(), day = today();
  const userRef = d.doc(`aiUsage/${uid}`), totalRef = d.doc(`aiDaily/${day}`);
  return d.runTransaction(async tx => {
    const [u, t] = await Promise.all([tx.get(userRef), tx.get(totalRef)]);
    const uc = u.exists && u.data().date === day ? u.data().count : 0;
    const tc = t.exists ? t.data().count : 0;
    if (uc >= PER_USER_DAILY || tc >= TOTAL_DAILY) return false;
    tx.set(userRef, { date: day, count: uc + 1 });
    tx.set(totalRef, { count: tc + 1 });
    return true;
  });
}

/** 書いた文章を確かめる：空でない・300 字まで・10 行まで・危機的な言葉を含まない */
export function okText(t, max = 300, lines = 10) {
  return typeof t === 'string' && t.trim().length > 0 && t.length <= max && t.split('\n').length <= lines && !CRISIS.test(t);
}

/**
 * Claude に書いてもらう。返事は JSON（schema に合う形）。
 * 断られた・形が合わない・API のエラーのときは null（呼んだ側は、何も届けないで終える）。
 * AI_MOCK=true のときは API を呼ばず、mock() の結果を返す（ローカルの動作確認用）
 */
export async function ask({ system, user, schema, mock }) {
  if (env.AI_MOCK === 'true') return mock();
  if (!env.ANTHROPIC_API_KEY) throw new ConfigError('ANTHROPIC_API_KEY が設定されていません');
  const client = new Anthropic();
  try {
    const res = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 8000,
      // 安全のために断られたときは、別のモデルで書き直してもらう
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
      system,
      messages: [{ role: 'user', content: user }],
    });
    console.log('[ask] tokens in/out', res.usage.input_tokens, res.usage.output_tokens);
    if (res.stop_reason !== 'end_turn') { console.error('[ask] stop_reason', res.stop_reason, res.stop_details); return null; }
    const text = res.content.filter(b => b.type === 'text').map(b => b.text).join('');
    return JSON.parse(text);
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) console.error('[ask] rate limited');
    else if (e instanceof Anthropic.APIError) console.error('[ask] API error', e.status, e.message);
    else console.error('[ask]', e);
    return null;
  }
}
