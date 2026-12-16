// 開発サーバー（npm run dev）でも api/ の関数を動かす。本番では Vercel が api/ をそのまま関数にする
import { defineConfig, loadEnv } from 'vite';

function devApi(env) {
  return {
    name: 'dev-api',
    configureServer(server) {
      // サーバー側の値（VITE_ の付かないもの）を、関数から process.env で読めるようにする
      for (const [k, v] of Object.entries(env)) if (!k.startsWith('VITE_') && !(k in process.env)) process.env[k] = v;
      if (env.VITE_USE_EMULATOR === 'true') {
        process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
        process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099';
        process.env.FIREBASE_PROJECT_ID ||= env.VITE_FIREBASE_PROJECT_ID;
      }
      server.middlewares.use(async (req, res, next) => {
        const m = /^\/api\/([a-z-]+)$/.exec((req.url || '').split('?')[0]);
        if (!m) return next();
        try {
          const mod = await server.ssrLoadModule(`/api/${m[1]}.js`);
          const fn = mod[req.method];
          if (!fn) { res.statusCode = 405; return res.end(); }
          const chunks = [];
          for await (const c of req) chunks.push(c);
          const request = new Request(`http://localhost${req.url}`, {
            method: req.method, headers: req.headers,
            body: req.method === 'GET' || req.method === 'HEAD' ? undefined : Buffer.concat(chunks),
          });
          const r = await fn(request);
          res.statusCode = r.status;
          r.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(Buffer.from(await r.arrayBuffer()));
        } catch (e) { console.error(e); res.statusCode = 500; res.end(); }
      });
    },
  };
}

export default defineConfig(({ mode }) => ({ plugins: [devApi(loadEnv(mode, process.cwd(), ''))] }));
