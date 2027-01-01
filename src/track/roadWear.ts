// Static road wear. Source rows keep separate levels and split branches independent in XZ.
import * as THREE from 'three';
import { gridSlot } from '../game/grid';
import type { CompiledEdge, NetworkRoute } from './NetworkRoute';

const { smoothstep, lerp } = THREE.MathUtils;
const GRID_SIZE = 6;
const GRID_OFFSET = Math.abs(gridSlot(0, GRID_SIZE, 0).lane);

export function createRoadWear(route: NetworkRoute, joints: ReadonlyMap<string, number[]>) {
  const main = new Map(route.occurrences.map(o => [o.edgeId, o]));
  const branches = new Map<string, number>();
  for (const split of route.legalSplits) {
    let distance = 0;
    for (const id of split.branchEdgeIds) {
      branches.set(id, distance);
      distance += route.edgeById(id)!.length;
    }
  }
  const mouths = new Map<string, number[]>();
  for (const j of route.junctions) {
    for (const m of j.mouths) {
      if (m.kind !== 'approach' || m.sampleIndex === undefined) continue;
      if (!mouths.has(m.id)) mouths.set(m.id, []);
      mouths.get(m.id)!.push(route.edgeById(m.id)!.sampleU[m.sampleIndex]);
    }
  }
  const slots = Array.from({ length: GRID_SIZE }, (_, k) => gridSlot(k, GRID_SIZE, route.startS));
  const rows: { edge: CompiledEdge; i: number; indices: ArrayLike<number>; a?: number; b?: number }[] = [];

  function attach(geo: THREE.BufferGeometry, count: number) {
    const uv = new Float32Array(count * 2);
    const wear = new Float32Array(count * 4);
    const section = new Float32Array(count * 4);
    for (const { edge, i, indices, a, b } of rows) {
      const occ = main.get(edge.id);
      const dir = occ?.direction ?? 1;
      const u = edge.sampleU[i];
      const s = occ ? occ.startS + (dir > 0 ? u : edge.length - u) : (branches.get(edge.id) ?? 0) + u;
      let fade = 1;
      for (const mouth of mouths.get(edge.id) ?? []) {
        fade = Math.min(fade, smoothstep(Math.abs(u - mouth), 1, 12));
      }
      for (const gap of edge.barrierGaps) {
        fade = Math.min(fade, smoothstep(Math.max(gap.startU - u, u - gap.endU), 0, 10));
      }
      // Suppress interpolation across the last row where the distance UV wraps to zero.
      if (occ) fade *= smoothstep(Math.min(s, route.length - s), 2, 10);
      let cover = 0;
      const gallery = route.definition.kuroganeArea?.gallery;
      if (gallery?.edgeId === edge.id) {
        cover = 0.8 * smoothstep(Math.min(u - gallery.startU, gallery.endU - u), -2, 9);
      }
      for (const t of edge.definition.tunnels ?? []) {
        cover = Math.max(cover, smoothstep(Math.min(u - t.startU, t.endU - u), -2, 9));
      }
      let joint = 0;
      for (const j of joints.get(edge.id) ?? []) {
        joint = Math.max(joint, 1 - smoothstep(Math.abs(u - j), 0.3, 3.2));
      }

      // Preview curvature in metres, independent of sample density. Approach from outside,
      // cut inside on the bend, and retain a softer trace on exit.
      const bend = (offset: number) => {
        let k = i;
        if (!occ) {
          while (k + 1 < edge.sampleCount && edge.sampleU[k + 1] <= u + offset) k++;
          while (k > 0 && edge.sampleU[k] > u + offset) k--;
        }
        const c = occ ? route.curvatureAt(s + offset) : edge.curvature[k];
        return Math.sign(c) * smoothstep(Math.abs(c), 0.003, 0.019);
      };
      // Average over windows so a straight-to-arc transition cannot kink the tyre paths.
      let ahead = 0, turn = 0, trail = 0;
      for (let d = -10; d <= 10; d += 2) {
        ahead += bend(26 + d) / 11;
        turn += bend(d) / 11;
        trail += bend(-22 + d) / 11;
      }
      const brake = Math.max(Math.abs(ahead), Math.abs(turn) * 0.77, Math.abs(trail) * 0.34);
      const left = edge.leftRibbonOffsets[i], right = edge.rightRibbonOffsets[i];
      const sweep = (turn - 0.46 * ahead * (1 - Math.abs(turn)) + 0.12 * trail)
        * Math.min(4, (right - left) * 0.21);

      // Signed launch intensity selects the staggered column. Wrap slots behind Minato's line.
      let launch = 0;
      if (occ) for (const slot of slots) {
        const d = route.wrapS(s - slot.s + 2) - 2;
        if (d < 5) {
          const v = Math.sign(slot.lane) * smoothstep(d, -2, 0) * (1 - smoothstep(d, 0, 5));
          if (Math.abs(v) > Math.abs(launch)) launch = v;
        }
      }
      for (let k = 0; k < indices.length; k++) {
        const v = indices[k];
        const lateral = lerp(a ?? left, b ?? right, k / (indices.length - 1));
        uv[v * 2] = lateral * dir / 12;
        uv[v * 2 + 1] = s / 48;
        wear.set([sweep, brake, cover, fade], v * 4);
        section.set([lateral - left, right - lateral, launch, joint], v * 4);
      }
    }
    geo.setAttribute('uv1', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('roadWear', new THREE.BufferAttribute(wear, 4));
    geo.setAttribute('roadSection', new THREE.BufferAttribute(section, 4));
  }

  return {
    visitRow(edge: CompiledEdge, i: number, indices: ArrayLike<number>, a?: number, b?: number) {
      rows.push({ edge, i, indices, a, b });
    },
    attach,
  };
}

// Keep the same draw and texture fetches on both graphics presets.
export function applyRoadWear(shader: Parameters<THREE.Material['onBeforeCompile']>[0], overlay = false) {
  const varying = 'varying vec4 vWear; varying vec4 vSection; varying float vLateral;';
  shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
    #ifndef USE_UV1
      attribute vec2 uv1;
    #endif
    attribute vec4 roadWear;
    attribute vec4 roadSection;
    ${varying}`).replace('#include <project_vertex>', `#include <project_vertex>
    vWear = roadWear;
    vSection = roadSection;
    vLateral = uv1.x * 12.0;`);
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
    ${varying}`).replace('#include <color_fragment>', `#include <color_fragment>
    float edgeDistance = min(vSection.x, vSection.y);
    float shoulder = 1.0 - smoothstep(0.1, 1.65, edgeDistance);
    float drain = 1.0 - smoothstep(0.03, 0.23, abs(edgeDistance - 0.68));
    float trackDistance = abs(abs(vLateral - vWear.x) - 0.88);
    float rubber = 1.0 - smoothstep(0.08, 0.42 + vWear.y * 0.58, trackDistance);
    float launchDistance = abs(abs(abs(vLateral) - ${GRID_OFFSET.toFixed(2)}) - 0.88);
    float launch = max(0.0, sign(vLateral) * vSection.z)
      * (1.0 - smoothstep(0.08, 0.31, launchDistance));
    float dirt = shoulder * (0.14 + 0.26 * vWear.z) + 0.10 * drain;
    float traffic = rubber * (0.038 + 0.23 * vWear.y) * (1.0 - vSection.w);
    diffuseColor.rgb *= clamp(1.0 - vWear.w * (traffic + dirt + 0.15 * vSection.w) - 0.34 * launch, 0.25, 1.0);
    ${overlay ? '' : 'float localWetness = uRoadWetness * (1.0 - vWear.z) * (1.0 - 0.55 * vSection.w);'}`);
  if (!overlay) {
    const ao = THREE.ShaderChunk.aomap_fragment.replace(
      'reflectedLight.indirectDiffuse *= ambientOcclusion;',
      'ambientOcclusion = mix(1.0, ambientOcclusion, vWear.w); reflectedLight.indirectDiffuse *= ambientOcclusion;',
    );
    shader.fragmentShader = shader.fragmentShader.replace('#include <aomap_fragment>', ao);
  }
}
