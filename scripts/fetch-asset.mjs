#!/usr/bin/env node
/**
 * Keyless open-license asset fetcher for S2F-Silhouette.
 *
 * Searches and downloads verified CC0 / Public Domain / MIT SVG silhouettes,
 * vector ornaments, and lightweight 3D GLB props from:
 *   - PhyloPic API v2 (https://api.phylopic.org) — CC0 / Public Domain SVGs
 *   - Iconify API (https://api.iconify.design) — MIT / CC0 SVGs
 *   - PolyHaven API (https://api.polyhaven.com) — CC0 3D models packed to self-contained .glb
 *
 * Usage:
 *   node scripts/fetch-asset.mjs --query "wolf" --type svg --out assets/fetched
 *   node scripts/fetch-asset.mjs --query "compass" --source iconify --type svg --out assets/fetched
 *   node scripts/fetch-asset.mjs --query "lantern" --source polyhaven --type glb --out assets/fetched
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

const REQUEST_TIMEOUT_MS = 15000;
const MAX_GLB_BIN_BYTES = 3 * 1024 * 1024; // Keep downloaded 3D props lightweight (<= 3 MB)

const PHYLOPIC_ALLOWED_LICENSES = new Set([
  'https://creativecommons.org/publicdomain/zero/1.0/',
  'https://creativecommons.org/publicdomain/mark/1.0/',
]);

const ICONIFY_ALLOWED_SPDX = new Map([
  ['CC0-1.0', 100],
  ['Unlicense', 95],
  ['MIT', 90],
  ['ISC', 85],
  ['Apache-2.0', 60],
]);

function parseArgs(argv) {
  const args = {
    query: '',
    type: 'svg',
    source: 'auto',
    out: 'assets/fetched',
    id: '',
    name: '',
    aspect: 'any',
    limit: 1,
    list: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    const next = argv[i + 1];
    switch (flag) {
      case '--query':
      case '-q':
        args.query = next ?? '';
        i++;
        break;
      case '--type':
      case '-t':
        args.type = (next ?? 'svg').toLowerCase();
        i++;
        break;
      case '--source':
      case '-s':
        args.source = (next ?? 'auto').toLowerCase();
        i++;
        break;
      case '--out':
      case '-o':
        args.out = next ?? 'assets/fetched';
        i++;
        break;
      case '--id':
        args.id = next ?? '';
        i++;
        break;
      case '--name':
        args.name = next ?? '';
        i++;
        break;
      case '--aspect':
        args.aspect = (next ?? 'any').toLowerCase();
        i++;
        break;
      case '--limit':
      case '-n':
        args.limit = Math.max(1, Number.parseInt(next ?? '1', 10) || 1);
        i++;
        break;
      case '--list':
        args.list = true;
        break;
      case '--help':
      case '-h':
        printHelp();
        process.exit(0);
      default:
        if (!flag.startsWith('-') && !args.query) {
          args.query = flag;
        }
        break;
    }
  }
  return args;
}

function printHelp() {
  console.log(`S2F-Silhouette Asset Fetcher (Keyless CC0 / Public Domain / MIT)

Options:
  --query, -q <text>       Search keyword (e.g., "wolf", "ship", "compass", "lantern")
  --type, -t <svg|glb>     Asset format to fetch (default: svg)
  --source, -s <name>      auto | phylopic | iconify | polyhaven (default: auto)
  --out, -o <dir>          Output directory (default: assets/fetched)
  --id <asset-id>          Exact asset ID (e.g., "Lantern_01" or "tabler:compass-filled")
  --name <stem>            Optional output filename stem
  --aspect <wide|tall|any> Prefer wide side-profile (w/h >= 1.25) or tall silhouettes
  --limit, -n <count>      Number of matching assets to download (default: 1)
  --list                   List candidates without downloading
`);
}

function slugify(value) {
  return (
    String(value)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'asset'
  );
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'User-Agent': 's2f-silhouette-asset-fetcher/1.0',
        ...options.headers,
      },
    });
    return res;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJson(url) {
  const res = await fetchWithTimeout(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} from ${url}`);
  }
  return res.json();
}

async function fetchText(url) {
  const res = await fetchWithTimeout(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} from ${url}`);
  }
  return res.text();
}

async function fetchBuffer(url) {
  const res = await fetchWithTimeout(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} from ${url}`);
  }
  const ab = await res.arrayBuffer();
  return Buffer.from(ab);
}

function toProjectRelativePath(absPath) {
  const rel = path.relative(PROJECT_ROOT, absPath).split(path.sep).join('/');
  return rel.startsWith('..') ? absPath.split(path.sep).join('/') : rel;
}

async function loadManifest(manifestPath) {
  try {
    const raw = await fs.readFile(manifestPath, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function saveManifest(manifestPath, entries) {
  await fs.mkdir(path.dirname(manifestPath), { recursive: true });
  const sorted = [...entries].sort((a, b) => a.id.localeCompare(b.id));
  await fs.writeFile(manifestPath, `${JSON.stringify(sorted, null, 2)}\n`, 'utf8');
}

function upsertManifestEntry(manifest, entry) {
  const idx = manifest.findIndex((item) => item.id === entry.id);
  if (idx >= 0) {
    manifest[idx] = entry;
  } else {
    manifest.push(entry);
  }
}

function normalizeLicenseLabel(urlOrSpdx) {
  if (!urlOrSpdx) return 'unknown';
  if (urlOrSpdx.includes('publicdomain/zero')) return 'CC0-1.0';
  if (urlOrSpdx.includes('publicdomain/mark')) return 'PublicDomain';
  return urlOrSpdx;
}

function validateSvgText(svgText) {
  if (!svgText || typeof svgText !== 'string') return false;
  const trimmed = svgText.trim();
  return trimmed.includes('<svg') && /<(path|polygon|polyline|rect|circle|ellipse)/i.test(trimmed);
}

/**
 * PhyloPic API v2:
 *   1. GET https://api.phylopic.org/ -> latest build number
 *   2. Query /images?build=<B>&filter_name=<q>&filter_license_nc=false&filter_license_sa=false&filter_license_by=false&page=0&embed_items=true
 *   3. Fallback: /autocomplete?build=<B>&query=<q> -> /nodes?build=<B>&filter_name=<match>&page=0&embed_items=true -> cladeImages
 */
