import { useEffect, useRef } from "react";
import * as THREE from "three";

/**
 * Builds procedural PBR textures (albedo + bump + roughness) for an antique hammered
 * gold coin embossed with Common's concentric ring-and-dot mark.
 */
function createCoinTextures() {
  const size = 512;
  const colorCanvas = document.createElement("canvas");
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext("2d")!;

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext("2d")!;

  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.46;

  // Base metallic gold gradient
  const grad = cCtx.createRadialGradient(cx * 0.82, cy * 0.78, 12, cx, cy, r);
  grad.addColorStop(0, "#e5bc55");
  grad.addColorStop(0.55, "#c5922b");
  grad.addColorStop(0.88, "#9b6d16");
  grad.addColorStop(1, "#704b0b");
  cCtx.fillStyle = grad;
  cCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = "#787878";
  bCtx.fillRect(0, 0, size, size);

  // Subtle hammered surface pitting
  for (let i = 0; i < 950; i++) {
    const ang = (i * 2.39996) % (Math.PI * 2);
    const rad = Math.sqrt((i + 1) / 950) * (r * 0.92);
    const px = cx + Math.cos(ang) * rad;
    const py = cy + Math.sin(ang) * rad;
    const pr = 2 + (i % 6);
    cCtx.fillStyle = i % 2 === 0 ? "rgba(255, 232, 160, 0.06)" : "rgba(65, 40, 5, 0.08)";
    cCtx.beginPath();
    cCtx.arc(px, py, pr, 0, Math.PI * 2);
    cCtx.fill();

    bCtx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.1)";
    bCtx.beginPath();
    bCtx.arc(px, py, pr, 0, Math.PI * 2);
    bCtx.fill();
  }

  // Raised outer rim and radial milled tick marks (matching reference coin notches)
  cCtx.strokeStyle = "#b38122";
  cCtx.lineWidth = 26;
  cCtx.beginPath();
  cCtx.arc(cx, cy, r - 12, 0, Math.PI * 2);
  cCtx.stroke();

  bCtx.strokeStyle = "#dcdcdc";
  bCtx.lineWidth = 26;
  bCtx.beginPath();
  bCtx.arc(cx, cy, r - 12, 0, Math.PI * 2);
  bCtx.stroke();

  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const x1 = cx + Math.cos(a) * (r - 24);
    const y1 = cy + Math.sin(a) * (r - 24);
    const x2 = cx + Math.cos(a) * (r + 4);
    const y2 = cy + Math.sin(a) * (r + 4);
    cCtx.strokeStyle = "rgba(60, 38, 4, 0.45)";
    cCtx.lineWidth = 4;
    cCtx.beginPath();
    cCtx.moveTo(x1, y1);
    cCtx.lineTo(x2, y2);
    cCtx.stroke();

    bCtx.strokeStyle = "#303030";
    bCtx.lineWidth = 5;
    bCtx.beginPath();
    bCtx.moveTo(x1, y1);
    bCtx.lineTo(x2, y2);
    bCtx.stroke();
  }

  // Recessed inner field ring
  cCtx.strokeStyle = "rgba(75, 48, 8, 0.55)";
  cCtx.lineWidth = 5;
  cCtx.beginPath();
  cCtx.arc(cx, cy, r - 30, 0, Math.PI * 2);
  cCtx.stroke();

  bCtx.strokeStyle = "#404040";
  bCtx.lineWidth = 6;
  bCtx.beginPath();
  bCtx.arc(cx, cy, r - 30, 0, Math.PI * 2);
  bCtx.stroke();

  // Embossed Common geometric mark (segmented ring + center dot + Hedera bar)
  const drawEmblem = (ctx: CanvasRenderingContext2D, stroke: string, fill: string) => {
    ctx.save();
    ctx.strokeStyle = stroke;
    ctx.fillStyle = fill;
    ctx.lineCap = "round";
    ctx.lineWidth = 28;

    const arcs = 3;
    const span = (Math.PI * 2) / arcs;
    for (let i = 0; i < arcs; i++) {
      const start = i * span + 0.24;
      const end = (i + 1) * span - 0.24;
      ctx.beginPath();
      ctx.arc(cx, cy, 108, start, end);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(cx, cy, 32, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  drawEmblem(cCtx, "#ddb046", "#ddb046");
  drawEmblem(bCtx, "#ffffff", "#ffffff");

  const colorTex = new THREE.CanvasTexture(colorCanvas);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  const bumpTex = new THREE.CanvasTexture(bumpCanvas);
  return { colorTex, bumpTex };
}

/**
 * Real-time Three.js 3D tumbling arc of 5 hammered gold coins bridging the two hero smartphones.
 */
export default function HeroCoinArc() {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const width = container.clientWidth || 760;
    const height = container.clientHeight || 340;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 100);
    camera.position.set(0, 0.15, 9.2);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.appendChild(renderer.domElement);

    // Warm Renaissance studio lighting
    const ambient = new THREE.AmbientLight(0xfff1d6, 1.35);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xfff5dc, 2.4);
    keyLight.position.set(4, 6, 7);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xffe1a0, 1.4);
    rimLight.position.set(-5, -2, 4);
    scene.add(rimLight);

    const backLight = new THREE.DirectionalLight(0xd9e4ff, 0.65);
    backLight.position.set(0, 4, -6);
    scene.add(backLight);

    const { colorTex, bumpTex } = createCoinTextures();

    const edgeMat = new THREE.MeshStandardMaterial({
      color: 0xa47418,
      metalness: 0.78,
      roughness: 0.36,
    });
    const faceMat = new THREE.MeshStandardMaterial({
      map: colorTex,
      bumpMap: bumpTex,
      bumpScale: 0.055,
      metalness: 0.5,
      roughness: 0.3,
    });

    // CylinderGeometry rotated so face points along +Z initially
    const coinGeo = new THREE.CylinderGeometry(0.6, 0.6, 0.12, 48, 1);
    coinGeo.rotateX(Math.PI / 2);

    // Subtle notched outer rim ring
    const rimGeo = new THREE.TorusGeometry(0.595, 0.026, 10, 48);

    const slots = [
      { x: -2.62, y: -0.04, z: 0.12, rx: 0.14, ry: 0.32, rz: -0.18, speedY: 0.58, phase: 0.1 },
      { x: -1.34, y: 0.84, z: 0.28, rx: 0.1, ry: -0.22, rz: 0.12, speedY: 0.52, phase: 1.3 },
      { x: 0.02, y: 0.96, z: 0.24, rx: -0.1, ry: 0.18, rz: -0.14, speedY: 0.62, phase: 2.4 },
      { x: 1.36, y: 0.38, z: 0.14, rx: 0.14, ry: -0.35, rz: 0.16, speedY: 0.54, phase: 3.6 },
      { x: 2.6, y: -0.26, z: 0.06, rx: -0.12, ry: 0.28, rz: -0.14, speedY: 0.64, phase: 4.9 },
    ];

    const coins: THREE.Group[] = slots.map((slot) => {
      const group = new THREE.Group();
      const body = new THREE.Mesh(coinGeo, [edgeMat, faceMat, faceMat]);
      const rim = new THREE.Mesh(rimGeo, edgeMat);
      group.add(body);
      group.add(rim);
      group.position.set(slot.x, slot.y, slot.z);
      group.rotation.set(slot.rx, slot.ry, slot.rz);
      scene.add(group);
      return group;
    });

    const pointer = { x: 0, y: 0 };
    const onPointerMove = (e: PointerEvent) => {
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = (e.clientY / window.innerHeight) * 2 - 1;
      pointer.x = nx;
      pointer.y = ny;
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    const onResize = () => {
      const w = container.clientWidth || 760;
      const h = container.clientHeight || 340;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    let rafId = 0;
    const startMs = performance.now();

    const animate = () => {
      const t = (performance.now() - startMs) * 0.001;
      coins.forEach((coin, i) => {
        const slot = slots[i];
        if (!reducedMotion) {
          coin.rotation.y = slot.ry + Math.sin(t * slot.speedY + slot.phase) * 0.62 + pointer.x * 0.28;
          coin.rotation.x = slot.rx + Math.cos(t * 0.9 + slot.phase) * 0.18 + pointer.y * 0.14;
          coin.position.y = slot.y + Math.sin(t * 1.45 + slot.phase) * 0.07;
        }
      });
      renderer.render(scene, camera);
      if (!reducedMotion) {
        rafId = requestAnimationFrame(animate);
      }
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("resize", onResize);
      coinGeo.dispose();
      rimGeo.dispose();
      edgeMat.dispose();
      faceMat.dispose();
      colorTex.dispose();
      bumpTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return <div ref={containerRef} className="cl-hero-coins" aria-hidden="true" />;
}
