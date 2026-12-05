#!/usr/bin/env node
/**
 * S2F-Silhouette v0.0.2 Smoke & Contract Test Suite
 * Tests aspect presets, all 9 camera moves (including Z-corridor flythrough),
 * multiplane transitions, multi-genre particles, vehicles, scaffold.mjs, and CLI syntax.
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(TEST_DIR, '..');

import {
  adaptCameraForAspect,
  getPresetDefaultSize,
  resolveAspectProfile,
} from '../engine/core/aspect.ts';
import { evaluateCameraMove } from '../engine/director/camera.ts';
import { evaluateTransition } from '../engine/director/transitions.ts';

function runSmokeTests() {
  // 1) Multi-aspect profile resolution & camera adaptation
  const p16 = resolveAspectProfile(1920, 1080, '16:9');
  const p9 = resolveAspectProfile(1080, 1920, '9:16');
  const p1 = resolveAspectProfile(1080, 1080, '1:1');
  assert.equal(p16.isLandscape, true);
  assert.equal(p9.isPortrait, true);
  assert.equal(p1.isSquare, true);
  assert.deepEqual(getPresetDefaultSize('9:16'), { width: 1080, height: 1920 });

  const basePose = evaluateCameraMove(
    { kind: 'lateral-pan', startTime: 0, endTime: 10, anchor: [0, 0.2, 12.5], target: [2.5, 0.1, -10] },
    5.0
  );
  const adapted9 = adaptCameraForAspect(basePose, p9);
  assert.ok(adapted9.position.z > basePose.position.z, '9:16 should pull Z back slightly');
  assert.ok(adapted9.fov > basePose.fov, '9:16 should expand vertical FOV');
  assert.ok(
    Math.abs(adapted9.position.x - adapted9.lookAt.x) < Math.abs(basePose.position.x - basePose.lookAt.x),
    '9:16 should center camera X lead toward lookAt.x'
  );

  // 2) All 9 camera move operators
  const moves = [
    'lateral-pan',
    'dolly-in',
    'z-tunnel-flythrough',
    'dolly-out-reveal',
    'crane-up',
    'crane-down',
    'orbit-arc',
    'dutch-push',
    'static-diorama',
  ];
  for (const kind of moves) {
    const pose0 = evaluateCameraMove({ kind, startTime: 0, endTime: 10, span: 18, roll: 0.12 }, 0);
    const pose1 = evaluateCameraMove({ kind, startTime: 0, endTime: 10, span: 18, roll: 0.12 }, 10);
    assert.ok(Number.isFinite(pose0.position.z) && Number.isFinite(pose1.position.z), `${kind} finite Z`);
    if (kind === 'dolly-in' || kind === 'z-tunnel-flythrough' || kind === 'dutch-push') {
      assert.ok(pose1.position.z < pose0.position.z, `${kind} must advance deeper along -Z`);
    }
    if (kind === 'crane-up') {
      assert.ok(pose1.position.y > pose0.position.y, 'crane-up must elevate Y');
    }
    if (kind === 'dutch-push') {
      assert.ok(Math.abs(pose1.roll ?? 0) > 0.05, 'dutch-push must apply roll');
    }
  }

  // 3) Transition evaluation integrity
  const tr = evaluateTransition(
    { id: 't1', kind: 'z-flythrough', fromSceneId: 'a', toSceneId: 'b', startTime: 2, duration: 1.4 },
    2.7
  );
  assert.equal(tr.active, true);
  assert.ok(tr.cameraZPush < -1.0, 'z-flythrough should push into -Z at midpoint');

  // 4) Syntax check all CLI scripts
  for (const name of ['capture.mjs', 'contact-sheet.mjs', 'fetch-asset.mjs', 'measure.mjs', 'scaffold.mjs']) {
    const scriptPath = path.join(ROOT, 'scripts', name);
    const chk = spawnSync(process.execPath, ['--check', scriptPath], { encoding: 'utf8' });
    assert.equal(chk.status, 0, `${name} syntax check failed: ${chk.stderr}`);
  }

  // 5) Scaffolder dry verification in temp directory
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 's2f-smoke-'));
  try {
    const outDir = path.join(tmpDir, 'demo-space-reel');
    const res = spawnSync(
      process.execPath,
      [path.join(ROOT, 'scripts', 'scaffold.mjs'), '--out', outDir, '--name', 'demo-space-reel', '--aspect', '9:16'],
      { encoding: 'utf8' }
    );
    assert.equal(res.status, 0, `scaffold.mjs failed: ${res.stderr}`);
    assert.ok(fs.existsSync(path.join(outDir, 'src', 'engine', 'director', 'camera.ts')));
    assert.ok(fs.existsSync(path.join(outDir, 'src', 'engine', 'motion', 'vehicle.ts')));
    assert.ok(fs.existsSync(path.join(outDir, 'src', 'main.ts')));
    const pkg = JSON.parse(fs.readFileSync(path.join(outDir, 'package.json'), 'utf8'));
    assert.equal(pkg.name, 'demo-space-reel');
    assert.equal(pkg.license, 'AGPL-3.0');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  console.log('[smoke] ALL S2F-Silhouette v0.0.2 checks passed.');
}

runSmokeTests();
