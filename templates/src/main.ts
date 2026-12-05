import {
  getPresetTargetAspect,
  parseAspectPreset,
} from './engine/core/aspect.ts';
import { AspectPreset, DebugMode } from './engine/core/types.ts';
import { StoryDirector } from './engine/director/director.ts';
import { createStarterWorld } from './world-template.ts';

const DEFAULT_ASPECT: AspectPreset = '16:9';

function computeStageSize(
  preset: AspectPreset,
  isCaptureMode: boolean,
  hasExplicitAspectParam: boolean
): { width: number; height: number } {
  const winW = Math.max(2, window.innerWidth || 1280);
  const winH = Math.max(2, window.innerHeight || 720);

  if (isCaptureMode) {
    return { width: winW, height: winH };
  }

  const targetAspect = getPresetTargetAspect(preset);
  const winAspect = winW / winH;

  // If no explicit aspect override was requested and default matches window orientation, fill viewport.
  if (!hasExplicitAspectParam && preset === '16:9' && Math.abs(winAspect - targetAspect) < 0.25) {
    return { width: winW, height: winH };
  }

  if (winAspect > targetAspect) {
    const height = winH;
    const width = Math.max(2, Math.round(height * targetAspect));
    return { width, height };
  }
  const width = winW;
  const height = Math.max(2, Math.round(width / targetAspect));
  return { width, height };
}

async function bootstrap(): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  const aspectParam = parseAspectPreset(params.get('aspect'));
  let activeAspect: AspectPreset = aspectParam ?? DEFAULT_ASPECT;
  const isCaptureMode = params.get('capture') === '1' || params.get('capture') === 'true';
  const initialTimeParam = Number.parseFloat(params.get('t') ?? '0');
  const initialTime = Number.isFinite(initialTimeParam) ? Math.max(0, initialTimeParam) : 0;

  const root = document.getElementById('stage-root');
  if (!root) {
    throw new Error('Missing #stage-root element');
  }

  const hud = document.getElementById('hud');
  if (isCaptureMode && hud) {
    hud.classList.add('hidden');
  }

  const applyContainerSize = (): { width: number; height: number } => {
    const size = computeStageSize(activeAspect, isCaptureMode, Boolean(aspectParam));
    if (isCaptureMode) {
      root.style.width = '100%';
      root.style.height = '100%';
    } else {
      root.style.width = `${size.width}px`;
      root.style.height = `${size.height}px`;
    }
    return size;
  };

  const initialSize = applyContainerSize();
  const director = new StoryDirector(root, initialSize.width, initialSize.height, activeAspect);

  const aspectSelect = document.getElementById('aspect-select') as HTMLSelectElement | null;
  const debugSelect = document.getElementById('debug-select') as HTMLSelectElement | null;
  const btnPlay = document.getElementById('btn-play') as HTMLButtonElement | null;
  const btnAudio = document.getElementById('btn-audio') as HTMLButtonElement | null;
  const scrubber = document.getElementById('scrubber') as HTMLInputElement | null;
  const timecodeEl = document.getElementById('timecode');
  const titleEl = document.getElementById('world-title');
  const subtitleEl = document.getElementById('scene-subtitle');
  const cinemaSubtitleEl = document.getElementById('cinema-subtitle');

  if (aspectSelect) {
    aspectSelect.value = activeAspect;
  }

  const syncCinemaSubtitle = () => {
    if (!cinemaSubtitleEl) return;
    const spec = director.getWorldSpec();
    const cues = spec?.subtitles;
    if (!cues || cues.length === 0) {
      cinemaSubtitleEl.classList.add('empty');
      cinemaSubtitleEl.textContent = '';
      return;
    }
    const t = director.getCurrentTime();
    const active = cues.find((c) => t >= c.start && t <= c.end);
    if (!active || !active.text) {
      cinemaSubtitleEl.classList.add('empty');
      cinemaSubtitleEl.textContent = '';
      return;
    }
    cinemaSubtitleEl.classList.remove('empty');
    cinemaSubtitleEl.textContent = active.speaker ? `${active.speaker}: ${active.text}` : active.text;
  };

  const syncHud = () => {
    syncCinemaSubtitle();
    if (isCaptureMode) return;
    const spec = director.getWorldSpec();
    if (!spec) return;
    const t = director.getCurrentTime();
    if (titleEl) titleEl.textContent = spec.title;
    if (subtitleEl) subtitleEl.textContent = director.getActiveSceneTitle() || spec.subtitle;
    if (scrubber) {
      scrubber.max = String(spec.duration);
      scrubber.value = t.toFixed(2);
    }
    if (timecodeEl) {
      timecodeEl.textContent = `${t.toFixed(2)}s / ${spec.duration.toFixed(2)}s`;
    }
  };

  await director.loadWorld(createStarterWorld, initialTime);
  if (window.__shadowStage) {
    const origSeek = window.__shadowStage.seek;
    const origStep = window.__shadowStage.step;
    window.__shadowStage.seek = (t: number) => {
      origSeek(t);
      syncCinemaSubtitle();
    };
    window.__shadowStage.step = (dt: number) => {
      origStep(dt);
      syncCinemaSubtitle();
    };
  }
  syncHud();

  window.addEventListener('resize', () => {
    const nextSize = applyContainerSize();
    director.setSize(nextSize.width, nextSize.height, activeAspect);
  });

  if (isCaptureMode) {
    // Capture mode runs deterministically via window.__shadowStage.seek / step
    return;
  }

  let playing = true;
  let lastFrameMs = performance.now();

  const tick = (nowMs: number) => {
    const dt = Math.min(0.08, Math.max(0, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;

    if (playing) {
      const spec = director.getWorldSpec();
      if (spec) {
        if (director.getCurrentTime() >= spec.duration - 0.001) {
          director.seek(0);
        } else {
          director.step(dt);
        }
        syncHud();
      }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);

  aspectSelect?.addEventListener('change', () => {
    const chosen = parseAspectPreset(aspectSelect.value);
    if (!chosen) return;
    activeAspect = chosen;
    const nextSize = applyContainerSize();
    director.setSize(nextSize.width, nextSize.height, activeAspect);
  });

  btnPlay?.addEventListener('click', () => {
    playing = !playing;
    btnPlay.textContent = playing ? 'Pause' : 'Play';
  });

  btnAudio?.addEventListener('click', async () => {
    const active = await director.toggleLiveAudio();
    if (btnAudio) {
      btnAudio.textContent = active ? 'Audio: On' : 'Audio: Off';
    }
  });

  scrubber?.addEventListener('input', () => {
    const nextT = Number.parseFloat(scrubber.value);
    if (Number.isFinite(nextT)) {
      director.seek(nextT);
      syncHud();
    }
  });

  debugSelect?.addEventListener('change', () => {
    director.setDebugMode(debugSelect.value as DebugMode);
  });
}

bootstrap().catch((err) => {
  console.error('[S2F-Silhouette] Bootstrap error:', err);
});
