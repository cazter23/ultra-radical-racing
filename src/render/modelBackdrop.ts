import * as THREE from 'three';

/** Printed backdrop in camera space. Depth testing lets the real roof and windscreen cut into the type. */
export function modelBackdrop(camera: THREE.PerspectiveCamera) {
  const paper = document.createElement('canvas');
  paper.width = 2048;
  paper.height = 768;
  const ctx = paper.getContext('2d')!;
  const map = new THREE.CanvasTexture(paper);
  map.colorSpace = THREE.SRGBColorSpace;
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ map, fog: false }));
  panel.visible = false;
  camera.add(panel);
  let name = '';
  const font = 'italic 800 500px "Barlow Condensed"';
  function print() {
    const style = getComputedStyle(document.documentElement);
    const ink = (key: string) => style.getPropertyValue('--' + key).trim();
    ctx.fillStyle = ink('white');
    ctx.fillRect(0, 0, paper.width, paper.height);
    ctx.fillStyle = ink('magenta');
    ctx.beginPath();
    ctx.arc(1905, 518, 360, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = ink('white');
    for (let y = 0; y < 48; y++) {
      for (let x = 0; x < 32; x++) {
        ctx.beginPath();
        ctx.arc(1570 + 16 * x + y % 2 * 8, y * 16, Math.max(0, 7 - x * .24), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.save();
    ctx.font = font;
    const text = name.toUpperCase();
    const measure = ctx.measureText(text);
    ctx.translate(651, 550);
    ctx.scale(1320 / measure.width, 460 / measure.actualBoundingBoxAscent);
    ctx.fillStyle = ink('cyan');
    ctx.fillText(text, -8, 7);
    ctx.fillStyle = ink('navy');
    ctx.fillText(text, 0, 0);
    ctx.restore();
    map.needsUpdate = true;
  }
  function select(next: string) {
    if (name === next) return;
    name = next;
    if (document.fonts.check(font)) print();
    else void document.fonts.load(font).then(() => {
      if (name === next && panel.parent) print();
    });
  }
  function frame(offset: number) {
    const depth = 12 * Math.max(1, 16 / 9 / camera.aspect);
    const height = 2 * depth * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const width = height * camera.aspect;
    panel.scale.set(width * 1.04, height * .66, 1);
    panel.position.set(-width * offset, height * .17, -depth);
  }
  function dispose() {
    panel.removeFromParent();
    panel.geometry.dispose();
    panel.material.dispose();
    map.dispose();
  }
  return { panel, select, frame, dispose };
}
