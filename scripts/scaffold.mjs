#!/usr/bin/env node
/**
 * Project scaffolder for S2F-Silhouette.
 *
 * Creates a clean, standalone multi-aspect 15-plane shadow-theater project
 * by copying templates/, engine/ -> src/engine/, and scripts/ -> scripts/
 * with zero leftover outputs/ or node_modules/.
 *
 * Usage:
 *   node scripts/scaffold.mjs --out ./my-film --name my-film --aspect 16:9
 *   node scripts/scaffold.mjs --out ./my-reel --name my-reel --aspect 9:16
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(SCRIPT_DIR, '..');

const VALID_ASPECTS = new Set(['16:9', '9:16', '1:1']);
const IGNORED_DIRS = new Set(['node_modules', 'dist', 'outputs', '.git']);
const IGNORED_EXTS = new Set(['.log', '.mp4', '.wav']);

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const eqIdx = token.indexOf('=');
      if (eqIdx > 2) {
        args[token.slice(2, eqIdx)] = token.slice(eqIdx + 1);
        continue;
      }
      const key = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        args[key] = true;
      } else {
        args[key] = next;
        i++;
      }
    } else if (token === '-o' && argv[i + 1]) {
      args.out = argv[++i];
    } else if (token === '-n' && argv[i + 1]) {
      args.name = argv[++i];
    } else if (token === '-a' && argv[i + 1]) {
      args.aspect = argv[++i];
    } else if (token === '-f') {
      args.force = true;
    } else if (token === '-h') {
      args.help = true;
    }
  }
  return args;
}

function printHelp() {
  console.log(`S2F-Silhouette Project Scaffolder

Usage:
  node scripts/scaffold.mjs --out <targetDir> [--name <projectSlug>] [--aspect 16:9|9:16|1:1] [--force]

Options:
  --out, -o <dir>              Target directory for the new shadow-theater project (required)
  --name, -n <slug>            Project slug (defaults to sanitized target directory name)
  --aspect, -a <16:9|9:16|1:1> Default aspect preset (default: 16:9)
  --force, -f                  Allow scaffolding into a non-empty directory
  --help, -h                   Show this help message
`);
}

function slugify(value) {
  return (
    String(value)
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 's2f-silhouette-film'
  );
}

function shouldSkipEntry(entryName, relSubPath) {
  if (IGNORED_DIRS.has(entryName)) return true;
  if (relSubPath.replace(/\\/g, '/').startsWith('assets/fetched')) return true;
  const ext = path.extname(entryName).toLowerCase();
  if (IGNORED_EXTS.has(ext)) return true;
  return false;
}

function copyFilteredDir(srcDir, dstDir, baseRel = '') {
  fs.mkdirSync(dstDir, { recursive: true });
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  let count = 0;

  for (const entry of entries) {
    const rel = baseRel ? path.join(baseRel, entry.name) : entry.name;
    if (shouldSkipEntry(entry.name, rel)) continue;

    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);

    if (entry.isDirectory()) {
      count += copyFilteredDir(srcPath, dstPath, rel);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, dstPath);
      count++;
    }
  }
  return count;
}

function replaceTokensInFile(filePath, tokens) {
  if (!fs.existsSync(filePath)) return;
  let content = fs.readFileSync(filePath, 'utf8');
  for (const [pattern, replacement] of tokens) {
    content = content.replace(pattern, replacement);
  }
  fs.writeFileSync(filePath, content, 'utf8');
}

function customizeScaffoldedProject(targetDir, projectSlug, aspect) {
  const tokens = [
    [/\{\{PROJECT_NAME\}\}/g, projectSlug],
    [/__PROJECT_NAME__/g, projectSlug],
    [/\{\{DEFAULT_ASPECT\}\}/g, aspect],
    [/__DEFAULT_ASPECT__/g, aspect],
  ];

  const pkgPath = path.join(targetDir, 'package.json');
  if (fs.existsSync(pkgPath)) {
    replaceTokensInFile(pkgPath, tokens);
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    pkg.name = projectSlug;
    pkg.private = true;
    pkg.s2fSilhouette = {
      ...(pkg.s2fSilhouette || {}),
      defaultAspect: aspect,
    };
    fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
  }

  const indexPath = path.join(targetDir, 'index.html');
  replaceTokensInFile(indexPath, tokens);

  const mainTsPath = path.join(targetDir, 'src', 'main.ts');
  if (fs.existsSync(mainTsPath)) {
    replaceTokensInFile(mainTsPath, tokens);
    let mainContent = fs.readFileSync(mainTsPath, 'utf8');
    // Also update any default aspect fallback literal in src/main.ts
    mainContent = mainContent
      .replace(
        /(const\s+DEFAULT_ASPECT(?:\s*:\s*AspectPreset)?\s*=\s*)(['"])(16:9|9:16|1:1)\2/,
        `$1'${aspect}'`
      )
      .replace(
        /(parseAspectPreset\([^)]*\)\s*\?\?\s*)(['"])(16:9|9:16|1:1)\2/,
        `$1'${aspect}'`
      );
    fs.writeFileSync(mainTsPath, mainContent, 'utf8');
  }

  const worldTemplatePath = path.join(targetDir, 'src', 'world-template.ts');
  replaceTokensInFile(worldTemplatePath, tokens);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.out) {
    printHelp();
    process.exit(args.help ? 0 : 1);
  }

  const targetDir = path.resolve(process.cwd(), String(args.out));
  const aspect = String(args.aspect || '16:9').trim();
  if (!VALID_ASPECTS.has(aspect)) {
    throw new Error(`Invalid --aspect "${aspect}". Expected 16:9, 9:16, or 1:1.`);
  }

  const projectSlug = slugify(args.name || path.basename(targetDir));

  const templatesDir = path.join(PACKAGE_ROOT, 'templates');
  const engineDir = path.join(PACKAGE_ROOT, 'engine');
  const scriptsDir = path.join(PACKAGE_ROOT, 'scripts');

  for (const [label, dir] of [
    ['templates/', templatesDir],
    ['engine/', engineDir],
    ['scripts/', scriptsDir],
  ]) {
    if (!fs.existsSync(dir)) {
      throw new Error(`Required S2F-Silhouette package directory missing: ${label} (${dir})`);
    }
  }

  if (fs.existsSync(targetDir)) {
    const existing = fs.readdirSync(targetDir);
    if (existing.length > 0 && !args.force) {
      throw new Error(
        `Target directory "${targetDir}" is not empty. Pass --force to overwrite template files.`
      );
    }
  }

  const tplCount = copyFilteredDir(templatesDir, targetDir);
  const engCount = copyFilteredDir(engineDir, path.join(targetDir, 'src', 'engine'));
  const scrCount = copyFilteredDir(scriptsDir, path.join(targetDir, 'scripts'));

  customizeScaffoldedProject(targetDir, projectSlug, aspect);

  console.log(`[scaffold] Created S2F-Silhouette project "${projectSlug}"`);
  console.log(`[scaffold]   Target: ${targetDir}`);
  console.log(`[scaffold]   Default Aspect: ${aspect}`);
  console.log(`[scaffold]   Files copied: ${tplCount} template, ${engCount} engine -> src/engine/, ${scrCount} scripts -> scripts/`);
  console.log('');
  console.log('Next steps:');
  console.log(`  cd "${targetDir}"`);
  console.log('  npm install');
  console.log('  npm run dev');
  console.log(`  node scripts/capture.mjs --aspect ${aspect} --stills-only --out outputs/gate2`);
  console.log(`  node scripts/capture.mjs --aspect ${aspect} --video --audio --out outputs/final`);
}

try {
  main();
} catch (err) {
  console.error(`[scaffold] ERROR: ${err.message}`);
  process.exit(1);
}
