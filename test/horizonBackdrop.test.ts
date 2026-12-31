import { describe, expect, it } from 'vitest';
import { buildHorizonBackdrop } from '../src/render/horizonBackdrop';
import { NetworkRoute } from '../src/track/NetworkRoute';
import { TRACKS, getTrackDef } from '../src/tracks/registry';

describe('buildHorizonBackdrop', () => {
  it('places every backdrop vertex well clear of all road edges on every playable circuit', () => {
    const circuits = TRACKS.filter(t => /^c\d+-/.test(t.id));
    expect(circuits.length).toBeGreaterThanOrEqual(8);

    for (const def of circuits) {
      const route = def.build();
      let cx = 0;
      let cz = 0;
      for (let i = 0; i < route.n; i++) {
        cx += route.px[i];
        cz += route.pz[i];
      }
      cx /= route.n;
      cz /= route.n;

      const mesh = buildHorizonBackdrop(route, cx, cz, false);
      const pos = mesh.geometry.attributes.position;
      expect(pos.count).toBeGreaterThan(0);

      // Collect dense road samples across every compiled edge (including splits/branches)
      const roadX: number[] = [];
      const roadZ: number[] = [];
      if (route instanceof NetworkRoute) {
        for (const edge of route.compiledEdges) {
          const stride = Math.max(1, Math.floor(edge.sampleCount / Math.max(4, Math.ceil(edge.length / 12))));
          for (let i = 0; i < edge.sampleCount; i += stride) {
            roadX.push(edge.px[i]);
            roadZ.push(edge.pz[i]);
          }
          if (edge.sampleCount > 0) {
            roadX.push(edge.px[edge.sampleCount - 1]);
            roadZ.push(edge.pz[edge.sampleCount - 1]);
          }
        }
      } else {
        for (let i = 0; i < route.n; i++) {
          roadX.push(route.px[i]);
          roadZ.push(route.pz[i]);
        }
      }

      let minDistSq = Infinity;
      for (let v = 0; v < pos.count; v++) {
        const vx = pos.getX(v);
        const vz = pos.getZ(v);
        for (let r = 0; r < roadX.length; r++) {
          const dx = vx - roadX[r];
          const dz = vz - roadZ[r];
          const d2 = dx * dx + dz * dz;
          if (d2 < minDistSq) minDistSq = d2;
        }
      }

      const minDist = Math.sqrt(minDistSq);
      expect(minDist, `${def.id} horizon backdrop min clearance was ${minDist.toFixed(1)} m`).toBeGreaterThanOrEqual(220);

      // Verify roof/slope normals never point straight downward (catches inverted box winding)
      const norm = mesh.geometry.attributes.normal;
      for (let v = 0; v < norm.count; v++) {
        expect(norm.getY(v), `${def.id} vertex ${v} has inverted downward normal`).toBeGreaterThan(-0.5);
      }
      mesh.geometry.dispose();
      (mesh.material as { dispose: () => void }).dispose();
    }
  });

  it('uses coastalRidge horizon profile on Kurogane Ridge with an open coastal sea sector', () => {
    const kurogane = getTrackDef('c2-kurogane-ridge');
    const arashi = getTrackDef('c4-arashi-dam');
    expect(kurogane.horizonProfile).toBe('coastalRidge');
    expect(arashi.horizonProfile).toBe('mountainCanyon');

    const kMesh = buildHorizonBackdrop(kurogane.build(), 0, 0, true);
    const aMesh = buildHorizonBackdrop(arashi.build(), 0, 0, true);
    try {
      // Kurogane opens its eastern sea sector, producing fewer ridge vertices than Arashi's full alpine ring.
      expect(kMesh.geometry.attributes.position.count).toBeLessThan(aMesh.geometry.attributes.position.count);
    } finally {
      kMesh.geometry.dispose();
      (kMesh.material as { dispose: () => void }).dispose();
      aMesh.geometry.dispose();
      (aMesh.material as { dispose: () => void }).dispose();
    }
  });
});
