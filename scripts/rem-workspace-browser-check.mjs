// Desktop-style REM workspace: selection, keyboard, Quick Look, menus, drag, print. Synthetic data only.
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
const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rem-workspace-browser-'));
fs.symlinkSync(path.join(root, 'node_modules'), path.join(dir, 'node_modules'), 'junction');
fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><html class="dark"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/entry.tsx"></script></body></html>');
fs.writeFileSync(path.join(dir, 'style.css'), `@import ${src('index.css')};@source ${src('')};body{background:#0c111b;color:#f1f5f9;margin:0}main{padding:16px;margin:auto}`);
fs.writeFileSync(path.join(dir, 'entry.tsx'), `import React from 'react';import{createRoot}from'react-dom/client';
import{RemWorkboard}from${src('components/vitros/RemWorkboard.tsx')};import{RemDashboard}from${src('pages/rem/RemDashboard.tsx')};import{GanttTimeline}from${src('pages/rem/GanttTimeline.tsx')};import{MorningSnapshot}from${src('pages/rem/MorningSnapshot.tsx')};import'./style.css';
const pages={'#dashboard':<RemDashboard/>,'#gantt':<GanttTimeline/>,'#snapshot':<MorningSnapshot/>};const page=pages[location.hash];
createRoot(document.getElementById('root')!).render(<main style={{maxWidth:page?1100:1800}}>{page??<RemWorkboard initialView="kanban"/>}</main>);`);
fs.writeFileSync(path.join(dir, 'mock.tsx'), `
const keys=['procurementPct','cleaningPct','servicePct','finalLinePct','releaseTestingPct','packagingPct','qaReleasePct','sapReleasePct'];
const labels=['Procurement','Cleaning','Service','Final Line','Release Testing','Packaging','QA Release','SAP Release'];
const ago=days=>new Date(Date.now()-days*864e5).toISOString();
const unit=(n,stage,days,extra={})=>({_id:'u'+n,serialNumber:'SYN-'+String(n).padStart(3,'0'),analyzerType:n%3?'5600':'7600',currentStage:stage<8?labels[stage]:'Complete',isComplete:stage>=8,overallPct:null,daysInStage:null,slaDays:null,productionOrder:9000+n,progressUpdatedAt:days===null?null:ago(days),progressEngineerName:days===null?null:'Test Engineer',stageProgress:Object.fromEntries(keys.map((k,i)=>[k,i<stage?100:i===stage?40:n===2?null:0])),...extra});
const analyzers=[unit(1,2,1),unit(2,2,12,{pendingNotes:[{stage:'Service',count:2}]}),unit(3,0,3),unit(4,4,0.1),unit(5,8,40),unit(6,1,null),unit(7,2,9),unit(8,6,2)];
window.__calls=[];window.__prints=[];window.print=()=>{window.__prints.push(document.querySelector('.rem-print')?.innerText??'');window.dispatchEvent(new Event('afterprint'));};
const directory=[{id:'e1',name:'Test Engineer',initials:'TE'}];
const actions={listTaskNotes:async()=>({notes:[],engineers:directory,canWrite:true}),listEngineers:async()=>directory,
getDetail:async a=>{const u=analyzers.find(x=>x._id===a.recordId);return{record:{id:u._id,serialNumber:u.serialNumber,itemType:u.analyzerType,currentStage:u.currentStage,revision:3,notes:'',progress:{...u.stageProgress},updatedAt:u.progressUpdatedAt,engineerName:u.progressEngineerName},engineers:directory,canWrite:true,history:[{id:'h1',engineerName:'Test Engineer',createdAt:ago(1),stage:u.currentStage,progress:u.stageProgress,notes:'Synthetic history note'}]};},
updateProgress:async a=>{window.__calls.push(a);return{record:{engineerName:'Test Engineer'},createdAt:ago(0)};}};
export const api={remProgressActions:Object.fromEntries(['getDetail','updateProgress','listEngineers','createLvcc','createAnalyzer','correctSerial','listTaskNotes','addTaskNote','acknowledgeTaskNote'].map(n=>[n,n]))};
export const useAction=name=>actions[name];
const core={analyzers,lvccItems:[],weeklyNotes:[],isLoading:false,error:null,refresh:async()=>{}};export const useRemCoreData=()=>core;
export const useConfig=()=>({get:()=>({visible:true})});
export function RemOperationalRecords(){return null}
`);
const boundaries = ['/_generated/api', '/hooks/useRemCoreData', '/hooks/useConfig', '/RemOperationalRecords'];
await build({ root: dir, configFile: false, logLevel: 'warn', plugins: [{ name: 'mock-rem-boundaries', enforce: 'pre', resolveId(source) { if (source === 'convex/react' || boundaries.some(b => source.endsWith(b))) return path.join(dir, 'mock.tsx'); } }, react(), tailwind()], resolve: { alias: { '@': path.join(root, 'src') } }, build: { minify: false } });
const types = { '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html' };
const server = http.createServer((req, res) => { const file = path.join(dir, 'dist', req.url === '/' ? 'index.html' : req.url.split('?')[0]); if (!fs.existsSync(file)) { res.writeHead(404); res.end(); return; } res.setHeader('Content-Type', types[path.extname(file)] ?? 'application/octet-stream'); fs.createReadStream(file).pipe(res); });
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;
const artifacts = path.resolve(process.env.REM_WORKSPACE_ARTIFACT_DIR ?? '.verification/rem-workspace');
fs.mkdirSync(artifacts, { recursive: true });
const browser = await chromium.launch({ headless: true, ...(process.env.REM_BROWSER_EXECUTABLE_PATH ? { executablePath: process.env.REM_BROWSER_EXECUTABLE_PATH } : {}) });

