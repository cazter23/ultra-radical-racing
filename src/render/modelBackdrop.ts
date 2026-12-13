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
    const grad = ctx.createLinearGradient(0, 0, paper.width, paper.height);
    grad.addColorStop(0, '#050a14');
    grad.addColorStop(0.55, '#091826');
    grad.addColorStop(1, '#0d2436');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, paper.width, paper.height);

    // Subtle studio rim glow orbs right-of-center behind the car silhouette.
    const cyanOrb = ctx.createRadialGradient(1680, 440, 20, 1680, 440, 540);
    cyanOrb.addColorStop(0, 'rgba(0, 229, 255, 0.16)');
    cyanOrb.addColorStop(0.55, 'rgba(0, 229, 255, 0.05)');
    cyanOrb.addColorStop(1, 'rgba(0, 229, 255, 0)');
    ctx.fillStyle = cyanOrb;
    ctx.fillRect(0, 0, paper.width, paper.height);

    const magentaOrb = ctx.createRadialGradient(1260, 210, 10, 1260, 210, 420);
    magentaOrb.addColorStop(0, 'rgba(255, 36, 106, 0.11)');
    magentaOrb.addColorStop(0.6, 'rgba(255, 36, 106, 0.03)');
    magentaOrb.addColorStop(1, 'rgba(255, 36, 106, 0)');
    ctx.fillStyle = magentaOrb;
    ctx.fillRect(0, 0, paper.width, paper.height);

    // Architectural micro-grid (64 px pitch).
    ctx.strokeStyle = 'rgba(120, 215, 255, 0.045)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= paper.width; x += 64) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, paper.height);
    }
    for (let y = 0; y <= paper.height; y += 64) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(paper.width, y + 0.5);
    }
    ctx.stroke();

    // Sleek geometric telemetry arcs behind car.
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.24)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(1820, 440, 340, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 36, 106, 0.18)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(1820, 440, 388, 0.65 * Math.PI, 1.55 * Math.PI);
    ctx.stroke();

    ctx.save();
    ctx.font = font;
    const text = name.toUpperCase();
    const measure = ctx.measureText(text);
    ctx.translate(651, 550);
    ctx.scale(1320 / measure.width, 460 / measure.actualBoundingBoxAscent);
    ctx.fillStyle = 'rgba(0, 229, 255, 0.12)';
    ctx.fillText(text, -6, 5);
    ctx.fillStyle = 'rgba(220, 240, 255, 0.09)';
    ctx.fillText(text, 0, 0);
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.36)';
    ctx.lineWidth = 4;
    ctx.strokeText(text, 0, 0);
    ctx.restore();

    // Sleek diagonal studio reflection band & 2045 corner bracket ticks.
    const band = ctx.createLinearGradient(880, 0, 1480, paper.height);
    band.addColorStop(0, 'rgba(0, 229, 255, 0)');
    band.addColorStop(0.5, 'rgba(0, 229, 255, 0.045)');
    band.addColorStop(1, 'rgba(0, 229, 255, 0)');
    ctx.fillStyle = band;
    ctx.beginPath();
    ctx.moveTo(980, 0);
    ctx.lineTo(1320, 0);
    ctx.lineTo(1060, paper.height);
    ctx.lineTo(720, paper.height);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(0, 229, 255, 0.34)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(24, 68); ctx.lineTo(24, 24); ctx.lineTo(68, 24);
    ctx.moveTo(paper.width - 68, 24); ctx.lineTo(paper.width - 24, 24); ctx.lineTo(paper.width - 24, 68);
    ctx.stroke();

    // Subtle bottom horizon accent hairline.
    ctx.fillStyle = 'rgba(0, 229, 255, 0.35)';
    ctx.fillRect(0, paper.height - 3, paper.width, 3);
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
