import 'dotenv/config';
import { createHash, randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import express from 'express';
import cookieParser from 'cookie-parser';
import { z } from 'zod';
import { getPool } from './db.js';
import {
  AuthedRequest,
  clearAuthCookie,
  hashPassword,
  requireAuth,
  setAuthCookie,
  signToken,
  verifyPassword,
} from './auth.js';

const FONTS = ['serif', 'hand', 'sans', 'mono'] as const;
const SIZES = ['small', 'medium', 'large'] as const;

const app = express();
app.use(express.json({ limit: '3mb' }));
app.use(cookieParser());

/* ---------- validation ---------- */

const signupSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(255),
  password: z.string().min(10).max(200),
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

const entrySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  content: z.string().max(200_000),
  fontFamily: z.enum(FONTS),
  fontSize: z.enum(SIZES),
});

const contactSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(254),
  message: z.string().trim().min(1).max(5000),
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email().max(255),
});

const resetPasswordSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/),
  password: z.string().min(10).max(200),
});

interface ContactMailer {
  createTransport(options: {
    service: 'gmail';
    auth: { user: string; pass: string };
  }): {
    sendMail(message: {
      from: { name: string; address: string };
      to: string;
      replyTo?: string;
      subject: string;
      text: string;
    }): Promise<unknown>;
  };
}

const contactAttempts = new Map<string, { count: number; resetAt: number }>();

function createGmailTransporter() {
  const user = process.env.GMAIL_SMTP_USER;
  const password = process.env.GMAIL_APP_PASSWORD;
  if (!user || !password) return null;

  const req = createRequire(
    typeof __filename !== 'undefined' ? __filename : `${process.cwd()}/`,
  );
  const nodemailer = req('nodemailer') as ContactMailer;

  return {
    user,
    transporter: nodemailer.createTransport({
      service: 'gmail',
      auth: { user, pass: password.replace(/\s/g, '') },
    }),
  };
}

function isContactRateLimited(ip: string) {
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const attempt = contactAttempts.get(ip);
  if (!attempt || attempt.resetAt <= now) {
    contactAttempts.set(ip, { count: 1, resetAt: now + windowMs });
    return false;
  }
  if (attempt.count >= 5) return true;
  attempt.count += 1;
  return false;
}

app.post('/api/contact', async (req, res) => {
  const parsed = contactSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter your name, a valid email address, and a message.' });
    return;
  }

  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  if (isContactRateLimited(ip)) {
    res.status(429).json({ error: 'Too many messages. Please try again later.' });
    return;
  }

  const recipient = process.env.CONTACT_TO || 'prakharsingh20031224@gmail.com';
  try {
    const mailer = createGmailTransporter();
    if (!mailer) {
      res.status(503).json({ error: 'Email delivery is not configured on the server yet.' });
      return;
    }
    await mailer.transporter.sendMail({
      from: { name: 'Dear Diary', address: mailer.user },
      to: recipient,
      replyTo: parsed.data.email,
      subject: 'Dear Diary help request',
      text: `Name: ${parsed.data.name}\nEmail: ${parsed.data.email}\n\n${parsed.data.message}`,
    });
    res.status(202).json({ ok: true });
  } catch (error) {
    console.error('Contact email delivery failed', error);
    res.status(502).json({ error: 'Your message could not be sent. Please try again later.' });
  }
});