async function open(options, hash = '') {
  const page = await browser.newPage(options);
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text()); });
  await page.goto(url + hash);
  const shot = name => page.screenshot({ path: path.join(artifacts, `${name}.png`) });
  const noSideScroll = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, `page scrolls sideways: ${page.url()} ${page.viewportSize().width}px`);
  return { page, errors, shot, noSideScroll, unit: n => page.locator(`[data-unit="u${n}"]`), selected: () => page.locator('[data-row][data-selected="true"]').evaluateAll(rows => rows.map(r => r.dataset.row)) };
}

async function desktop() {
  const { page, errors, shot, noSideScroll, unit, selected } = await open({ viewport: { width: 1440, height: 900 } });
  const dialog = page.getByRole('dialog');
  // Click selects without opening; modifier clicks extend; Escape clears.
  await unit(1).click();
  assert.deepEqual(await selected(), ['u1']);
  assert.equal(await dialog.count(), 0);
  await unit(3).click({ modifiers: ['Control'] });
  assert.deepEqual((await selected()).sort(), ['u1', 'u3']);
  await shot('kanban-1440');
  await noSideScroll();
  await page.keyboard.press('Escape');
  assert.deepEqual(await selected(), []);
  // Arrows follow the board, Space previews, arrows page the preview, Space closes it.
  await unit(1).click();
  await page.keyboard.press('ArrowDown');
  assert.deepEqual(await selected(), ['u2']);
  await page.keyboard.press('ArrowLeft');
  assert.deepEqual(await selected(), ['u6']);
  await page.keyboard.press('Space');
  await dialog.getByText('Synthetic history note').waitFor();
  assert.match(await dialog.innerText(), /SYN-006[\s\S]*No updates recorded yet/);
  await page.keyboard.press('ArrowRight');
  await dialog.getByRole('heading', { name: 'SYN-001' }).waitFor();
  await dialog.getByText('Synthetic history note').waitFor();
  await shot('quicklook-1440');
  await page.keyboard.press('Space');
  await dialog.waitFor({ state: 'detached' });
  assert.deepEqual(await selected(), ['u1']);
  // Double-click and Enter edit.
  await unit(1).dblclick();
  await dialog.getByRole('button', { name: 'Save progress' }).waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  await unit(1).focus();
  await page.keyboard.press('Enter');
  await dialog.getByRole('button', { name: 'Save progress' }).waitFor();
  await shot('edit-1440');
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  // Dropping a card drafts the move; only an engineer's save records it.
  await unit(1).dragTo(page.getByRole('region', { name: 'Release Testing' }));
  const stage = dialog.getByRole('combobox', { name: 'Current stage' });
  await stage.waitFor();
  assert.equal(await stage.inputValue(), 'Release Testing');
  assert.equal(await dialog.getByRole('spinbutton', { name: 'Final Line percentage' }).inputValue(), '100');
  assert.equal(await dialog.getByRole('button', { name: 'Save progress' }).isDisabled(), true);
  assert.equal(await page.evaluate(() => window.__calls.length), 0);
  await dialog.getByRole('combobox', { name: 'Engineer', exact: true }).selectOption('e1');
  await dialog.getByRole('button', { name: 'Save progress' }).click();
  await dialog.getByRole('status').filter({ hasText: 'Saved by' }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.__calls.map(c => [c.recordId, c.stage, c.engineerId])), [['u1', 'Release Testing', 'e1']]);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  // Right-click acts on the unit under the pointer; menus open working dialogs.
  await unit(7).click({ button: 'right' });
  assert.deepEqual(await selected(), ['u7']);
  // A screenshot dismisses an open context menu, so it is opened again before use.
  await shot('context-1440');
  await page.keyboard.press('Escape');
  await unit(7).click({ button: 'right' });
  await page.getByRole('menuitem', { name: /^Quick Look/ }).click();
  await dialog.getByRole('button', { name: 'Edit progress' }).click();
  await dialog.getByRole('button', { name: 'Save progress' }).waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  // Print: the selection as unit sheets, otherwise the list on screen.
  const prints = () => page.evaluate(() => window.__prints);
  await page.keyboard.press('Control+p');
  await page.waitForFunction(() => window.__prints.length === 1);
  await page.keyboard.press('Escape');
  await page.getByRole('menuitem', { name: 'File' }).click();
  await page.getByRole('menuitem', { name: /^Print list/ }).click();
  await page.waitForFunction(() => window.__prints.length === 2);
  assert.equal(await page.locator('.rem-print').count(), 0);
  assert.equal((await prints()).length, 2);
  // List view: sorting keeps units with no recorded update last, both ways.
  await page.getByRole('button', { name: 'List', exact: true }).click();
  const order = () => page.locator('tbody [data-row]').evaluateAll(rows => rows.map(r => r.dataset.row));
  await page.getByRole('button', { name: 'Last updated' }).click();
  assert.deepEqual(await order(), ['u5', 'u2', 'u7', 'u3', 'u8', 'u1', 'u4', 'u6']);
  await page.getByRole('button', { name: 'Last updated' }).click();
  assert.equal((await order()).at(-1), 'u6');
  await unit(4).click();
  await shot('list-1440');
  // Quiet units exclude complete ones and ones whose last update is unknown.
  await page.getByRole('button', { name: /^No update in 7 days/ }).click();
  assert.deepEqual((await order()).sort(), ['u2', 'u7']);
  await page.getByRole('button', { name: /^All/ }).first().click();
  await page.keyboard.press('Control+f');
  await page.keyboard.type('9003');
  assert.deepEqual(await order(), ['u3']);
  await page.getByRole('searchbox').fill('');
  await page.getByRole('button', { name: 'Tracker', exact: true }).click();
  await shot('tracker-1440');
  await noSideScroll();
  // The printed page itself: only the document, black on white.
  await page.evaluate(() => { window.print = () => {}; });
  await unit(2).click();
  await page.keyboard.press('Control+p');
  await page.locator('.rem-print').waitFor({ state: 'attached' });
  await page.emulateMedia({ media: 'print' });
  assert.equal(await page.locator('#root').isVisible(), false);
  assert.match(await page.locator('.rem-print').innerText(), /SYN-002[\s\S]*Production order\s*9002[\s\S]*Not reported/);
  assert.equal(await page.locator('.rem-print td').first().evaluate(cell => getComputedStyle(cell).color), 'rgb(0, 0, 0)');
  await shot('print-sheet');
  assert.deepEqual(errors, []);
  await page.close();
  console.log('REM workspace desktop: selection, keyboard, Quick Look, edit, drag, menus, print, sort, filters and search passed.');
}

