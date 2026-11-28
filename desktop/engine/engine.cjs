// engine.cjs — موتور محلی آرام: Postgres جاسازی‌شده + مگر + سید + سرور مستقل
// بدون وابستگی به Electron؛ هم در selftest و هم در main.cjs استفاده می‌شود
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const net = require('net');

const DEFAULT_ADMIN = {
  mobile: '09045079825',
  password: 'Aram@1404',
  name: 'مدیر رستوران',
};

class Engine {
  constructor(opts) {
    this.resourcesDir = opts.resourcesDir;
    this.modulesDir = opts.modulesDir;
    this.dataDir = opts.dataDir;
    this.port = opts.port || 3742;
    this.pgPort = opts.pgPort || 3743;
    this.server = null;
    this.pg = null;
    this.stopping = false;
    this.serverRetries = 0;
  }

  log(msg) {
    const line = `[${new Date().toISOString()}] ${msg}`;
    try {
      fs.mkdirSync(path.join(this.dataDir, 'logs'), { recursive: true });
      fs.appendFileSync(path.join(this.dataDir, 'logs', 'engine.log'), line + '\n');
    } catch (_) {}
    console.log('[engine]', msg);
  }

  requireMod(name) {
    const { createRequire } = require('module');
    const req = createRequire(path.join(this.modulesDir, 'index.js'));
    return req(name);
  }

  readOrCreateJwt() {
    const envFile = path.join(this.dataDir, 'env.json');
    try {
      const j = JSON.parse(fs.readFileSync(envFile, 'utf8'));
      if (j.jwtSecret) return j.jwtSecret;
    } catch (_) {}
    const jwtSecret = crypto.randomBytes(48).toString('hex');
    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.writeFileSync(envFile, JSON.stringify({ jwtSecret }, null, 2), { mode: 0o600 });
    return jwtSecret;
  }

  async start(onPhase) {
    const phase = (m) => { this.log(m); if (onPhase) try { onPhase(m); } catch (_) {} };
    fs.mkdirSync(this.dataDir, { recursive: true });
    this.jwtSecret = this.readOrCreateJwt();

    // ۰) پورت‌ها اشغال نباشند (نمونهٔ نیمه‌اجرای قبلی) — پیام روشن به‌جای خطای خام
    for (const [p, what] of [[this.pgPort, 'پایگاه‌داده'], [this.port, 'برنامه']]) {
      const busy = await new Promise((res) => {
        const s = net.createConnection({ host: '127.0.0.1', port: p });
        s.on('connect', () => { s.destroy(); res(true); });
        s.on('error', () => res(false));
        setTimeout(() => { try { s.destroy(); } catch (_) {} res(false); }, 1200);
      });
      if (busy) throw new Error(
        `پورت ${p} (${what}) اشغال است. احتمالاً یک نسخهٔ نیمه‌اجرای آرام باز مانده. ` +
        `از منوی سینی «خروج کامل» بزنید، اگر نبود یک‌بار سیستم را خاموش/روشن کنید و دوباره اجرا کنید.`);
    }

    // ۱) دیتابیس محلی
    const EP = this.requireMod('embedded-postgres');
    const EmbeddedPostgres = EP.default || EP;
    const dbDir = path.join(this.dataDir, 'pgdata');
    phase('راه‌اندازی پایگاه دادهٔ محلی…');
    this.pg = new EmbeddedPostgres({
      databaseDir: dbDir,
      user: 'aram',
      password: 'aram',
      port: this.pgPort,
      persistent: true,
      onError: (m) => this.log('pg-err: ' + m),
      onLog: (m) => this.log('pg: ' + m),
    });
    if (!fs.existsSync(path.join(dbDir, 'PG_VERSION'))) {
      phase('نخستین اجرا: آماده‌سازی پایگاه داده…');
      await this.pg.initialise();
    }
    await this.pg.start();
    const { Client } = this.requireMod('pg');
    const check = new Client({ connectionString: `postgres://aram:aram@127.0.0.1:${this.pgPort}/postgres` });
    await check.connect();
    const r = await check.query(`SELECT 1 FROM pg_database WHERE datname='aram'`);
    if (r.rowCount === 0) await check.query(`CREATE DATABASE aram`);
    await check.end();
    this.databaseUrl = `postgres://aram:aram@127.0.0.1:${this.pgPort}/aram`;
    phase('پایگاه داده آماده است');

    // ۲) مگر (ساختار جداول)
    phase('به‌روزرسانی ساختار جداول…');
    await this.applyMigrations();
    phase('ساختار جداول آماده است');

    // ۳) سید اولین مدیر
    await this.seedIfEmpty();

    // ۴) سرور برنامه
    phase('اجرای برنامهٔ آرام…');
    await this.startServer();
    phase('آرام آماده است');
  }

