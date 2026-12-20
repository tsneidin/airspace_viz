import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { loadGroundMapAndTerrain } from '../services/mapTerrain';
import {
  AIRSPACE_COLORS,
  type Airport,
  type AirspaceExcursion,
  type AirspaceVolume,
  type BasemapType,
  type LayerVisibility,
  type Waypoint,
} from '../types/airspace';
import { ftToNm, latLonToNm, nmToLatLon } from '../utils/geo';

interface AirspaceViewportProps {
  airport: Airport;
  airspaces: AirspaceVolume[];
  waypoints: Waypoint[];
  conflictIds: Set<string>;
  excursions: AirspaceExcursion[];
  visibility: LayerVisibility;
  disregardMoa: boolean;
  basemap: BasemapType;
  verticalExaggeration: number;
  navMode: 'orbit' | 'pan';
  plotMode: boolean;
  plotAltFt: number;
  selectedAirspaceId: string | null;
  playbackProgress: number; // 0..1
  onSelectAirspace: (vol: AirspaceVolume | null) => void;
  onAddWaypoint: (lat: number, lon: number, altFt: number) => void;
  cameraPreset: { id: number; type: '3d' | 'top' | 'side' } | null;
}

function isAirspaceVisible(cls: AirspaceVolume['airspaceClass'], vis: LayerVisibility) {
  if (cls === 'B') return vis.classB;
  if (cls === 'C') return vis.classC;
  if (cls === 'D') return vis.classD;
  if (cls === 'E') return vis.classE;
  if (cls === 'MOA') return vis.moa;
  if (cls === 'RESTRICTED') return vis.restricted;
  if (cls === 'PROHIBITED') return vis.prohibited;
  if (cls === 'WARNING') return vis.warning;
  return vis.tfr;
}

function makeTextSprite(text: string, color = '#94a3b8', scale = 2.6): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.font = '600 26px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  const metrics = ctx.measureText(text);
  const w = Math.min(248, metrics.width + 24);
  ctx.beginPath();
  ctx.roundRect(128 - w / 2, 12, w, 40, 8);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillText(text, 128, 33);

  const texture = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scale * 2, scale * 0.5, 1);
  return sprite;
}

function makeRedXSprite(scale = 2.1): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.beginPath();
  ctx.arc(64, 64, 48, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#ef4444';
  ctx.stroke();

  ctx.strokeStyle = '#ff2d2d';
  ctx.lineWidth = 18;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(36, 36);
  ctx.lineTo(92, 92);
  ctx.moveTo(92, 36);
  ctx.lineTo(36, 92);
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scale, scale, 1);
  sprite.renderOrder = 20;
  return sprite;
}