async function searchPhyloPic(query, exactId, aspect = 'any') {
  const root = await fetchJson('https://api.phylopic.org/');
  const build = root.build;
  if (!build) {
    throw new Error('PhyloPic root endpoint did not return a build number');
  }

  const parseAspect = (sizesStr) => {
    const m = String(sizesStr ?? '').match(/^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/);
    if (!m) return 1.0;
    const w = Number.parseFloat(m[1]);
    const h = Number.parseFloat(m[2]);
    return h > 0 ? w / h : 1.0;
  };

  const collectItems = async (items) => {
    const results = [];
    for (const item of items) {
      const licenseHref = item?._links?.license?.href ?? '';
      if (!PHYLOPIC_ALLOWED_LICENSES.has(licenseHref)) continue;

      const vectorHref = item?._links?.vectorFile?.href;
      const sourceHref =
        item?._links?.sourceFile?.type === 'image/svg+xml'
          ? item._links.sourceFile.href
          : undefined;
      const svgUrl = vectorHref || sourceHref;
      if (!svgUrl) continue;

      const selfHref = item?._links?.self?.href ?? '';
      const uuidMatch = selfHref.match(/\/images\/([a-f0-9-]+)/i);
      const uuid = uuidMatch ? uuidMatch[1] : slugify(svgUrl);
      const title = item?._links?.self?.title || query;
      const sizes = item?._links?.vectorFile?.sizes || item?._links?.sourceFile?.sizes || '';
      const aspectRatio = parseAspect(sizes);

      results.push({
        id: `phylopic:${uuid}`,
        source: 'phylopic',
        title,
        license: normalizeLicenseLabel(licenseHref),
        licenseUrl: licenseHref,
        url: svgUrl,
        format: 'svg',
        aspectRatio,
      });
    }
    return results;
  };

  if (exactId) {
    const cleanUuid = exactId.replace(/^phylopic:/i, '');
    const item = await fetchJson(`https://api.phylopic.org/images/${encodeURIComponent(cleanUuid)}?build=${build}`);
    return collectItems([item]);
  }

  const licenseParams = 'filter_license_nc=false&filter_license_sa=false&filter_license_by=false';
  const directUrl = `https://api.phylopic.org/images?build=${build}&filter_name=${encodeURIComponent(query)}&${licenseParams}&page=0&embed_items=true`;
  try {
    const direct = await fetchJson(directUrl);
    const directItems = direct?._embedded?.items ?? [];
    if (directItems.length > 0) {
      const candidates = await collectItems(directItems);
      if (candidates.length > 0) return candidates;
    }
  } catch {
    // PhyloPic returns 404 when a filter_name matches 0 pages; fall back to autocomplete + cladeImages.
  }

  const ac = await fetchJson(
    `https://api.phylopic.org/autocomplete?build=${build}&query=${encodeURIComponent(query)}`
  );
  const qNorm = query.trim().toLowerCase();
  const rawMatches = Array.isArray(ac?.matches) ? ac.matches : [];
  const matches = [...rawMatches]
    .sort((a, b) => {
      const scoreMatch = (m) => {
        const ml = m.toLowerCase();
        if (ml === qNorm) return 100;
        if (ml === `${qNorm}s` || ml === `${qNorm}es`) return 95;
        if (ml.split(/\s+/).includes(qNorm) || ml.split(/\s+/).includes(`${qNorm}s`)) return 80;
        if (ml.startsWith(`${qNorm}i`) || ml.startsWith(`${qNorm}u`)) return 60;
        if (ml.includes('cricket') || ml.includes('moth') || ml.includes('monkey')) return -20;
        return 10;
      };
      return scoreMatch(b) - scoreMatch(a);
    })
    .slice(0, 6);
  const collected = [];
  const seenIds = new Set();

  for (const matchName of matches) {
    try {
      const nodeRes = await fetchJson(
        `https://api.phylopic.org/nodes?build=${build}&filter_name=${encodeURIComponent(matchName)}&page=0&embed_items=true`
      );
      const nodes = nodeRes?._embedded?.items ?? [];
      for (const node of nodes.slice(0, 2)) {
        const cladeHref = node?._links?.cladeImages?.href;
        if (!cladeHref) continue;
        const sep = cladeHref.includes('?') ? '&' : '?';
        const imgUrl = `https://api.phylopic.org${cladeHref}${sep}${licenseParams}&page=0&embed_items=true`;
        const imgRes = await fetchJson(imgUrl);
        const candidates = await collectItems(imgRes?._embedded?.items ?? []);
        for (const cand of candidates) {
          if (!seenIds.has(cand.id)) {
            seenIds.add(cand.id);
            collected.push(cand);
          }
        }
        if (collected.length >= 12) return collected;
      }
    } catch {
      // Continue trying remaining autocomplete matches.
    }
  }

  if (aspect === 'wide') {
    collected.sort((a, b) => (b.aspectRatio ?? 1) - (a.aspectRatio ?? 1));
  } else if (aspect === 'tall') {
    collected.sort((a, b) => (a.aspectRatio ?? 1) - (b.aspectRatio ?? 1));
  }

  return collected;
}

