// أداة فحص سلامة المشروع (لا تحتاج أي مكتبات): node tools/check.mjs  أو  npm run check
// تتحقق من: وجود كل الملفات المرتبطة، ومن أن كل ملف في src/ له وسم، ومن صحة الصياغة،
// ومن أن كل import يشير إلى ملف يُحمَّل قبله (قاعدة الترتيب المهمة)، ومن عدم وجود ملف قديم مهمل.
import { readFileSync, existsSync, readdirSync, statSync, mkdtempSync, copyFileSync, rmSync } from 'node:fs';
import { dirname, join, relative, resolve, posix } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'index.html'), 'utf8');
const errors = [];
const err = (m) => errors.push(m);

// 1) الوسوم المحلية بالترتيب
const scripts = [...html.matchAll(/<script\b([^>]*)\bsrc="((?:src|assets)\/[^"]+)"[^>]*><\/script>/g)]
  .map(m => ({ path: m[2], module: /type="module"/.test(m[1]) }));
const links = [...html.matchAll(/<link\b[^>]*href="(assets\/[^"]+\.css)"[^>]*>/g)].map(m => m[1]);

for (const s of scripts) if (!existsSync(join(root, s.path))) err(`الملف غير موجود: ${s.path}`);
for (const l of links) if (!existsSync(join(root, l))) err(`ملف CSS غير موجود: ${l}`);

// 2) ملفات src/ التي ليس لها وسم
const walk = (d) => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const listed = new Set(scripts.map(s => s.path));
for (const f of walk(join(root, 'src'))) {
  const rel = relative(root, f).split('\\').join('/');
  if (rel.endsWith('.js') && !listed.has(rel)) err(`ملف في src/ بلا وسم <script> في index.html (مهمل أو منسي): ${rel}`);
}

// 3) الصياغة + قاعدة الترتيب
const tmp = mkdtempSync(join(tmpdir(), 'erg-check-'));
const order = new Map(scripts.map((s, i) => [s.path, i]));
let checked = 0;
for (const s of scripts) {
  const full = join(root, s.path);
  if (!existsSync(full)) continue;
  const code = readFileSync(full, 'utf8');
  const tmpFile = join(tmp, `f${checked++}.${s.module ? 'mjs' : 'js'}`);
  copyFileSync(full, tmpFile);
  const r = spawnSync(process.execPath, ['--check', tmpFile], { encoding: 'utf8' });
  if (r.status !== 0) err(`خطأ صياغة في ${s.path}:\n   ${(r.stderr || '').split('\n').find(l => /Error/.test(l)) || r.stderr}`);
  if (s.module) {
    for (const m of code.matchAll(/^\s*import\s[^;]*?from\s+['"](\.[^'"]+)['"]/gm)) {
      const target = posix.normalize(posix.join(posix.dirname(s.path), m[1]));
      if (!order.has(target)) err(`${s.path} يستورد ${target} وهو غير مدرج في index.html`);
      else if (order.get(target) >= order.get(s.path)) err(`${s.path} يستورد ${target} وهو يُحمَّل بعده — انقل الوسم أو احذف الاستيراد`);
    }
  }
}
rmSync(tmp, { recursive: true, force: true });

console.log(`ملفات JS: ${scripts.length} | ملفات CSS: ${links.length}`);
if (errors.length) { console.error('\n✗ وُجدت مشاكل:\n - ' + errors.join('\n - ')); process.exit(1); }
console.log('✓ كل الفحوصات سليمة');
