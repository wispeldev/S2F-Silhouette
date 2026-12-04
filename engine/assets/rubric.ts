import type {
  AssetManifestEntry,
  AssetStrategyDecision,
  ElementSpec,
  MaterialClass,
} from '../core/types.ts';

export interface RubricRuleSummary {
  kind: ElementSpec['kind'];
  defaultStrategy: AssetStrategyDecision['strategy'];
  preferredSource: AssetStrategyDecision['preferredSource'];
  criteria: string;
}

/**
 * Declarative summary of Shadow Stage's Procedural-vs-Asset Decision Rubric.
 */
export const RUBRIC_RULES: readonly RubricRuleSummary[] = [
  {
    kind: 'sky',
    defaultStrategy: 'procedural',
    preferredSource: 'internal',
    criteria: 'Backlit sky domes, eclipse cores, stars, and clouds are shader-driven.',
  },
  {
    kind: 'mist',
    defaultStrategy: 'procedural',
    preferredSource: 'internal',
    criteria: 'Volumetric mist ribbons and god-rays require continuous FBM shader fields.',
  },
  {
    kind: 'terrain',
    defaultStrategy: 'procedural',
    preferredSource: 'internal',
    criteria: 'Ridges, gorges, dunes, and walk surfaces must match deterministic height functions.',
  },
  {
    kind: 'water',
    defaultStrategy: 'procedural',
    preferredSource: 'internal',
    criteria: 'Reflective water planes and ripples belong to animated procedural shaders.',
  },
  {
    kind: 'particles',
    defaultStrategy: 'procedural',
    preferredSource: 'internal',
    criteria: 'Dust motes, embers, and ash are instanced/point-sprite procedural simulations.',
  },
  {
    kind: 'foliage',
    defaultStrategy: 'procedural',
    preferredSource: 'internal',
    criteria: 'Recursive branching trees and reeds bend seamlessly with vertex wind uniforms.',
  },
  {
    kind: 'architecture',
    defaultStrategy: 'procedural',
    preferredSource: 'internal',
    criteria: 'Viaducts, arches, bridges, and proscenia align to exact stage dimensions procedurally.',
  },
  {
    kind: 'hero',
    defaultStrategy: 'procedural',
    preferredSource: 'internal',
    criteria: 'Articulated bipedal/quadruped rigs require exact kinematic joints; unrigged emblems can use SVG.',
  },
  {
    kind: 'creature',
    defaultStrategy: 'fetch-svg',
    preferredSource: 'phylopic',
    criteria: 'Biological fauna silhouettes (owls, camels, wolves) gain crisp anatomy from PhyloPic CC0 SVGs.',
  },
  {
    kind: 'ornament',
    defaultStrategy: 'fetch-svg',
    preferredSource: 'iconify',
    criteria: 'Clockwork dials, compasses, crescents, and filigree details use MIT/CC0 Iconify vectors.',
  },
  {
    kind: 'prop',
    defaultStrategy: 'fetch-glb',
    preferredSource: 'polyhaven',
    criteria: 'Complex 3D mechanical props (lanterns, ships, astrolabes) use stripped CC0 PolyHaven GLBs.',
  },
] as const;

/**
 * Evaluates an ElementSpec and returns whether it should be synthesized procedurally
 * or fetched & unified from a verified open-license SVG/GLB repository.
 */