/**
 * Iconify API:
 *   GET https://api.iconify.design/search?query=<q>&limit=32
 *   Checks collection license metadata (CC0-1.0 / MIT / ISC / Apache-2.0) and ranks solid/filled shapes higher.
 */
async function searchIconify(query, exactId) {
  if (exactId) {
    const clean = exactId.replace(/^iconify:/i, '');
    const [prefix, iconName] = clean.split(':');
    if (!prefix || !iconName) {
      throw new Error(`Invalid Iconify id "${exactId}". Expected "prefix:name".`);
    }
    const colMeta = await fetchJson(`https://api.iconify.design/collections?prefix=${encodeURIComponent(prefix)}`);
    const lic = colMeta?.[prefix]?.license?.spdx || colMeta?.[prefix]?.license?.title || 'MIT';
    if (!ICONIFY_ALLOWED_SPDX.has(lic)) {
      throw new Error(`Iconify collection "${prefix}" license "${lic}" is not in allowed permissive list.`);
    }
    return [
      {
        id: `iconify:${prefix}:${iconName}`,
        source: 'iconify',
        title: `${prefix}:${iconName}`,
        license: lic,
        url: `https://api.iconify.design/${encodeURIComponent(prefix)}/${encodeURIComponent(iconName)}.svg?height=256`,
        format: 'svg',
      },
    ];
  }

  const data = await fetchJson(
    `https://api.iconify.design/search?query=${encodeURIComponent(query)}&limit=32`
  );
  const icons = Array.isArray(data?.icons) ? data.icons : [];
  const collections = data?.collections ?? {};

  const scored = [];
  for (const fullName of icons) {
    const [prefix, iconName] = fullName.split(':');
    if (!prefix || !iconName) continue;
    const meta = collections[prefix];
    const spdx = meta?.license?.spdx || meta?.license?.title || '';
    const licScore = ICONIFY_ALLOWED_SPDX.get(spdx);
    if (!licScore) continue;

    let shapeScore = 0;
    if (/(-fill|-filled|-solid|-f)$/i.test(iconName)) shapeScore += 30;
    if (/(-outline|-line|-broken|-twotone|-duotone|-loop)$/i.test(iconName)) shapeScore -= 25;
    if (Array.isArray(meta?.tags) && meta.tags.includes('Contains Animations')) shapeScore -= 40;
    if (Array.isArray(meta?.tags) && meta.tags.includes('Uses Stroke')) shapeScore -= 10;

    scored.push({
      score: licScore + shapeScore,
      candidate: {
        id: `iconify:${fullName}`,
        source: 'iconify',
        title: fullName,
        license: spdx,
        url: `https://api.iconify.design/${encodeURIComponent(prefix)}/${encodeURIComponent(iconName)}.svg?height=256`,
        format: 'svg',
      },
    });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.map((item) => item.candidate);
}

/**
 * Pack a PolyHaven .gltf JSON + .bin buffer into a clean self-contained .glb,
 * stripping external PBR texture references since ShadowSilhouetteMaterial drives rim shading.
 */
function packStrippedGlb(gltfJson, binBuffer) {
  const cleanGltf = structuredClone(gltfJson);
  delete cleanGltf.images;
  delete cleanGltf.textures;
  delete cleanGltf.samplers;

  if (Array.isArray(cleanGltf.materials)) {
    cleanGltf.materials = cleanGltf.materials.map((mat) => ({
      name: mat.name || 'silhouette_source',
      pbrMetallicRoughness: {
        baseColorFactor: [0.05, 0.05, 0.07, 1.0],
        metallicFactor: 0.0,
        roughnessFactor: 1.0,
      },
      doubleSided: Boolean(mat.doubleSided),
    }));
  }

  if (Array.isArray(cleanGltf.buffers) && cleanGltf.buffers.length > 0) {
    cleanGltf.buffers[0] = { byteLength: binBuffer.byteLength };
  }

  const rawJsonBuf = Buffer.from(JSON.stringify(cleanGltf), 'utf8');
  const jsonPad = (4 - (rawJsonBuf.byteLength % 4)) % 4;
  const jsonChunkBuf = Buffer.concat([rawJsonBuf, Buffer.alloc(jsonPad, 0x20)]);

  const binPad = (4 - (binBuffer.byteLength % 4)) % 4;
  const binChunkBuf = Buffer.concat([binBuffer, Buffer.alloc(binPad, 0x00)]);

  const totalLength = 12 + 8 + jsonChunkBuf.byteLength + 8 + binChunkBuf.byteLength;
  const glb = Buffer.alloc(totalLength);

  glb.writeUInt32LE(0x46546c67, 0); // "glTF"
  glb.writeUInt32LE(2, 4); // version 2
  glb.writeUInt32LE(totalLength, 8);

  let offset = 12;
  glb.writeUInt32LE(jsonChunkBuf.byteLength, offset);
  glb.writeUInt32LE(0x4e4f534a, offset + 4); // "JSON"
  jsonChunkBuf.copy(glb, offset + 8);
  offset += 8 + jsonChunkBuf.byteLength;

  glb.writeUInt32LE(binChunkBuf.byteLength, offset);
  glb.writeUInt32LE(0x004e4942, offset + 4); // "BIN\0"
  binChunkBuf.copy(glb, offset + 8);

  return glb;
}

/**
 * PolyHaven API:
 *   GET https://api.polyhaven.com/assets?t=models
 *   GET https://api.polyhaven.com/files/<id> -> 1k gltf + .bin -> packed into self-contained CC0 .glb
 */
async function searchPolyHaven(query, exactId) {
  const assets = await fetchJson('https://api.polyhaven.com/assets?t=models');
  const qLower = query.toLowerCase();

  let matchedKeys = [];
  if (exactId) {
    const cleanId = exactId.replace(/^polyhaven:/i, '');
    if (assets[cleanId]) matchedKeys = [cleanId];
  } else {
    matchedKeys = Object.entries(assets)
      .filter(([key, info]) => {
        const haystack = [
          key,
          info?.name ?? '',
          ...(Array.isArray(info?.tags) ? info.tags : []),
          ...(Array.isArray(info?.categories) ? info.categories : []),
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(qLower);
      })
      .map(([key]) => key);
  }

  const candidates = [];
  for (const key of matchedKeys.slice(0, 8)) {
    try {
      const files = await fetchJson(`https://api.polyhaven.com/files/${encodeURIComponent(key)}`);
      const gltfBucket = files?.gltf?.['1k']?.gltf || files?.gltf?.['2k']?.gltf;
      if (!gltfBucket?.url) continue;

      const includes = gltfBucket.include || {};
      const binEntry = Object.entries(includes).find(([name]) => name.toLowerCase().endsWith('.bin'));
      if (!binEntry) continue;

      const binInfo = binEntry[1];
      if ((binInfo?.size ?? 0) > MAX_GLB_BIN_BYTES) continue;

      candidates.push({
        id: `polyhaven:${key}`,
        source: 'polyhaven',
        title: assets[key]?.name || key,
        license: 'CC0-1.0',
        gltfUrl: gltfBucket.url,
        binUrl: binInfo.url,
        binSize: binInfo.size,
        format: 'glb',
      });
    } catch {
      // Skip asset if metadata lookup fails.
    }
  }

  candidates.sort((a, b) => (a.binSize || 0) - (b.binSize || 0));
  return candidates;
}

async function downloadCandidate(candidate, outDir, query, customName) {
  await fs.mkdir(outDir, { recursive: true });
  const baseStem = customName
    ? slugify(customName)
    : slugify(`${candidate.source}-${query}-${candidate.title}`);

  if (candidate.format === 'svg') {
    const svgText = await fetchText(candidate.url);
    if (!validateSvgText(svgText)) {
      throw new Error(`Downloaded SVG from ${candidate.url} failed validation`);
    }
    const filename = `${baseStem}.svg`;
    const absPath = path.join(outDir, filename);
    await fs.writeFile(absPath, svgText, 'utf8');
    return {
      id: candidate.id,
      source: candidate.source,
      license: candidate.license,
      query,
      localPath: toProjectRelativePath(absPath),
      format: 'svg',
      fetchedAt: new Date().toISOString(),
    };
  }

  if (candidate.format === 'glb') {
    const [gltfJson, binBuffer] = await Promise.all([
      fetchJson(candidate.gltfUrl),
      fetchBuffer(candidate.binUrl),
    ]);
    const glbBuffer = packStrippedGlb(gltfJson, binBuffer);
    const filename = `${baseStem}.glb`;
    const absPath = path.join(outDir, filename);
    await fs.writeFile(absPath, glbBuffer);
    return {
      id: candidate.id,
      source: candidate.source,
      license: candidate.license,
      query,
      localPath: toProjectRelativePath(absPath),
      format: 'glb',
      fetchedAt: new Date().toISOString(),
    };
  }

  throw new Error(`Unsupported format "${candidate.format}"`);
}

async function run() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.query && !args.id) {
    printHelp();
    process.exit(1);
  }

  const outDir = path.isAbsolute(args.out)
    ? args.out
    : path.resolve(PROJECT_ROOT, args.out);
  const manifestPath = path.join(outDir, 'manifest.json');

  let sourcesToTry = [];
  if (args.source !== 'auto') {
    sourcesToTry = [args.source];
  } else if (args.type === 'glb' || args.type === 'gltf') {
    sourcesToTry = ['polyhaven'];
  } else {
    sourcesToTry = ['phylopic', 'iconify'];
  }

  const queryLabel = args.query || args.id;
  let allCandidates = [];

  for (const src of sourcesToTry) {
    try {
      let found = [];
      if (src === 'phylopic') {
        found = await searchPhyloPic(args.query, args.id, args.aspect);
      } else if (src === 'iconify') {
        found = await searchIconify(args.query, args.id);
      } else if (src === 'polyhaven') {
        found = await searchPolyHaven(args.query, args.id);
      } else {
        console.warn(`[fetch-asset] Unknown source "${src}", skipping.`);
      }
      if (found.length > 0) {
        allCandidates.push(...found);
      }
    } catch (err) {
      console.warn(`[fetch-asset] Source "${src}" failed for "${queryLabel}": ${err.message}`);
    }
  }

  if (allCandidates.length === 0) {
    console.error(`[fetch-asset] No verified open-license candidates found for "${queryLabel}".`);
    process.exit(2);
  }

  if (args.list) {
    console.log(JSON.stringify(allCandidates.slice(0, 10), null, 2));
    return;
  }

  const manifest = await loadManifest(manifestPath);
  const saved = [];

  for (const cand of allCandidates) {
    if (saved.length >= args.limit) break;
    try {
      const stem = args.limit === 1 ? args.name : args.name ? `${args.name}-${saved.length + 1}` : '';
      const entry = await downloadCandidate(cand, outDir, queryLabel, stem);
      upsertManifestEntry(manifest, entry);
      saved.push(entry);
      console.log(`[fetch-asset] Saved ${entry.localPath} (${entry.source}, ${entry.license})`);
    } catch (err) {
      console.warn(`[fetch-asset] Candidate ${cand.id} download failed: ${err.message}`);
    }
  }

  if (saved.length === 0) {
    console.error(`[fetch-asset] All candidate downloads failed for "${queryLabel}".`);
    process.exit(3);
  }

  await saveManifest(manifestPath, manifest);
  console.log(`[fetch-asset] Updated manifest: ${toProjectRelativePath(manifestPath)} (${manifest.length} total entries)`);
}

run().catch((err) => {
  console.error(`[fetch-asset] Fatal error: ${err.message}`);
  process.exit(1);
});