  async applyMigrations() {
    const migDir = path.join(this.resourcesDir, 'prisma-migrations');
    const files = fs.readdirSync(migDir).filter((f) => f.endsWith('.sql')).sort()
      .map((f) => ({ name: f.replace(/\.sql$/, ''), file: path.join(migDir, f) }));
    const { Client } = this.requireMod('pg');
    const c = new Client({ connectionString: this.databaseUrl });
    await c.connect();
    await c.query(`CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
      id VARCHAR(36) PRIMARY KEY,
      checksum VARCHAR(64) NOT NULL,
      finished_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      migration_name VARCHAR(255) NOT NULL,
      applied_steps_count INTEGER NOT NULL DEFAULT 1
    )`);
    const seen = new Set((await c.query(`SELECT migration_name FROM "_prisma_migrations"`)).rows.map((x) => x.migration_name));
    for (const m of files) {
      if (seen.has(m.name)) continue;
      const sql = fs.readFileSync(m.file, 'utf8');
      const checksum = crypto.createHash('sha256').update(sql).digest('hex');
      this.log('migrate: ' + m.name);
      await c.query('BEGIN');
      try {
        await c.query(sql);
        await c.query(
          `INSERT INTO "_prisma_migrations" (id, checksum, migration_name) VALUES ($1,$2,$3)`,
          [crypto.randomUUID(), checksum, m.name]
        );
        await c.query('COMMIT');
      } catch (err) {
        await c.query('ROLLBACK');
        throw new Error(`مگر ناموفق در ${m.name}: ${err.message}`);
      }
    }
    await c.end();
  }

  async seedIfEmpty() {
    const { Client } = this.requireMod('pg');
    const argon2 = this.requireMod('@node-rs/argon2');
    const c = new Client({ connectionString: this.databaseUrl });
    await c.connect();
    const n = (await c.query(`SELECT COUNT(*)::int AS n FROM "User"`)).rows[0].n;
    if (n === 0) {
      this.log('seed: ایجاد حساب مدیر نخست');
      const hash = await argon2.hash(DEFAULT_ADMIN.password, { memoryCost: 19456, timeCost: 2, parallelism: 1 });
      await c.query(
        `INSERT INTO "User" ("id","email","mobile","name","passwordHash","role","createdAt","updatedAt")
         VALUES (gen_random_uuid(), $1, $2, $3, $4, 'ADMIN', now(), now())`,
        [`${DEFAULT_ADMIN.mobile}@mobile.aram.local`, DEFAULT_ADMIN.mobile, DEFAULT_ADMIN.name, hash]
      );
    }
    await c.end();
  }

  startServer() {
    const serverJs = path.join(this.resourcesDir, 'app-server', 'server.js');
    const serverLog = path.join(this.dataDir, 'logs', 'server.log');
    return new Promise((resolve, reject) => {
      const spawnServer = () => {
        this.server = spawn(process.execPath, [serverJs], {
          env: {
            ...process.env,
            ELECTRON_RUN_AS_NODE: '1',
            NODE_ENV: 'production',
            PORT: String(this.port),
            HOSTNAME: '127.0.0.1',
            DATABASE_URL: this.databaseUrl,
            JWT_SECRET: this.jwtSecret,
          },
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        const stream = fs.createWriteStream(serverLog, { flags: 'a' });
        this.server.stdout.pipe(stream);
        this.server.stderr.pipe(stream);
        this.server.on('exit', (code, sig) => {
          this.log(`server exited code=${code} sig=${sig}`);
          if (!this.stopping && this.serverRetries < 3) {
            this.serverRetries++;
            this.log(`respawn تلاش ${this.serverRetries}/3`);
            setTimeout(spawnServer, 1500);
          }
        });
      };
      spawnServer();
      // انتظار برای پاسخ سرور
      const t0 = Date.now();
      const poll = async () => {
        while (Date.now() - t0 < 120000) {
          if (this.stopping) return reject(new Error('stop during boot'));
          try {
            const res = await fetch(`http://127.0.0.1:${this.port}/login`, { redirect: 'manual' });
            if (res.status >= 200 && res.status < 400) return resolve();
          } catch (_) {}
          await new Promise((r) => setTimeout(r, 600));
        }
        reject(new Error('سرور پس از ۱۲۰ ثانیه بالا نیامد — لاگ: ' + serverLog));
      };
      poll();
    });
  }

  async stop() {
    if (this.stopping) return;
    this.stopping = true;
    const kill = (p) => new Promise((res) => {
      if (!p || p.exitCode !== null || p.killed) return res();
      p.once('exit', res);
      p.kill('SIGTERM');
      setTimeout(() => { try { p.kill('SIGKILL'); } catch (_) {} res(); }, 3000);
    });
    await kill(this.server);
    try { if (this.pg) await this.pg.stop(); } catch (_) {}
    this.log('engine stopped cleanly');
  }
}

module.exports = { Engine, DEFAULT_ADMIN };