app.post('/api/auth/forgot-password', async (req, res) => {
  const parsed = forgotPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid email address.' });
    return;
  }

  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  if (isContactRateLimited(ip)) {
    res.status(429).json({ error: 'Too many requests. Please try again later.' });
    return;
  }

  try {
    const mailer = createGmailTransporter();
    if (!mailer) {
      res.status(503).json({ error: 'Email delivery is not configured on the server yet.' });
      return;
    }

    const appUrl = new URL(process.env.APP_BASE_URL || 'http://localhost:5173');
    if (appUrl.protocol !== 'http:' && appUrl.protocol !== 'https:') {
      throw new Error('APP_BASE_URL must use HTTP or HTTPS.');
    }

    const pool = getPool();
    const { rows } = await pool.query(
      'SELECT email FROM users WHERE lower(email) = lower($1)',
      [parsed.data.email],
    );
    if (rows[0]) {
      const token = randomBytes(32).toString('hex');
      const tokenHash = createHash('sha256').update(token).digest('hex');
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
      await pool.query('DELETE FROM password_reset_tokens WHERE email = $1', [rows[0].email]);
      await pool.query(
        'INSERT INTO password_reset_tokens (token_hash, email, expires_at) VALUES ($1, $2, $3)',
        [tokenHash, rows[0].email, expiresAt],
      );

      const resetUrl = new URL('/', appUrl);
      resetUrl.searchParams.set('resetToken', token);
      resetUrl.hash = 'reset-password';

      try {
        await mailer.transporter.sendMail({
          from: { name: 'Dear Diary', address: mailer.user },
          to: rows[0].email,
          subject: 'Reset your Dear Diary password',
          text: `Use this one-time link to choose a new password. It expires in one hour:\n\n${resetUrl.toString()}\n\nIf you did not request this, you can ignore this email.`,
        });
      } catch (error) {
        await pool.query('DELETE FROM password_reset_tokens WHERE token_hash = $1', [tokenHash]);
        throw error;
      }
    }

    res.json({ ok: true });
  } catch (error) {
    console.error('Password reset email delivery failed', error);
    res.status(502).json({ error: 'Could not send the reset email. Please try again later.' });
  }
});

app.post('/api/auth/reset-password', async (req, res) => {
  const parsed = resetPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'The reset link or new password is invalid.' });
    return;
  }

  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  if (isContactRateLimited(ip)) {
    res.status(429).json({ error: 'Too many requests. Please try again later.' });
    return;
  }

  const tokenHash = createHash('sha256').update(parsed.data.token).digest('hex');
  const client = await getPool().connect();
  let transactionStarted = false;
  try {
    const candidate = await client.query(
      'SELECT email FROM password_reset_tokens WHERE token_hash = $1 AND expires_at > now()',
      [tokenHash],
    );
    if (!candidate.rows[0]) {
      res.status(400).json({ error: 'This reset link is invalid or expired.' });
      return;
    }

    const passwordHash = await hashPassword(parsed.data.password);
    await client.query('BEGIN');
    transactionStarted = true;
    const { rows } = await client.query(
      `DELETE FROM password_reset_tokens
       WHERE token_hash = $1 AND expires_at > now()
       RETURNING email`,
      [tokenHash],
    );
    if (!rows[0]) {
      await client.query('ROLLBACK');
      transactionStarted = false;
      res.status(400).json({ error: 'This reset link is invalid or expired.' });
      return;
    }

    const updated = await client.query(
      'UPDATE users SET password = $1 WHERE lower(email) = lower($2) RETURNING id',
      [passwordHash, rows[0].email],
    );
    if (!updated.rowCount) {
      await client.query('ROLLBACK');
      transactionStarted = false;
      res.status(400).json({ error: 'This reset link is invalid or expired.' });
      return;
    }

    await client.query('DELETE FROM password_reset_tokens WHERE lower(email) = lower($1)', [rows[0].email]);
    await client.query('COMMIT');
    transactionStarted = false;
    res.json({ ok: true });
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('Password reset transaction rollback failed', rollbackError);
      }
    }
    console.error('Password reset failed', error);
    res.status(500).json({ error: 'Could not reset the password. Please try again.' });
  } finally {
    client.release();
  }
});

/* ---------- auth ---------- */

app.post('/api/auth/signup', async (req, res) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten() });
    return;
  }
  const { name, email, password } = parsed.data;

  try {
    const pool = getPool();
    const exists = await pool.query('SELECT 1 FROM users WHERE email = $1', [email]);
    if (exists.rowCount) {
      res.status(409).json({ error: 'An account with that email already exists' });
      return;
    }

    const hash = await hashPassword(password);
    const { rows } = await pool.query(
      `INSERT INTO users (name, email, password)
       VALUES ($1, $2, $3)
       RETURNING id, name, email, created_at::date::text AS "registrationDate"`,
      [name, email, hash],
    );
    const user = rows[0];
    const token = signToken({ id: user.id, email: user.email });
    setAuthCookie(res, token);
    res.status(201).json({ user });
  } catch (err) {
    console.error('signup failed', err);
    res.status(500).json({ error: 'Could not create account' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input' });
    return;
  }
  const { email, password } = parsed.data;

  try {
    const pool = getPool();
    const { rows } = await pool.query(
      'SELECT id, name, email, password, created_at::date::text AS "registrationDate" FROM users WHERE email = $1',
      [email],
    );
    const user = rows[0];
    if (!user || !(await verifyPassword(password, user.password))) {
      res.status(401).json({ error: 'Wrong email or password' });
      return;
    }
    const token = signToken({ id: user.id, email: user.email });
    setAuthCookie(res, token);
    res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        registrationDate: user.registrationDate,
      },
    });
  } catch (err) {
    console.error('login failed', err);
    res.status(500).json({ error: 'Could not log in' });
  }
});