export function AirspaceViewport({
  airport,
  airspaces,
  waypoints,
  conflictIds,
  excursions,
  visibility,
  disregardMoa,
  basemap,
  verticalExaggeration,
  navMode,
  plotMode,
  plotAltFt,
  selectedAirspaceId,
  playbackProgress,
  onSelectAirspace,
  onAddWaypoint,
  cameraPreset,
}: AirspaceViewportProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [cursorCoords, setCursorCoords] = useState<{
    lat: number;
    lon: number;
    distNm: number;
  } | null>(null);
  const [hoveredVol, setHoveredVol] = useState<AirspaceVolume | null>(null);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const groundGroupRef = useRef<THREE.Group | null>(null);
  const airspaceGroupRef = useRef<THREE.Group | null>(null);
  const flightGroupRef = useRef<THREE.Group | null>(null);
  const previewGroupRef = useRef<THREE.Group | null>(null);
  const aircraftMeshRef = useRef<THREE.Mesh | null>(null);
  const pickPlaneRef = useRef<THREE.Mesh | null>(null);
  const airspaceMeshesRef = useRef<THREE.Mesh[]>([]);

  const propsRef = useRef({
    airport,
    plotMode,
    plotAltFt,
    verticalExaggeration,
    waypoints,
    onSelectAirspace,
    onAddWaypoint,
  });
  propsRef.current = {
    airport,
    plotMode,
    plotAltFt,
    verticalExaggeration,
    waypoints,
    onSelectAirspace,
    onAddWaypoint,
  };

  // Initialize Three.js scene once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#060b14');
    scene.fog = new THREE.FogExp2('#060b14', 0.0045);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      50,
      container.clientWidth / container.clientHeight,
      0.1,
      600
    );
    camera.position.set(0, 32, 46);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.enablePan = true;
    controls.screenSpacePanning = false;
    controls.panSpeed = 1.2;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.minDistance = 4;
    controls.maxDistance = 170;
    controls.target.set(0, 1.5, 0);
    controlsRef.current = controls;

    scene.add(new THREE.AmbientLight('#cbd5e1', 0.85));
    const dirLight = new THREE.DirectionalLight('#ffffff', 1.1);
    dirLight.position.set(30, 60, 25);
    scene.add(dirLight);

    const groundGroup = new THREE.Group();
    const airspaceGroup = new THREE.Group();
    const flightGroup = new THREE.Group();
    const previewGroup = new THREE.Group();
    scene.add(groundGroup, airspaceGroup, flightGroup, previewGroup);
    groundGroupRef.current = groundGroup;
    airspaceGroupRef.current = airspaceGroup;
    flightGroupRef.current = flightGroup;
    previewGroupRef.current = previewGroup;

    // Invisible horizontal plane at target plot altitude for click-to-plot raycasting
    const pickGeo = new THREE.PlaneGeometry(300, 300);
    pickGeo.rotateX(-Math.PI / 2);
    const pickMat = new THREE.MeshBasicMaterial({ visible: false });
    const pickPlane = new THREE.Mesh(pickGeo, pickMat);
    scene.add(pickPlane);
    pickPlaneRef.current = pickPlane;

    // Aircraft marker
    const acGeo = new THREE.ConeGeometry(0.45, 1.4, 8);
    acGeo.rotateX(Math.PI / 2);
    const acMat = new THREE.MeshStandardMaterial({
      color: '#facc15',
      emissive: '#eab308',
      emissiveIntensity: 0.6,
    });
    const acMesh = new THREE.Mesh(acGeo, acMat);
    acMesh.visible = false;
    scene.add(acMesh);
    aircraftMeshRef.current = acMesh;

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPos = { x: 0, y: 0 };

    const updateCursor = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const { airport: ap, plotMode: pm, plotAltFt: alt, verticalExaggeration: exag, waypoints: wps } =
        propsRef.current;

      const planeY = pm ? ftToNm(alt) * exag : 0;
      if (pickPlaneRef.current) {
        pickPlaneRef.current.position.y = planeY;
        const hits = raycaster.intersectObject(pickPlaneRef.current);
        if (hits.length > 0) {
          const pt = hits[0].point;
          const { lat, lon } = nmToLatLon(pt.x, pt.z, ap.lat, ap.lon);
          const distNm = Math.hypot(pt.x, pt.z);
          setCursorCoords({ lat, lon, distNm });

          // Update rubber-band preview
          if (previewGroupRef.current) {
            previewGroupRef.current.clear();
            if (pm || ev.shiftKey) {
              const markerGeo = new THREE.SphereGeometry(0.32, 16, 16);
              const markerMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
              const marker = new THREE.Mesh(markerGeo, markerMat);
              marker.position.copy(pt);
              previewGroupRef.current.add(marker);

              const dropGeo = new THREE.BufferGeometry().setFromPoints([
                new THREE.Vector3(pt.x, 0, pt.z),
                pt,
              ]);
              previewGroupRef.current.add(
                new THREE.Line(
                  dropGeo,
                  new THREE.LineBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.45 })
                )
              );

              if (wps.length > 0) {
                const last = wps[wps.length - 1];
                const lastNm = latLonToNm(last.lat, last.lon, ap.lat, ap.lon);
                const lastY = ftToNm(last.altFt) * exag;
                const lineGeo = new THREE.BufferGeometry().setFromPoints([
                  new THREE.Vector3(lastNm.xNm, lastY, lastNm.zNm),
                  pt,
                ]);
                previewGroupRef.current.add(
                  new THREE.Line(
                    lineGeo,
                    new THREE.LineBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.8 })
                  )
                );
              }
            }
          }
        }
      }

      if (!pm && !ev.shiftKey) {
        const volHits = raycaster.intersectObjects(airspaceMeshesRef.current, false);
        if (volHits.length > 0) {
          const vol = volHits[0].object.userData.volume as AirspaceVolume | undefined;
          setHoveredVol(vol ?? null);
          renderer.domElement.style.cursor = 'pointer';
        } else {
          setHoveredVol(null);
          renderer.domElement.style.cursor = 'grab';
        }
      } else {
        setHoveredVol(null);
        renderer.domElement.style.cursor = 'crosshair';
      }
    };

    const onPointerDown = (ev: PointerEvent) => {
      downPos = { x: ev.clientX, y: ev.clientY };
    };

    const onPointerUp = (ev: PointerEvent) => {
      const moved = Math.hypot(ev.clientX - downPos.x, ev.clientY - downPos.y);
      if (moved > 5) return; // Dragged camera, not a click

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const {
        airport: ap,
        plotMode: pm,
        plotAltFt: alt,
        verticalExaggeration: exag,
        onSelectAirspace: selectFn,
        onAddWaypoint: addFn,
      } = propsRef.current;

      if (pm || ev.shiftKey) {
        if (pickPlaneRef.current) {
          pickPlaneRef.current.position.y = ftToNm(alt) * exag;
          const hits = raycaster.intersectObject(pickPlaneRef.current);
          if (hits.length > 0) {
            const pt = hits[0].point;
            const { lat, lon } = nmToLatLon(pt.x, pt.z, ap.lat, ap.lon);
            addFn(lat, lon, alt);
          }
        }
      } else {
        const volHits = raycaster.intersectObjects(airspaceMeshesRef.current, false);
        if (volHits.length > 0) {
          const vol = volHits[0].object.userData.volume as AirspaceVolume | undefined;
          selectFn(vol ?? null);
        } else {
          selectFn(null);
        }
      }
    };

    renderer.domElement.addEventListener('pointermove', updateCursor);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', onResize);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointermove', updateCursor);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Toggle Orbit vs Pan mouse button behavior
  useEffect(() => {
    const ctrl = controlsRef.current;
    if (!ctrl) return;
    if (navMode === 'pan') {
      ctrl.mouseButtons.LEFT = THREE.MOUSE.PAN;
      ctrl.mouseButtons.RIGHT = THREE.MOUSE.ROTATE;
    } else {
      ctrl.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
      ctrl.mouseButtons.RIGHT = THREE.MOUSE.PAN;
    }
  }, [navMode]);

  // Camera presets
  useEffect(() => {
    if (!cameraPreset || !cameraRef.current || !controlsRef.current) return;
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    ctrl.target.set(0, 1.5, 0);
    if (cameraPreset.type === 'top') {
      cam.position.set(0, 72, 0.01);
    } else if (cameraPreset.type === 'side') {
      cam.position.set(0, 4, 58);
    } else {
      cam.position.set(0, 32, 46);
    }
    ctrl.update();
  }, [cameraPreset]);

  // Ground map, terrain, runways, and distance rings
  useEffect(() => {
    const group = groundGroupRef.current;
    if (!group) return;
    let cancelled = false;

    const rebuildGround = async () => {
      const mapData = await loadGroundMapAndTerrain(
        airport.lat,
        airport.lon,
        visibility.mapTiles,
        basemap,
        visibility.terrain
      );
      if (cancelled) return;

      group.clear();

      const nw = latLonToNm(mapData.bounds.maxLat, mapData.bounds.minLon, airport.lat, airport.lon);
      const se = latLonToNm(mapData.bounds.minLat, mapData.bounds.maxLon, airport.lat, airport.lon);
      const widthNm = Math.abs(se.xNm - nw.xNm);
      const heightNm = Math.abs(se.zNm - nw.zNm);
      const centerX = (nw.xNm + se.xNm) / 2;
      const centerZ = (nw.zNm + se.zNm) / 2;

      const segs = mapData.elevationGrid ? mapData.gridSize - 1 : 1;
      const planeGeo = new THREE.PlaneGeometry(widthNm, heightNm, segs, segs);
      planeGeo.rotateX(-Math.PI / 2);

      if (mapData.elevationGrid) {
        const pos = planeGeo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const elevFt = mapData.elevationGrid[i] ?? 0;
          pos.setY(i, ftToNm(elevFt) * verticalExaggeration);
        }
        planeGeo.computeVertexNormals();
      }

      const planeMat = new THREE.MeshStandardMaterial({
        map: mapData.texture,
        roughness: 0.92,
        metalness: 0.05,
      });
      const groundMesh = new THREE.Mesh(planeGeo, planeMat);
      groundMesh.position.set(centerX, -0.02, centerZ);
      group.add(groundMesh);

      const baseY = ftToNm(airport.elevationFt) * verticalExaggeration + 0.04;

      // Distance rings
      if (visibility.rings) {
        const rings = [5, 10, 20, 30];
        for (const r of rings) {
          const ringGeo = new THREE.RingGeometry(r - 0.06, r + 0.06, 96);
          ringGeo.rotateX(-Math.PI / 2);
          const ringMat = new THREE.MeshBasicMaterial({
            color: r === 5 ? '#38bdf8' : '#475569',
            transparent: true,
            opacity: r === 5 ? 0.5 : 0.35,
            side: THREE.DoubleSide,
          });
          const ringMesh = new THREE.Mesh(ringGeo, ringMat);
          ringMesh.position.y = baseY;
          group.add(ringMesh);

          const label = makeTextSprite(`${r} NM`, '#94a3b8', 2.2);
          label.position.set(0, baseY + 0.4, -r);
          group.add(label);
        }

        // Cardinal compass ticks
        const cardinals: [string, number, number][] = [
          ['N', 0, -33],
          ['E', 33, 0],
          ['S', 0, 33],
          ['W', -33, 0],
        ];
        for (const [dir, x, z] of cardinals) {
          const lbl = makeTextSprite(dir, '#38bdf8', 2.8);
          lbl.position.set(x, baseY + 0.6, z);
          group.add(lbl);
        }
      }

      // Airport center & Runways
      if (visibility.runways) {
        const beaconGeo = new THREE.CylinderGeometry(0.18, 0.3, 0.6, 12);
        const beaconMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
        const beacon = new THREE.Mesh(beaconGeo, beaconMat);
        beacon.position.set(0, baseY + 0.3, 0);
        group.add(beacon);

        const apLabel = makeTextSprite(airport.icao, '#f8fafc', 3.2);
        apLabel.position.set(0, baseY + 1.4, 0);
        group.add(apLabel);

        for (const rwy of airport.runways) {
          const lenNm = Math.max(0.5, ftToNm(rwy.lengthFt));
          const widNm = Math.max(0.06, ftToNm(rwy.widthFt) * 2.5);
          const rwyGeo = new THREE.BoxGeometry(widNm, 0.06, lenNm);
          const rwyMat = new THREE.MeshBasicMaterial({ color: '#e2e8f0' });
          const rwyMesh = new THREE.Mesh(rwyGeo, rwyMat);
          rwyMesh.position.set(rwy.offsetXNm ?? 0, baseY + 0.05, rwy.offsetZNm ?? 0);
          rwyMesh.rotation.y = -(rwy.headingDeg * Math.PI) / 180;
          group.add(rwyMesh);
        }
      }
    };

    rebuildGround();
    return () => {
      cancelled = true;
    };
  }, [airport, visibility.mapTiles, basemap, visibility.terrain, visibility.rings, visibility.runways, verticalExaggeration]);

  // 3D Airspace volumes
  useEffect(() => {
    const group = airspaceGroupRef.current;
    if (!group) return;
    group.clear();
    airspaceMeshesRef.current = [];

    for (const vol of airspaces) {
      if (!isAirspaceVisible(vol.airspaceClass, visibility)) continue;
      if (vol.polygon.length < 3) continue;

      const shape = new THREE.Shape();
      vol.polygon.forEach(([lon, lat], idx) => {
        const { xNm, zNm } = latLonToNm(lat, lon, airport.lat, airport.lon);
        // Shape is in XY; after rotateX(-PI/2), Y becomes -Z
        if (idx === 0) shape.moveTo(xNm, -zNm);
        else shape.lineTo(xNm, -zNm);
      });
      shape.closePath();

      const floorY = ftToNm(vol.floorFt) * verticalExaggeration;
      const ceilingY = ftToNm(vol.ceilingFt) * verticalExaggeration;
      const height = Math.max(0.08, ceilingY - floorY);

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: height,
        bevelEnabled: false,
      });
      geo.rotateX(-Math.PI / 2);

      const isDisregardedMoa = disregardMoa && vol.airspaceClass === 'MOA';
      const isConflict = conflictIds.has(vol.id) && !isDisregardedMoa;
      const isSelected = selectedAirspaceId === vol.id;
      const baseColor = AIRSPACE_COLORS[vol.airspaceClass];

      const mat = new THREE.MeshPhongMaterial({
        color: isConflict ? '#fb7185' : baseColor,
        transparent: true,
        opacity: isDisregardedMoa ? 0.05 : isSelected ? 0.42 : isConflict ? 0.34 : 0.17,
        side: THREE.DoubleSide,
        depthWrite: false,
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = floorY;
      mesh.userData.volume = vol;
      group.add(mesh);
      airspaceMeshesRef.current.push(mesh);

      const edges = new THREE.EdgesGeometry(geo, 22);
      const lineMat = new THREE.LineBasicMaterial({
        color: isConflict ? '#fda4af' : isSelected ? '#ffffff' : baseColor,
        transparent: true,
        opacity: isSelected || isConflict ? 0.95 : 0.6,
      });
      const wireframe = new THREE.LineSegments(edges, lineMat);
      wireframe.position.y = floorY;
      group.add(wireframe);
    }
  }, [airspaces, airport, visibility, disregardMoa, verticalExaggeration, conflictIds, selectedAirspaceId]);

  // Flight path + waypoints + altitude curtain
  useEffect(() => {
    const group = flightGroupRef.current;
    if (!group) return;
    group.clear();

    if (waypoints.length === 0) {
      if (aircraftMeshRef.current) aircraftMeshRef.current.visible = false;
      return;
    }

    const pts: THREE.Vector3[] = waypoints.map((wp) => {
      const { xNm, zNm } = latLonToNm(wp.lat, wp.lon, airport.lat, airport.lon);
      const y = ftToNm(wp.altFt) * verticalExaggeration;
      return new THREE.Vector3(xNm, y, zNm);
    });

    // Waypoint spheres & vertical drop-lines
    pts.forEach((pt, idx) => {
      const wp = waypoints[idx];
      const sphereGeo = new THREE.SphereGeometry(0.36, 16, 16);
      const sphereMat = new THREE.MeshBasicMaterial({ color: '#facc15' });
      const sphere = new THREE.Mesh(sphereGeo, sphereMat);
      sphere.position.copy(pt);
      group.add(sphere);

      const dropGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(pt.x, 0, pt.z),
        pt,
      ]);
      const dropLine = new THREE.Line(
        dropGeo,
        new THREE.LineBasicMaterial({ color: '#facc15', transparent: true, opacity: 0.45 })
      );
      group.add(dropLine);

      const lbl = makeTextSprite(
        `${wp.name} · ${Math.round(wp.altFt).toLocaleString()}'`,
        '#fde047',
        2.4
      );
      lbl.position.set(pt.x, pt.y + 0.9, pt.z);
      group.add(lbl);
    });

    if (pts.length >= 2) {
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.1);
      const tubeGeo = new THREE.TubeGeometry(curve, pts.length * 24, 0.14, 8, false);
      const tubeMat = new THREE.MeshBasicMaterial({ color: '#facc15' });
      group.add(new THREE.Mesh(tubeGeo, tubeMat));

      // Ground track shadow
      const groundPts = pts.map((p) => new THREE.Vector3(p.x, 0.08, p.z));
      const groundGeo = new THREE.BufferGeometry().setFromPoints(groundPts);
      group.add(
        new THREE.Line(
          groundGeo,
          new THREE.LineBasicMaterial({ color: '#facc15', transparent: true, opacity: 0.4 })
        )
      );
    }

    // Red X markers where each excursion begins
    for (const exc of excursions) {
      const { xNm, zNm } = latLonToNm(exc.lat, exc.lon, airport.lat, airport.lon);
      const y = ftToNm(exc.altFt) * verticalExaggeration;
      const xSprite = makeRedXSprite(2.1);
      xSprite.position.set(xNm, y, zNm);
      group.add(xSprite);

      const dropGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(xNm, 0.08, zNm),
        new THREE.Vector3(xNm, y, zNm),
      ]);
      group.add(
        new THREE.Line(
          dropGeo,
          new THREE.LineBasicMaterial({ color: '#ef4444', transparent: true, opacity: 0.7 })
        )
      );
    }
  }, [waypoints, excursions, airport, verticalExaggeration]);

  // Update animated aircraft position along route
  useEffect(() => {
    const ac = aircraftMeshRef.current;
    if (!ac) return;
    if (waypoints.length < 2) {
      ac.visible = false;
      return;
    }
    ac.visible = true;

    const pts = waypoints.map((wp) => {
      const { xNm, zNm } = latLonToNm(wp.lat, wp.lon, airport.lat, airport.lon);
      return new THREE.Vector3(xNm, ftToNm(wp.altFt) * verticalExaggeration, zNm);
    });

    const totalSegs = pts.length - 1;
    const scaled = Math.max(0, Math.min(0.9999, playbackProgress)) * totalSegs;
    const segIdx = Math.floor(scaled);
    const segT = scaled - segIdx;
    const pos = new THREE.Vector3().lerpVectors(pts[segIdx], pts[segIdx + 1], segT);
    ac.position.copy(pos);
    ac.lookAt(pts[segIdx + 1]);
  }, [waypoints, airport, verticalExaggeration, playbackProgress]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#060b14]">
      <div ref={containerRef} className="h-full w-full" />

      {/* Live cursor & hovered airspace HUD */}
      <div className="pointer-events-none absolute bottom-3 left-3 flex flex-col gap-1.5">
        {hoveredVol && (
          <div className="rounded-lg border border-slate-700/80 bg-slate-900/90 px-3 py-2 text-xs text-slate-100 shadow-lg backdrop-blur">
            <div className="flex items-center gap-2 font-semibold">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: AIRSPACE_COLORS[hoveredVol.airspaceClass] }}
              />
              <span>{hoveredVol.name}</span>
              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                {hoveredVol.airspaceClass}
              </span>
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-slate-400">
              {hoveredVol.floorLabel} — {hoveredVol.ceilingLabel} MSL
            </div>
          </div>
        )}
        {cursorCoords && (
          <div className="rounded-md border border-slate-800 bg-slate-950/80 px-2.5 py-1 font-mono text-[11px] text-slate-300 backdrop-blur">
            {cursorCoords.lat.toFixed(4)}°, {cursorCoords.lon.toFixed(4)}° ·{' '}
            {cursorCoords.distNm.toFixed(1)} NM from {airport.icao}
            {plotMode && (
              <span className="ml-2 text-sky-400">
                [Click to place WP @ {plotAltFt.toLocaleString()}&apos; MSL]
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