export function decideAssetStrategy(spec: ElementSpec): AssetStrategyDecision {
  // 1. Continuous world, atmospheric, and height-coupled systems stay strictly procedural.
  if (
    spec.kind === 'terrain' ||
    spec.kind === 'sky' ||
    spec.kind === 'mist' ||
    spec.kind === 'water' ||
    spec.kind === 'particles'
  ) {
    return {
      strategy: 'procedural',
      preferredSource: 'internal',
      rationale: `${spec.kind} requires continuous stage-coupled geometry or shaders; keep procedural.`,
    };
  }

  // 2. Organic branching flora and wind-responsive foliage stay procedural for natural sway.
  if (spec.kind === 'foliage') {
    if (spec.complexity === 'ornate-biological' && spec.hasPreferredAssetQuery) {
      return {
        strategy: 'fetch-svg',
        preferredSource: 'phylopic',
        rationale: 'Ornamental botanical emblem requested with explicit vector query; fetch CC0 SVG.',
      };
    }
    return {
      strategy: 'procedural',
      preferredSource: 'internal',
      rationale: 'Branching trees, grasses, and vines need deterministic silhouette variation and wind-height attributes.',
    };
  }

  // 3. Articulated hero rigs require guaranteed kinematic bone/pivot hierarchies.
  if (spec.kind === 'hero') {
    if (spec.needsArticulation !== false) {
      return {
        strategy: 'procedural',
        preferredSource: 'internal',
        rationale: 'Articulated hero requires deterministic IK/FK limb pivots, cloak sway, and lantern rig.',
      };
    }
    return {
      strategy: 'fetch-svg',
      preferredSource: 'phylopic',
      rationale: 'Non-articulated silhouette figure can leverage a crisp CC0 SVG contour.',
    };
  }

  // 4. Creatures: articulated 4-leg galloping/leaping rigs stay procedural; static/soaring side-profiles fetch PhyloPic CC0.
  if (spec.kind === 'creature') {
    if (spec.needsArticulation) {
      return {
        strategy: 'procedural',
        preferredSource: 'internal',
        rationale: 'Articulated creature (4-legged warhorse gallop, bounding wolf, multi-jointed raptor) requires procedural IK/FK limb joints.',
      };
    }
    if (spec.complexity === 'simple' && !spec.hasPreferredAssetQuery) {
      return {
        strategy: 'procedural',
        preferredSource: 'internal',
        rationale: 'Simple distant flock/creature shapes are lighter as procedural silhouettes.',
      };
    }
    return {
      strategy: 'fetch-svg',
      preferredSource: 'phylopic',
      rationale: 'Side-profile biological silhouette (e.g., wolf crest, soaring eagle, steppe horse) should be fetched from PhyloPic CC0 and unified into 2.5D.',
    };
  }

  // 5. Ornate filigree, clockwork faces, compasses, and heraldic motifs come from Iconify MIT/CC0 SVGs.
  if (spec.kind === 'ornament') {
    return {
      strategy: 'fetch-svg',
      preferredSource: 'iconify',
      rationale: 'Precision filigree, clockwork, and celestial ornament geometry is best sourced from MIT/CC0 Iconify vectors.',
    };
  }

  // 6. Complex 3D props and mechanical assemblies leverage stripped PolyHaven CC0 GLBs when requested.
  if (spec.kind === 'prop') {
    if (spec.complexity === 'mechanical-3d' || spec.hasPreferredAssetQuery) {
      return {
        strategy: 'fetch-glb',
        preferredSource: 'polyhaven',
        rationale: '3D mechanical prop gains genuine multi-angle rim-glow depth from a PBR-stripped PolyHaven CC0 GLB.',
      };
    }
    return {
      strategy: 'procedural',
      preferredSource: 'internal',
      rationale: 'Simple geometric prop is faster and lighter to synthesize procedurally.',
    };
  }

  // 7. Architecture defaults to procedural stage-fit masonry unless explicitly mechanical-3D.
  if (spec.kind === 'architecture') {
    if (spec.complexity === 'mechanical-3d' && spec.hasPreferredAssetQuery) {
      return {
        strategy: 'fetch-glb',
        preferredSource: 'polyhaven',
        rationale: 'Complex 3D architectural centerpiece specified with asset query; unify CC0 GLB.',
      };
    }
    return {
      strategy: 'procedural',
      preferredSource: 'internal',
      rationale: 'Stage-aligned viaducts, arches, bridges, and towers must match world Z-planes procedurally.',
    };
  }

  return {
    strategy: 'procedural',
    preferredSource: 'internal',
    rationale: 'Default fallback to deterministic procedural synthesis.',
  };
}

/**
 * Infers the procedural surface relief class for a silhouette asset or element ID.
 */
export function inferMaterialClass(specOrId: Pick<ElementSpec, 'id' | 'kind'> | string): MaterialClass {
  const text = (typeof specOrId === 'string' ? specOrId : `${specOrId.id} ${specOrId.kind}`).toLowerCase();
  if (/(shield|axe|sword|blade|armor|helmet|metal|brass|brazier|iron|gear|clockwork|compass|trim|clamp|bolt)/.test(text)) {
    return 'hammered-metal';
  }
  if (/(lantern|wood|watchtower|gate|post|plank|bridge|palisade|proscenium|haft|handle|shaft|tug)/.test(text)) {
    return 'carved-wood';
  }
  if (/(cliff|rock|crag|stone|strata|fortress|arch|viaduct|pillar|monolith|terrain)/.test(text)) {
    return 'stone-strata';
  }
  if (/(tree|pine|juniper|bark|branch|vine|foliage|bramble|acacia|oak|willow)/.test(text)) {
    return 'gnarled-bark';
  }
  if (/(banner|cape|cloak|kaftan|felt|tent|yurt|scarf|wolf|bozkurt|horse|camel|owl|eagle|raptor)/.test(text)) {
    return 'woven-felt';
  }
  return 'velvet-paper';
}

/**
 * Finds the best cached manifest entry matching a query and optional format.
 */
export function findManifestMatch(
  manifest: readonly AssetManifestEntry[],
  query: string,
  format?: AssetManifestEntry['format']
): AssetManifestEntry | undefined {
  const q = query.trim().toLowerCase();
  return manifest.find((entry) => {
    if (format && entry.format !== format) return false;
    return (
      entry.query.toLowerCase() === q ||
      entry.id.toLowerCase().includes(q) ||
      entry.localPath.toLowerCase().includes(q)
    );
  });
}
