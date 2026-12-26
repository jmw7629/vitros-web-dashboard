// The shipped sign-in screen and role provider ask for a sign-in once each day. Synthetic auth, controlled clock.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { build, normalizePath } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { chromium } from 'playwright';

const root = process.cwd();
const src = file => JSON.stringify(normalizePath(path.join(root, 'src', file)));
const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'daily-sign-in-'));
fs.symlinkSync(path.join(root, 'node_modules'), path.join(dir, 'node_modules'), 'junction');
fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><html class="dark"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/entry.tsx"></script></body></html>');
fs.writeFileSync(path.join(dir, 'style.css'), `@import ${src('index.css')};@source ${src('')};`);
fs.writeFileSync(path.join(dir, 'entry.tsx'), `import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';
import{RoleProvider,useRole}from${src('hooks/useRole.tsx')};import{RoleLogin}from${src('pages/RoleLogin.tsx')};import'./style.css';
function App(){const{role}=useRole();return role?<main><h1>Dashboard for {role}</h1><textarea aria-label="Draft"/></main>:<RoleLogin/>;}
createRoot(document.getElementById('root')!).render(<MemoryRouter><RoleProvider><App/></RoleProvider></MemoryRouter>);`);
fs.writeFileSync(path.join(dir, 'mock.tsx'), `import{useSyncExternalStore}from'react';
let user=localStorage.getItem('test-session')?{role:'engineer'}:null;const listeners=new Set();window.__signOuts=0;
const set=next=>{user=next;next?localStorage.setItem('test-session','1'):localStorage.removeItem('test-session');listeners.forEach(l=>l());};
export const useQuery=()=>useSyncExternalStore(l=>{listeners.add(l);return()=>listeners.delete(l);},()=>user);
const actions={signIn:async()=>{set({role:'engineer'});return{signingIn:true};},signOut:async()=>{window.__signOuts++;if(window.__offline)throw Error('offline');set(null);}};
export const useAuthActions=()=>actions;export const useConfig=()=>({publishedValues:new Map()});export const api={auth:{currentUser:'currentUser'}};`);
await build({ root: dir, configFile: false, logLevel: 'warn', plugins: [{ name: 'mock-auth', enforce: 'pre', resolveId(source) { if (['convex/react', '@convex-dev/auth/react'].includes(source) || source.endsWith('/_generated/api') || source.endsWith('/hooks/useConfig')) return path.join(dir, 'mock.tsx'); } }, react(), tailwind()], resolve: { alias: { '@': path.join(root, 'src') } } });
const types = { '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html' };
const server = http.createServer((req, res) => { const file = path.join(dir, 'dist', req.url === '/' ? 'index.html' : req.url); if (!fs.existsSync(file)) { res.writeHead(404); res.end(); return; } res.setHeader('Content-Type', types[path.extname(file)] ?? 'application/octet-stream'); fs.createReadStream(file).pipe(res); });
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const artifacts = path.resolve('.verification/daily-sign-in');
fs.mkdirSync(artifacts, { recursive: true });
const browser = await chromium.launch({ headless: true, ...(process.env.REM_BROWSER_EXECUTABLE_PATH ? { executablePath: process.env.REM_BROWSER_EXECUTABLE_PATH } : {}) });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.clock.install({ time: new Date(2026, 8, 17, 9, 0) });
  const url = `http://127.0.0.1:${server.address().port}/`;
  const login = page.getByRole('heading', { name: 'Daily login' });
  const dashboard = page.getByRole('heading', { name: 'Dashboard for engineer' });
  const signIn = async () => { await page.getByRole('button', { name: /^Engineer/ }).click(); await page.getByLabel('Employee Initials').last().fill('TE'); await page.getByRole('button', { name: 'Continue' }).click(); await dashboard.waitFor(); };

  // A session from before today does not open the dashboard and is ended.
  await page.goto(url);
  await page.evaluate(() => localStorage.setItem('test-session', '1'));
  await page.reload();
  await login.waitFor();
  assert.equal(await dashboard.count(), 0);
  await page.waitForFunction(() => window.__signOuts === 1 && !localStorage.getItem('test-session'));
  await page.screenshot({ path: path.join(artifacts, 'daily-login-390.png') });
  // Signing in lasts the rest of the day, across reloads.
  await signIn();
  assert.equal(await page.evaluate(() => window.__signOuts), 1);
  await page.clock.setFixedTime(new Date(2026, 8, 17, 23, 58));
  await page.reload();
  await dashboard.waitFor();
  assert.equal(await page.evaluate(() => window.__signOuts), 0);
  // After midnight, typed work is left alone; once it is cleared the sign-in screen returns.
  await page.getByLabel('Draft').fill('unsaved note');
  await page.clock.setFixedTime(new Date(2026, 8, 18, 0, 5));
  const comeBack = () => page.evaluate(() => { window.dispatchEvent(new Event('focus')); });
  await comeBack();
  assert.equal(await page.getByLabel('Draft').inputValue(), 'unsaved note');
  await page.getByLabel('Draft').fill('');
  await page.evaluate(() => { window.__offline = true; });
  await comeBack();
  await login.waitFor();
  // Even if ending the old session failed, a new sign-in is required and works.
  assert.equal(await dashboard.count(), 0);
  await signIn();
  assert.deepEqual(errors, []);
  console.log('Daily sign-in: stale session, once a day, reload, midnight, unsaved work and offline sign-out passed.');
} finally { await browser.close(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); }
