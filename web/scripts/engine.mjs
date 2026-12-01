#!/usr/bin/env node
// Holt die Automix-Engine in die Web-App (vor build und typecheck, siehe package.json und CI).
// 1. baut mix-engine als ES-Modul mit Workern und WASM als eigenen Dateien → public/engine/
// 2. erzeugt die Typen → engine-types/ (nur für TypeScript, wird nicht ausgeliefert)
// 3. lädt das kleine Beat-This!-Modell (MIT) mit Prüfsumme → public/models/
// Nichts davon kommt ins Repo (.gitignore). Audio verlässt nie den Browser; das Modell liefern wir selbst aus.
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const engine = join(web, '..', 'mix-engine');
const typesOnly = process.argv.includes('--types');
const run = (cmd, cwd) => execSync(cmd, { cwd, stdio: 'inherit', env: { ...process.env, VITE_CONFIG_NATIVE_IGNORE_WARNING: 'true' } });

// Vercel baut mit NODE_ENV=production: dann ließe npm ci die devDependencies (typescript, vite) weg.
// Deshalb --include=dev, und neu installieren, wenn ein Werkzeug fehlt (z. B. aus einem alten Cache).
const tools = ['typescript', 'vite'].every((t) => existsSync(join(engine, 'node_modules', t, 'package.json')));
if (!tools) run('npm ci --include=dev --no-audit --no-fund', engine);

run('npx --no-install tsc -p tsconfig.types.json', engine);
rmSync(join(web, 'engine-types'), { recursive: true, force: true });
cpSync(join(engine, 'dist-lib', 'types'), join(web, 'engine-types'), { recursive: true });
if (typesOnly) process.exit(0);

run('npx --no-install vite build -c vite.lib.config.ts --logLevel warn', engine);
rmSync(join(web, 'public', 'engine'), { recursive: true, force: true });
cpSync(join(engine, 'dist-lib'), join(web, 'public', 'engine'), { recursive: true, filter: (p) => !p.includes(`${join('dist-lib', 'types')}`) });

// Kleines Modell (small0, ca. 2 M Parameter). Nur die Quelle mit veröffentlichter Prüfsumme.
const MODEL = {
  file: 'beat-this-small0.onnx',
  url: 'https://huggingface.co/Andremi/audioweb-models/resolve/main/analysis/beat_this_small.onnx',
  sha256: '6d9e1b3ebdb953b0bacf6755e6fa421e04e74709cdbe4abcc6f0e4b432c89f09',
};
const models = join(web, 'public', 'models');
mkdirSync(models, { recursive: true });
const target = join(models, MODEL.file);
const sha = (b) => createHash('sha256').update(b).digest('hex');
if (existsSync(target) && sha(readFileSync(target)) === MODEL.sha256) {
  console.log(`✓ ${MODEL.file} ist schon da`);
} else {
  const local = join(engine, 'public', 'models', MODEL.file);
  let buf = existsSync(local) ? readFileSync(local) : null;
  if (!buf || sha(buf) !== MODEL.sha256) {
    const res = await fetch(MODEL.url);
    if (!res.ok) throw new Error(`Modell nicht ladbar: ${res.status}`);
    buf = Buffer.from(await res.arrayBuffer());
  }
  if (sha(buf) !== MODEL.sha256) throw new Error('Modell: Prüfsumme stimmt nicht, nichts geschrieben');
  writeFileSync(target, buf);
  console.log(`✓ ${MODEL.file} geladen (${(buf.length / 1e6).toFixed(1)} MB)`);
}