async function phone() {
  const { page, errors, shot, noSideScroll, unit } = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await shot('kanban-390');
  await noSideScroll();
  await page.getByRole('button', { name: 'Tracker', exact: true }).tap();
  await noSideScroll();
  await shot('tracker-390');
  await unit(2).tap();
  const dialog = page.getByRole('dialog');
  await dialog.getByText('Synthetic history note').waitFor();
  await shot('quicklook-390');
  await dialog.getByRole('button', { name: 'Edit progress' }).tap();
  await dialog.getByRole('button', { name: 'Save progress' }).waitFor();
  await dialog.getByRole('button', { name: 'Close' }).first().tap();
  await page.getByRole('button', { name: 'List', exact: true }).tap();
  await noSideScroll();
  await shot('list-390');
  assert.deepEqual(errors, []);
  await page.close();
  console.log('REM workspace phone: tap to preview, edit from the preview and no sideways scrolling passed.');
}

async function pages(width) {
  for (const hash of ['dashboard', 'snapshot', 'gantt']) {
    const { page, errors, shot, noSideScroll } = await open({ viewport: { width, height: 900 } }, `#${hash}`);
    await page.getByText(/^Latest update:/).waitFor();
    await page.getByRole('button', { name: 'Print', exact: true }).waitFor();
    await noSideScroll();
    if (hash === 'gantt') {
      await shot(`gantt-${width}`);
      const heads = await Promise.all(['Procurement', 'Cleaning', 'Service'].map(name => page.getByRole('button', { name, exact: true }).boundingBox()));
      assert.ok(heads[0].width >= 68 && heads[1].x >= heads[0].x + heads[0].width, `Gantt stage headings overlap: ${JSON.stringify(heads)}`);
    }
    await shot(`${hash}-${width}`);
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(`REM pages ${width}px: update times, print control and layout passed.`);
}

try { await Promise.all([desktop(), phone(), pages(1440), pages(390)]); }
finally { await browser.close(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); }