app.post('/api/auth/logout', (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, async (req: AuthedRequest, res) => {
  const { rows } = await getPool().query(
    'SELECT id, name, email, created_at::date::text AS "registrationDate" FROM users WHERE id = $1',
    [req.user!.id],
  );
  if (!rows[0]) {
    res.status(401).json({ error: 'Not authenticated' });
    return;
  }
  res.json({ user: rows[0] });
});

/* ---------- entries (protected) ---------- */

app.get('/api/entries', requireAuth, async (req: AuthedRequest, res) => {
  const { rows } = await getPool().query(
    `SELECT date::text AS date
     FROM entries
     WHERE user_id = $1
       AND date >= (SELECT created_at::date FROM users WHERE id = $1)
     ORDER BY date ASC`,
    [req.user!.id],
  );
  res.json(rows.map((r) => r.date));
});

app.get('/api/entries/:date', requireAuth, async (req: AuthedRequest, res) => {
  const { rows } = await getPool().query(
    `SELECT id, date::text AS date, content,
            font_family AS "fontFamily", font_size AS "fontSize",
            created_at AS "createdAt"
     FROM entries
     WHERE user_id = $1
       AND date = $2
       AND date >= (SELECT created_at::date FROM users WHERE id = $1)`,
    [req.user!.id, req.params.date],
  );
  if (!rows[0]) {
    res.status(404).json({ error: 'No entry' });
    return;
  }
  res.json(rows[0]);
});

app.post('/api/entries', requireAuth, async (req: AuthedRequest, res) => {
  const parsed = entrySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid entry' });
    return;
  }
  const { date, content, fontFamily, fontSize } = parsed.data;
  const pool = getPool();
  const { rows: accountRows } = await pool.query(
    'SELECT created_at::date::text AS date FROM users WHERE id = $1',
    [req.user!.id],
  );
  if (!accountRows[0]) {
    res.status(401).json({ error: 'Not authenticated' });
    return;
  }
  if (date < accountRows[0].date) {
    res.status(400).json({ error: 'Diary dates cannot be before your registration date' });
    return;
  }

  const { rows } = await pool.query(
    `INSERT INTO entries (user_id, date, content, font_family, font_size)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (user_id, date)
     DO UPDATE SET content = EXCLUDED.content,
                   font_family = EXCLUDED.font_family,
                   font_size = EXCLUDED.font_size,
                   updated_at = now()
     RETURNING id, date::text AS date, content,
               font_family AS "fontFamily", font_size AS "fontSize",
               created_at AS "createdAt"`,
    [req.user!.id, date, content, fontFamily, fontSize],
  );
  res.json(rows[0]);
});

/* ---------- Vercel table init + start ---------- */

async function initDb() {
  const pool = getPool();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      token_hash char(64) PRIMARY KEY,
      email text NOT NULL,
      expires_at timestamptz NOT NULL
    )
  `);
  await pool.query(
    'CREATE INDEX IF NOT EXISTS password_reset_tokens_email_idx ON password_reset_tokens (lower(email))',
  );
}

if (process.env.VERCEL === '1') {
  void initDb().catch((error) => {
    console.error('Could not initialize Vercel database tables', error);
  });
} else {
  const PORT = Number(process.env.PORT) || 3001;
  void initDb()
    .then(() => {
      app.listen(PORT, '127.0.0.1', () => {
        console.log(`API on http://localhost:${PORT}`);
      });
    })
    .catch((error) => {
      console.error('Could not initialize the API database', error);
      process.exitCode = 1;
    });
}

export default app;