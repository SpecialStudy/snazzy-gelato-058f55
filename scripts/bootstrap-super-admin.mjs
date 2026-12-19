#!/usr/bin/env node
/**
 * Create or promote an AndroDex super administrator.
 *
 * Usage:
 *   SUPABASE_URL / NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY must be set.
 *   npm run bootstrap:admin -- --email admin@example.com --password "StrongPass123" --name "Admin Name"
 *
 * Options:
 *   --email <addr>      Required. Login email of the super admin.
 *   --password <pass>   Required. Minimum 8 characters.
 *   --name <full name>  Optional (defaults to the email local-part).
 *
 * Environment variables are read from the process and, when missing, from
 * `.env.local` in the project root. The service role key is never printed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.resolve(__dirname, '..', '.env.local');

function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  const text = fs.readFileSync(file, 'utf8');
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) {
      args[key] = 'true';
    } else {
      args[key] = next;
      i += 1;
    }
  }
  return args;
}

async function findUserByEmail(admin, email) {
  const perPage = 200;
  for (let page = 1; page <= 50; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) throw error;
    const users = data?.users ?? [];
    const match = users.find((u) => (u.email ?? '').toLowerCase() === email.toLowerCase());
    if (match) return match;
    if (users.length < perPage) return null;
  }
  return null;
}

async function main() {
  loadEnvFile(envPath);
  const args = parseArgs(process.argv.slice(2));

  const email = String(args.email ?? process.env.SUPER_ADMIN_EMAIL ?? '').trim().toLowerCase();
  const password = String(args.password ?? process.env.SUPER_ADMIN_PASSWORD ?? '');
  const explicitName = String(args.name ?? process.env.SUPER_ADMIN_NAME ?? '').trim();

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Provide a valid email with --email <addr>.');
  }
  if (password.length < 8) {
    throw new Error('Provide a password of at least 8 characters with --password <pass>.');
  }

  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '');
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!url || !serviceKey) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY. Set them in .env.local or the environment.',
    );
  }

  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const fullName = (explicitName || email.split('@')[0]).slice(0, 120);
  if (fullName.length < 2) {
    throw new Error('Full name must be at least 2 characters. Pass --name "Full Name".');
  }

  const existing = await findUserByEmail(admin, email);
  let userId;
  let action;

  if (existing) {
    const appMeta = { ...(existing.app_metadata ?? {}), role: 'super_admin' };
    const userMeta = { ...(existing.user_metadata ?? {}), full_name: fullName };
    const { data, error } = await admin.auth.admin.updateUserById(existing.id, {
      password,
      email_confirm: true,
      app_metadata: appMeta,
      user_metadata: userMeta,
    });
    if (error) throw error;
    userId = data.user.id;
    action = 'updated';
  } else {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: { role: 'super_admin' },
      user_metadata: { full_name: fullName, preferred_language: 'uz' },
    });
    if (error) throw error;
    userId = data.user.id;
    action = 'created';
  }

  // The auth trigger creates the profile on insert; make sure it is promoted
  // and active even for pre-existing accounts. Service role bypasses RLS and
  // the profile guard trigger.
  const { data: updatedProfile, error: profileError } = await admin
    .from('profiles')
    .update({ role: 'super_admin', is_active: true, full_name: fullName })
    .eq('id', userId)
    .select('id')
    .maybeSingle();

  if (profileError) throw profileError;

  if (!updatedProfile) {
    const { error: insertError } = await admin.from('profiles').insert({
      id: userId,
      full_name: fullName,
      email,
      role: 'super_admin',
      is_active: true,
    });
    if (insertError) throw insertError;
  }

  console.log(`Super administrator ${action}: ${email} (${userId})`);
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[bootstrap-super-admin] ${message}`);
  process.exitCode = 1;
});
