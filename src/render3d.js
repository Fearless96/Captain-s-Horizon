// Realistic 3D view: physically-based sky, Gerstner-wave ocean with fresnel reflections,
// sub-surface scattering, foam & sun glitter; buoyant ship; coastline terrain; weather.
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { waves, NW, waveHeight } from './waves.js';
import { buildShipModel, nightMats } from './shipmodels.js';
import { Terrain } from './terrain.js';
import { fine, tileEN } from './fineland.js';
import { DEG, clamp, distKm, mulberry32 } from './util.js';

const OCEAN_VS = /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
#define NW ${NW}
uniform float uAmp[NW]; uniform float uK[NW]; uniform float uW[NW]; uniform vec2 uDir[NW]; uniform float uQ[NW]; uniform float uPhase[NW];
uniform float uTime; uniform vec3 uCam;
varying vec3 vWorld; varying float vFoam; varying float vDist;
void main(){
  vec4 wp = modelMatrix * vec4(position,1.0);
  vec2 p = vec2(wp.x, -wp.z); // east, north
  float d = length(wp.xz - uCam.xz);
  vec3 disp = vec3(0.0); float foam = 0.0;
  for(int i=0;i<NW;i++){
    float L = 6.2831853 / uK[i];
    float fade = clamp(1.0 - d/(L*45.0), 0.0, 1.0);
    float th = uK[i]*dot(uDir[i], p) - uW[i]*uTime + uPhase[i];
    float a = uAmp[i]*fade;
    float c = cos(th), s = sin(th);
    disp.x += uQ[i]*a*uDir[i].x*c;
    disp.z -= uQ[i]*a*uDir[i].y*c;
    disp.y += a*s;
    foam += uQ[i]*uK[i]*a*s;
  }
  wp.xyz += disp;
  vWorld = wp.xyz; vFoam = foam; vDist = d;
  gl_Position = projectionMatrix * viewMatrix * wp;
  #include <logdepthbuf_vertex>
}`;
const OCEAN_FS = /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
#define NW ${NW}
uniform float uAmp[NW]; uniform float uK[NW]; uniform float uW[NW]; uniform vec2 uDir[NW]; uniform float uQ[NW]; uniform float uPhase[NW];
uniform float uTime; uniform vec3 uCam; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform samplerCube uSky;
uniform vec3 uDeep; uniform vec3 uScatter; uniform vec3 uFogColor; uniform float uFogDensity; uniform float uDay; uniform float uHs; uniform float uRain;
uniform vec4 uWake[48]; uniform int uWakeN; uniform float uWakeW;
uniform sampler2D uShore; uniform vec4 uShoreRect; uniform vec3 uShallow;
uniform float uHB[48]; uniform vec4 uHull; // uHull = (fwd.x, fwd.z, length, catamaran hull offset)
varying vec3 vWorld; varying float vFoam; varying float vDist;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<4;i++){ v+=a*noise(p); p*=2.03; a*=0.5; } return v; }
void main(){
  #include <logdepthbuf_fragment>
  // no water inside the hull: discard the ocean surface within the vessel's waterline footprint
  if (uHull.z > 0.0) {
    vec2 fw = uHull.xy, sb = vec2(-fw.y, fw.x);
    float along = dot(vWorld.xz, fw), across = dot(vWorld.xz, sb);
    float u = 0.5 + along / uHull.z;
    if (u > 0.0 && u < 1.0) {
      float fi = u * 47.0; int i0 = int(floor(fi)); int i1 = min(i0 + 1, 47);
      float hb = mix(uHB[i0], uHB[i1], fract(fi));
      float c = uHull.w > 0.0 ? min(abs(across - uHull.w), abs(across + uHull.w)) : abs(across);
      if (c < hb) discard;
    }
  }
  vec2 p = vec2(vWorld.x, -vWorld.z);
  float d = vDist;
  // analytic normal
  vec3 n = vec3(0.0, 1.0, 0.0);
  for(int i=0;i<NW;i++){
    float L = 6.2831853 / uK[i];
    float fade = clamp(1.0 - d/(L*45.0), 0.0, 1.0);
    float th = uK[i]*dot(uDir[i], p) - uW[i]*uTime + uPhase[i];
    float wa = uK[i]*uAmp[i]*fade;
    float c = cos(th), s = sin(th);
    n.x -= uDir[i].x*wa*c;
    n.z += uDir[i].y*wa*c;
    n.y -= uQ[i]*wa*s;
  }
  // micro detail: procedural capillary ripples
  float detailFade = clamp(1.0 - d/350.0, 0.0, 1.0);
  vec2 q = p*0.9;
  float t = uTime;
  float e = 0.08;
  float h0 = fbm(q*0.6 + vec2(t*0.35, t*0.2)) + 0.5*fbm(q*1.7 - vec2(t*0.25, -t*0.4));
  float hx = fbm((q+vec2(e,0.0))*0.6 + vec2(t*0.35, t*0.2)) + 0.5*fbm((q+vec2(e,0.0))*1.7 - vec2(t*0.25, -t*0.4));
  float hy = fbm((q+vec2(0.0,e))*0.6 + vec2(t*0.35, t*0.2)) + 0.5*fbm((q+vec2(0.0,e))*1.7 - vec2(t*0.25, -t*0.4));
  float rip = (0.18 + uRain*0.4) * detailFade;
  n.x -= (hx-h0)/e*rip*0.35; n.z += (hy-h0)/e*rip*0.35;
  n = normalize(n);
  vec3 V = normalize(uCam - vWorld);
  float NdV = max(dot(n, V), 0.0);
  float fres = 0.02 + 0.98*pow(1.0 - NdV, 5.0);
  vec3 R = reflect(-V, n); R.y = abs(R.y);
  vec3 sky = textureCube(uSky, R).rgb;
  // water body colour with sub-surface scattering on wave faces lit by the sun
  float sunUp = clamp(uSunDir.y*3.0, 0.0, 1.0);
  vec3 body = uDeep * (0.25 + 0.75*uDay);
  float crest = clamp((vWorld.y + 0.3) / (uHs*0.7 + 0.5), 0.0, 1.0);
  float sss = pow(max(dot(V, -normalize(vec3(uSunDir.x, 0.15, uSunDir.z))), 0.0), 3.0) * crest;
  body += uScatter * (sss*1.6 + crest*0.35) * uDay;
  // shallow water near the coast (seabed shows through), surf on the beach
  float shoreD = 1e5;
  if (uShoreRect.w > 0.5) {
    vec2 suv = vec2(0.5 + (vWorld.x - uShoreRect.x)/uShoreRect.z, 0.5 + (vWorld.z - uShoreRect.y)/uShoreRect.z);
    if (suv.x > 0.0 && suv.x < 1.0 && suv.y > 0.0 && suv.y < 1.0) { float x = texture2D(uShore, suv).r*2.0 - 1.0; shoreD = -sign(x)*x*x*3000.0; }
  }
  float shallow = 1.0 - smoothstep(0.0, 650.0, shoreD);
  body = mix(body, uShallow*(0.3 + 0.7*uDay) + uScatter*sss*0.8*uDay, shallow*0.85);
  vec3 col = mix(body, sky, fres*(1.0 - shallow*0.35));
  // sun glitter
  float spec = pow(max(dot(R, uSunDir), 0.0), 900.0) * 18.0 + pow(max(dot(R, uSunDir), 0.0), 120.0)*0.5;
  col += uSunColor * spec * sunUp * (1.0 - uRain*0.8);
  // whitecaps
  float fm = smoothstep(0.55, 1.05, vFoam + 0.25*fbm(p*0.15 + t*0.05)) * smoothstep(1.0, 3.0, uHs*1.3 + 0.5);
  float foamTex = fbm(p*0.8 + vec2(t*0.1)) ;
  fm *= smoothstep(0.35, 0.65, foamTex);
  // ship wake foam
  float wk = 0.0;
  for(int i=0;i<48;i++){
    if(i>=uWakeN) break;
    vec4 w = uWake[i];
    vec2 dd = vWorld.xz - w.xy;
    float age = w.w;
    float width = uWakeW * (0.6 + age*0.08);
    float r2 = dot(dd,dd)/(width*width);
    wk += exp(-r2*1.6) * w.z * exp(-age*0.12);
  }
  wk = clamp(wk, 0.0, 1.0) * smoothstep(0.25, 0.7, fbm(p*1.3 + t*0.3)*0.5 + 0.5*wk);
  float surf = (1.0 - smoothstep(2.0, 14.0 + uHs*9.0, shoreD)) * step(-5.0, shoreD);
  surf *= smoothstep(0.1, 0.9, sin(shoreD*0.45 - t*1.4 + fbm(p*0.03)*5.0)*0.5 + 0.5);
  surf *= smoothstep(0.35, 0.6, fbm(p*0.5 + vec2(t*0.25, 0.0)));
  fm = clamp(fm + wk + surf, 0.0, 1.0);
  vec3 foamCol = vec3(0.92,0.95,0.97) * (0.25 + 0.75*uDay) + uSunColor*0.05;
  col = mix(col, foamCol, fm*0.85);
  // aerial perspective
  float fogF = 1.0 - exp(-pow(d*uFogDensity, 1.25));
  col = mix(col, uFogColor, clamp(fogF, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Renderer3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.55;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 220000);
    this.quality = 'high';

    // sky
    this.sky = new Sky(); this.sky.scale.setScalar(180000);
    const su = this.sky.material.uniforms;
    su.turbidity.value = 4; su.rayleigh.value = 1.6; su.mieCoefficient.value = 0.005; su.mieDirectionalG.value = 0.8;
    this.scene.add(this.sky);
    this.skyScene = new THREE.Scene();
    this.skyForCube = new Sky(); this.skyForCube.scale.setScalar(1000); this.skyScene.add(this.skyForCube);
    this.cubeRT = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.cubeCam = new THREE.CubeCamera(1, 5000, this.cubeRT);
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTimer = 0;

    // stars
    const sg = new THREE.BufferGeometry(); const sp = []; const rs = mulberry32(5);
    for (let i = 0; i < 2500; i++) { const th = rs() * Math.PI * 2, ph = Math.acos(rs() * 0.95); sp.push(Math.sin(ph) * Math.cos(th) * 30000, Math.cos(ph) * 30000, Math.sin(ph) * Math.sin(th) * 30000); }
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    this.scene.add(this.stars);

    // lights
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0004;
    this.scene.add(this.sun); this.scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbfd8ff, 0x1a2a33, 0.6); this.scene.add(this.hemi);
    this.scene.fog = new THREE.FogExp2(0xaabbcc, 0.00005);

    // ocean
    const uni = {
      uAmp: { value: new Array(NW).fill(0) }, uK: { value: Array.from(waves.k) }, uW: { value: Array.from(waves.w) },
      uDir: { value: Array.from({ length: NW }, () => new THREE.Vector2(0, 1)) }, uQ: { value: new Array(NW).fill(0) }, uPhase: { value: new Array(NW).fill(0) },
      uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color(1, 1, 1) },
      uSky: { value: this.cubeRT.texture }, uDeep: { value: new THREE.Color(0.004, 0.03, 0.06) }, uScatter: { value: new THREE.Color(0.0, 0.12, 0.11) },
      uFogColor: { value: new THREE.Color(0.6, 0.7, 0.8) }, uFogDensity: { value: 0.00005 }, uDay: { value: 1 }, uHs: { value: 1 }, uRain: { value: 0 },
      uWake: { value: Array.from({ length: 48 }, () => new THREE.Vector4()) }, uWakeN: { value: 0 }, uWakeW: { value: 3 },
      uHB: { value: new Array(48).fill(0) }, uHull: { value: new THREE.Vector4(0, -1, 0, 0) }, uShore: { value: null }, uShoreRect: { value: new THREE.Vector4(0, 0, 1, 0) }, uShallow: { value: new THREE.Color(0.05, 0.3, 0.28) },
    };
    this.oceanMat = new THREE.ShaderMaterial({ uniforms: uni, vertexShader: OCEAN_VS, fragmentShader: OCEAN_FS, fog: false });
    this.ocean = new THREE.Mesh(this.radialGrid(240, 220, 0.6, 160000), this.oceanMat);
    this.ocean.frustumCulled = false;
    this.scene.add(this.ocean);

    // rain
    const rg = new THREE.BufferGeometry(); const rp = new Float32Array(3000 * 6);
    for (let i = 0; i < 3000; i++) { const x = (Math.random() - .5) * 120, y = Math.random() * 60, z = (Math.random() - .5) * 120; rp.set([x, y, z, x - 0.2, y - 1.4, z], i * 6); }
    rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xaabbcc, transparent: true, opacity: 0.35, depthWrite: false }));
    this.rain.frustumCulled = false; this.scene.add(this.rain);

    // spray particles
    const spg = new THREE.BufferGeometry(); this.sprayN = 400; this.sprayPos = new Float32Array(this.sprayN * 3); this.sprayVel = new Float32Array(this.sprayN * 3); this.sprayLife = new Float32Array(this.sprayN);
    spg.setAttribute('position', new THREE.BufferAttribute(this.sprayPos, 3));
    this.spray = new THREE.Points(spg, new THREE.PointsMaterial({ color: 0xf2f6f8, size: 0.35, transparent: true, opacity: 0.8, depthWrite: false }));
    this.spray.frustumCulled = false; this.scene.add(this.spray); this.sprayIdx = 0;

    this.shipRoot = new THREE.Group(); this.scene.add(this.shipRoot);
    this.shipModel = null; this.shipKey = '';
    this.motion = { heave: 0, vh: 0, pitch: 0, vp: 0, roll: 0, vr: 0 };
    this.cam = { mode: 'chase', yaw: Math.PI * 0.85, pitch: 0.18, dist: 30, lookYaw: 0, lookPitch: 0 };
    this.originE = 0; this.originN = 0;
    this.wakePts = [];
    this.terrainSys = new Terrain(this.scene); this.shoreId = -1;
    this.clouds = this.makeClouds(); this.scene.add(this.clouds);
    this.envState = { day: 1 };
    this.resize();
  }
  radialGrid(rings, segs, r0, r1) {
    const pos = [], idx = [];
    pos.push(0, 0, 0);
    const c = Math.log(r1 / r0) / (rings - 1);
    for (let i = 0; i < rings; i++) {
      const r = r0 * Math.exp(c * i);
      for (let j = 0; j < segs; j++) { const a = j / segs * Math.PI * 2; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); }
    }
    for (let j = 0; j < segs; j++) idx.push(0, 1 + (j + 1) % segs, 1 + j);
    for (let i = 0; i < rings - 1; i++) for (let j = 0; j < segs; j++) {
      const a = 1 + i * segs + j, b = 1 + i * segs + (j + 1) % segs, c2 = a + segs, d = b + segs;
      idx.push(a, b, c2, b, d, c2);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
  }
  setQuality(q) {
    this.quality = q;
    this.renderer.setPixelRatio(q === 'low' ? 0.75 : q === 'medium' ? 1 : Math.min(window.devicePixelRatio, 1.5));
    this.renderer.shadowMap.enabled = q !== 'low';
    this.resize();
  }
  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }
  setShip(ship, type) {
    const key = ship.uid + JSON.stringify(ship.paint) + ship.name + ship.typeId;
    if (key === this.shipKey) return;
    this.shipKey = key;
    if (this.shipModel) { this.shipRoot.remove(this.shipModel); }
    nightMats.length = 0;
    this.shipModel = buildShipModel(type, ship.paint, ship.name);
    this.shipRoot.add(this.shipModel);
    this.type = type;
    this.cam.dist = Math.max(7, type.len * 1.15 + 5);
    this.oceanMat.uniforms.uWakeW.value = Math.max(0.6, type.beam * 0.55);
    this.wakePts = [];
    const ud = this.shipModel.userData, ou = this.oceanMat.uniforms;
    if (ud.foot) { ou.uHB.value = Array.from(ud.foot); ou.uHull.value.z = type.len; ou.uHull.value.w = ud.footCx || 0; } else ou.uHull.value.z = 0;
    this.green = { t: 9, cool: 0, amt: 0 };
  }
  // floating origin moved by (de, dn) metres
  shiftOrigin(de, dn) {
    this.originE += de; this.originN += dn;
    for (const w of this.wakePts) { w.e -= de; w.n -= dn; }
    this.cloudOff = (this.cloudOff || new THREE.Vector2()).add(new THREE.Vector2(de, -dn));
  }

  updateEnvironment(env) {
    const { sunEl, sunAz, weather, lat } = env;
    const phi = (90 - sunEl) * DEG, theta = sunAz * DEG;
    const sunVec = new THREE.Vector3(Math.sin(phi) * Math.sin(theta), Math.cos(phi), -Math.sin(phi) * Math.cos(theta));
    const cloud = weather.cloud, rain = weather.rain, fog = weather.fog;
    for (const sk of [this.sky, this.skyForCube]) {
      const u = sk.material.uniforms;
      u.sunPosition.value.copy(sunVec);
      u.turbidity.value = 3 + cloud * 12 + fog * 6;
      u.rayleigh.value = 1.2 + cloud * 2.5;
      u.mieCoefficient.value = 0.004 + cloud * 0.02;
    }
    const day = clamp((sunEl + 6) / 16, 0, 1);
    this.envState.day = day;
    const sunCol = new THREE.Color().setHSL(0.09 + 0.04 * clamp(sunEl / 30, 0, 1), 0.85 - clamp(sunEl / 40, 0, .6), 0.5 + clamp(sunEl / 60, 0, 0.35));
    const overcast = clamp(cloud * 1.1 + rain * 0.5, 0, 1);
    this.sun.color.copy(sunCol);
    this.sun.intensity = (sunEl > -2 ? clamp((sunEl + 2) / 10, 0, 1) * 3.2 : 0) * (1 - overcast * 0.75);
    this.sun.position.copy(sunVec).multiplyScalar(500);
    this.hemi.intensity = 0.08 + day * 0.9 * (1 - overcast * 0.3);
    this.hemi.color.setHSL(0.58, 0.4 - overcast * 0.3, 0.55 + day * 0.15);
    this.stars.material.opacity = clamp((-sunEl - 3) / 8, 0, 1) * (1 - cloud);
    this.renderer.toneMappingExposure = 0.45 + (1 - day) * 0.25 + overcast * 0.12;
    // fog colour from sky
    const fogCol = new THREE.Color().setHSL(0.57, 0.25 * (1 - overcast), 0.08 + day * (0.62 - overcast * 0.22));
    const dens = 0.000035 + fog * 0.0012 + rain * 0.00025 + overcast * 0.00002;
    this.scene.fog.color.copy(fogCol); this.scene.fog.density = dens;
    const u = this.oceanMat.uniforms;
    u.uSunDir.value.copy(sunVec).normalize(); u.uSunColor.value.copy(sunCol);
    u.uFogColor.value.copy(fogCol); u.uFogDensity.value = dens;
    u.uDay.value = 0.08 + day * 0.92 * (1 - overcast * 0.4); this.dayLight = Math.min(1, u.uDay.value * 1.1);
    u.uHs.value = weather.hs; u.uRain.value = rain;
    // water colour by latitude (tropics turquoise, high latitudes steel-grey)
    const a = Math.abs(lat);
    u.uDeep.value.setRGB(0.004 + a * 0.00012, 0.028 + (a < 25 ? 0.025 : 0) - a * 0.0001, 0.06 - a * 0.0002);
    u.uScatter.value.setRGB(0.0, a < 25 ? 0.2 : 0.11, a < 25 ? 0.17 : 0.12);
    this.rain.visible = rain > 0.15; this.rain.material.opacity = rain * 0.4;
    for (const m of nightMats) m.emissiveIntensity = (1 - day) * 1.4;
    if (this.shipModel) for (const l of this.shipModel.userData.lights) l.visible = day < 0.7;
    this.sky.visible = true;
    this.overcast = overcast;
    const cu = this.clouds.material.uniforms;
    cu.uCover.value = clamp(0.12 + cloud * 0.85 + rain * 0.2, 0, 0.98); cu.uDark.value = clamp(rain * 1.2 + Math.max(0, cloud - 0.6), 0, 1);
    cu.uSunDir.value.copy(sunVec).normalize(); cu.uSunCol.value.copy(sunCol); cu.uDay.value = day; cu.uFog.value.copy(fogCol);
    this.sky.material.uniforms.rayleigh.value *= 1;
  }

  updateEnvMap(force) {
    this.envTimer -= 1;
    if (this.envTimer > 0 && !force) return;
    this.envTimer = 90;
    this.cubeCam.update(this.renderer, this.skyScene);
    if (this.envRT) this.envRT.dispose();
    this.envRT = this.pmrem.fromCubemap(this.cubeRT.texture);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.25 + this.envState.day * 0.75;
  }

  // ---- buoyancy & ship pose ----
  updateShip(dt, nav, type, extra) {
    const m = this.motion;
    const L = type.len, B = type.beam;
    const h = nav.heading * DEG;
    const fwd = [Math.sin(h), Math.cos(h)], stb = [Math.cos(h), -Math.sin(h)];
    const sample = (a, b) => waveHeight(fwd[0] * a + stb[0] * b, fwd[1] * a + stb[1] * b);
    // average over hull footprint (big ships filter short waves)
    const hl = L * 0.42, hb = B * 0.45;
    const hBow = (sample(hl, 0) + sample(hl * 0.7, hb * 0.5) + sample(hl * 0.7, -hb * 0.5)) / 3;
    const hSt = (sample(-hl, 0) + sample(-hl * 0.7, hb * 0.5) + sample(-hl * 0.7, -hb * 0.5)) / 3;
    const hP = (sample(0, -hb) + sample(hl * 0.4, -hb) + sample(-hl * 0.4, -hb)) / 3;
    const hS = (sample(0, hb) + sample(hl * 0.4, hb) + sample(-hl * 0.4, hb)) / 3;
    const hC = (hBow + hSt + hP + hS) / 4;
    const foil = extra.foiling ? 1 : 0;
    const planing = clamp((Math.abs(nav.u) / (type.maxKn * 0.514) - 0.5) * 2, 0, 1) * (['v'].includes('v') && type.len < 20 ? 1 : 0);
    const targetHeave = foil ? 1.6 + hC * 0.2 : hC + planing * type.draft * 0.3 - extra.flood * type.draft * 0.6;
    const targetPitch = Math.atan2(hBow - hSt, 2 * hl) * (foil ? 0.2 : 1) - planing * 0.06 - (nav.u / (type.maxKn * 0.514 + 0.1)) * 0.01;
    const rollK = extra.rollMul;
    // heel in a turn from centripetal acceleration (a = u·r): small planing boats lean into the
    // turn, displacement ships heel outward. Capped so a hard-over turn never looks like a capsize.
    const small = type.len < 20;
    const aC = nav.r * DEG * Math.abs(nav.u);
    const turnMax = (small ? 18 : type.len < 60 ? 9 : 6) * DEG;
    const turnHeel = turnMax * Math.tanh(Math.atan(aC / 9.81 * (small ? 1.1 : 0.7)) / turnMax);
    const seaRoll = clamp(Math.atan2(hP - hS, 2 * hb) * rollK * (foil ? 0.2 : 1), -0.45, 0.45);
    const targetRoll = clamp(seaRoll + turnHeel * (small ? 1 : -1) + (extra.heel || 0) * DEG + (extra.list || 0) * DEG, -0.75, 0.75);
    // spring-damper with natural periods scaled by size
    const Th = 1.2 + Math.sqrt(L) * 0.35, Tr = 1.5 + Math.sqrt(B) * 1.6;
    const kh = (2 * Math.PI / Th) ** 2, kr = (2 * Math.PI / Tr) ** 2;
    const sub = Math.max(1, Math.ceil(dt / 0.02)); const sdt = dt / sub;
    const step = (x, v, target, k, z) => { const a = k * (target - x) - 2 * z * Math.sqrt(k) * v; v += a * sdt; x += v * sdt; return [x, v]; };
        for (let i = 0; i < sub; i++) {
      let r;
      r = step(m.heave, m.vh, targetHeave, kh, 0.55); m.heave = r[0]; m.vh = r[1];
      r = step(m.pitch, m.vp, targetPitch, kh * 1.2, 0.6); m.pitch = r[0]; m.vp = r[1];
      r = step(m.roll, m.vr, targetRoll, kr, 0.22 / Math.max(0.5, rollK)); m.vr = r[1]; m.roll = clamp(r[0], -0.8, 0.8); r[0] = m.roll; m.roll = r[0]; m.vr = r[1];
    }
    if (!isFinite(m.heave)) { m.heave = m.vh = m.pitch = m.vp = m.roll = m.vr = 0; }
    this.oceanMat.uniforms.uHull.value.x = fwd[0]; this.oceanMat.uniforms.uHull.value.y = -fwd[1];
    const obj = this.shipRoot;
    obj.position.set(0, m.heave, 0);
    obj.rotation.set(0, 0, 0);
    obj.rotation.order = 'YXZ';
    obj.rotation.y = -h; obj.rotation.x = m.pitch; obj.rotation.z = -m.roll;
    // slamming spray
    const ud = this.shipModel?.userData;
    if (ud) {
      const relV = m.vh;
      const spd = Math.abs(nav.u);
      if (spd > 1 && (relV < -0.6 || Math.random() < spd * 0.02 * clamp(extra.hs, 0.2, 4))) {
        const n = Math.min(12, Math.ceil(spd * 0.6 + Math.abs(relV) * 4));
        for (let i = 0; i < n; i++) {
          const k = this.sprayIdx++ % this.sprayN;
          const side = Math.random() < .5 ? -1 : 1;
          const bx = fwd[0] * L * 0.4 + stb[0] * side * B * 0.4, bn = fwd[1] * L * 0.4 + stb[1] * side * B * 0.4;
          this.sprayPos.set([bx, m.heave + 0.2, -bn], k * 3);
          const v = 1.5 + spd * 0.25 + Math.random() * 2;
          this.sprayVel.set([stb[0] * side * v + (Math.random() - .5), 1 + Math.random() * (2 + spd * 0.2), -(stb[1] * side * v) + (Math.random() - .5)], k * 3);
          this.sprayLife[k] = 1.2;
        }
      }
      if (ud.boom) ud.boom.rotation.y = extra.boomAngle || 0;
      if (ud.jib) ud.jib.rotation.y = (extra.boomAngle || 0) * 0.7;
      if (ud.yards) for (const y of ud.yards) y.rotation.y = (extra.yardAngle || 0);
      for (const s of ud.sails) s.visible = (extra.sailSet ?? 1) > 0.05;
      if (ud.sails.length) for (const s of ud.sails) s.scale.y = Math.max(0.3, extra.sailSet ?? 1);
      for (const p of ud.paddles) p.rotation.x += nav.n * dt * 3;
      for (const rg of ud.radars || []) rg.rotation.y += dt * 2.6;
      for (const pp of ud.props || []) pp.rotation.y += nav.n * dt * 20;
      for (const o of ud.oars) o.rotation.y = Math.sin(performance.now() / 600) * 0.3 * Math.abs(nav.n);
      if (ud.foils) ud.foils.visible = true;
      // green water: only when a wave actually rises above the bow
      const gr = this.green || (this.green = { t: 9, cool: 0, amt: 0 });
      gr.cool -= dt;
      if (ud.greenWater) {
        const hlb = L * 0.44;
        const bowWave = sample(hlb, 0);
        const bowDeck = m.heave + (ud.bowTop ?? 1) * Math.cos(m.pitch) + hlb * Math.sin(m.pitch);
        // stagnation run-up of the bow wave plus relative bow motion when plunging into a sea
        const runup = Math.max(0, nav.u) ** 2 / 19.6 * 1.1 + Math.max(0, -(m.vh + m.vp * hlb)) * 0.35;
        const over = bowWave + runup - bowDeck;
        if (over > 0.02 && gr.cool <= 0) {
          gr.t = 0; gr.cool = 2.2; gr.amt = clamp(over / Math.max(0.3, (ud.bowTop ?? 1) * 0.5) + 0.35, 0.35, 1);
          this.emitGreen = (this.emitGreen || 0) + 1;
          // heavy spray burst over the stem
          const n = Math.min(40, 10 + Math.ceil(over * 25));
          for (let i = 0; i < n; i++) {
            const k = this.sprayIdx++ % this.sprayN, side = Math.random() * 2 - 1;
            const bx = fwd[0] * hlb + stb[0] * side * B * 0.3, bn = fwd[1] * hlb + stb[1] * side * B * 0.3;
            this.sprayPos.set([bx, bowDeck + 0.2, -bn], k * 3);
            const v = 1 + Math.random() * 3;
            this.sprayVel.set([stb[0] * side * v - fwd[0] * Math.abs(nav.u) * 0.3, 2 + Math.random() * 4 + over * 3, -(stb[1] * side * v) + fwd[1] * Math.abs(nav.u) * 0.3], k * 3);
            this.sprayLife[k] = 1.6;
          }
        }
        gr.t += dt;
        const dur = 1.8 + L * 0.01;
        const prog = gr.t / dur;
        const gw = ud.greenWater, gu = gw.material.uniforms;
        gw.visible = prog < 1;
        gu.uProg.value = clamp(prog, 0, 1); gu.uAmt.value = gr.amt; gu.uTime.value = performance.now() / 1000;
        gu.uLight.value = this.dayLight ?? 1;
      }
    }
    // spray physics
    for (let k = 0; k < this.sprayN; k++) {
      if (this.sprayLife[k] <= 0) { this.sprayPos[k * 3 + 1] = -999; continue; }
      this.sprayLife[k] -= dt;
      this.sprayVel[k * 3 + 1] -= 9.8 * dt;
      this.sprayPos[k * 3] += this.sprayVel[k * 3] * dt - (nav._deFrame || 0);
      this.sprayPos[k * 3 + 1] += this.sprayVel[k * 3 + 1] * dt;
      this.sprayPos[k * 3 + 2] += this.sprayVel[k * 3 + 2] * dt + (nav._dnFrame || 0);
    }
    this.spray.geometry.attributes.position.needsUpdate = true;
    this.spray.material.size = Math.max(0.15, type.beam * 0.05);

    // wake trail
    const sternE = -fwd[0] * L * 0.48, sternN = -fwd[1] * L * 0.48;
    const last = this.wakePts[this.wakePts.length - 1];
    const spacing = Math.max(1.5, L * 0.25);
    if (!last || Math.hypot(last.e - sternE, last.n - sternN) > spacing) {
      this.wakePts.push({ e: sternE, n: sternN, s: clamp(Math.abs(nav.n) * 0.8 + Math.abs(nav.u) / 8, 0, 1), age: 0 });
      if (this.wakePts.length > 48) this.wakePts.shift();
    }
    for (const w of this.wakePts) w.age += dt;
    const u = this.oceanMat.uniforms;
    u.uWakeN.value = this.wakePts.length;
    this.wakePts.forEach((w, i) => u.uWake.value[i].set(w.e, -w.n, w.s, w.age));
  }

  // ---- camera ----
  updateCamera(dt) {
    const c = this.cam, cam = this.camera;
    const ship = this.shipRoot;
    const ud = this.shipModel?.userData;
    if (c.mode === 'bridge' && ud) {
      const p = new THREE.Vector3(0, ud.bridgeY + 0.3, ud.bridgeZ);
      ship.localToWorld(p);
      cam.position.copy(p);
      const look = new THREE.Vector3(Math.sin(c.lookYaw) * 100, ud.bridgeY - 2 + Math.sin(c.lookPitch) * 100, ud.bridgeZ - Math.cos(c.lookYaw) * 100);
      ship.localToWorld(look);
      cam.up.set(0, 1, 0);
      cam.lookAt(look);
    } else {
      const heading = -ship.rotation.y;
      const yaw = c.mode === 'chase' ? heading + c.yaw : c.yaw;
      const target = new THREE.Vector3(0, (ud ? ud.F : 1) + c.dist * 0.05, 0);
      const pos = new THREE.Vector3(Math.sin(yaw) * Math.cos(c.pitch) * c.dist, Math.sin(c.pitch) * c.dist + target.y, -Math.cos(yaw) * Math.cos(c.pitch) * c.dist);
      // keep above water
      const wh = waveHeight(pos.x, -pos.z);
      pos.y = Math.max(pos.y, wh + 0.8);
      cam.position.lerp(pos, 1 - Math.exp(-dt * 8));
      if (cam.position.distanceTo(pos) > c.dist) cam.position.copy(pos);
      cam.lookAt(target);
    }
    const u = this.oceanMat.uniforms;
    u.uCam.value.copy(cam.position);
    this.ocean.position.set(Math.round(cam.position.x), 0, Math.round(cam.position.z));
    this.rain.position.set(cam.position.x, cam.position.y - 25, cam.position.z);
    this.stars.position.copy(cam.position);
    this.sky.position.copy(cam.position);
    this.clouds.position.x = cam.position.x; this.clouds.position.z = cam.position.z;
    const cu = this.clouds.material.uniforms; cu.uTime.value = performance.now() / 1000; cu.uOff.value.copy(this.cloudOff || new THREE.Vector2()).add(new THREE.Vector2(cam.position.x, cam.position.z)).sub(new THREE.Vector2(cam.position.x, cam.position.z));
    // shadow frustum around ship
    const L = this.type ? this.type.len : 10;
    const s = this.sun.shadow.camera; const ext = Math.max(10, L * 0.8);
    s.left = -ext; s.right = ext; s.top = ext; s.bottom = -ext; s.near = 1; s.far = 2000; s.updateProjectionMatrix();
    this.sun.target.position.set(0, 0, 0);
  }

  updateWaveUniforms() {
    const u = this.oceanMat.uniforms;
    u.uTime.value = waves.time;
    for (let i = 0; i < NW; i++) {
      u.uAmp.value[i] = waves.amp[i]; u.uQ.value[i] = waves.Q[i]; u.uPhase.value[i] = waves.phase[i];
      u.uDir.value[i].set(waves.dx[i], waves.dy[i]);
    }
  }

  // ---- coastal terrain around ship ----
  maybeRebuildTerrain(lat, lon) {
    this.terrainSys.update(lat, lon, this.envState.day);
    const t = fine.nav, u = this.oceanMat.uniforms;
    if ((t?.id ?? -1) !== this.shoreId) {
      this.shoreId = t?.id ?? -1;
      if (u.uShore.value) u.uShore.value.dispose();
      if (t) {
        const N = t.N, d = new Uint8Array(N * N);
        for (let i = 0; i < N * N; i++) { const v = t.sdf[i]; const x = Math.sign(v) * Math.sqrt(Math.min(Math.abs(v), 3000) / 3000); d[i] = Math.round((0.5 + x * 0.5) * 255); }
        const tex = new THREE.DataTexture(d, N, N, THREE.RedFormat, THREE.UnsignedByteType);
        tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
        u.uShore.value = tex;
      } else u.uShore.value = null;
    }
    if (t && u.uShore.value) { const [e, n] = tileEN(t, lat, lon); u.uShoreRect.value.set(-e, n, t.size, 1); }
    else u.uShoreRect.value.w = 0;
    const a = Math.abs(lat);
    u.uShallow.value.setRGB(a < 28 ? 0.06 : 0.07, a < 28 ? 0.42 : 0.22, a < 28 ? 0.40 : 0.18);
  }
  makeClouds() {
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
      uniforms: { uCover: { value: 0.3 }, uOff: { value: new THREE.Vector2() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 1, 1) }, uDay: { value: 1 }, uFog: { value: new THREE.Color(0.7, 0.75, 0.8) }, uTime: { value: 0 }, uDark: { value: 0 } },
      vertexShader: `#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vW; varying vec2 vP; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; vP = position.xy; gl_Position = projectionMatrix*viewMatrix*w;
#include <logdepthbuf_vertex>
}`,
      fragmentShader: `#include <common>
#include <logdepthbuf_pars_fragment>
uniform float uCover, uDay, uTime, uDark; uniform vec2 uOff; uniform vec3 uSunDir, uSunCol, uFog; varying vec3 vW; varying vec2 vP;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<6;i++){ v+=a*n(p); p=p*2.02+vec2(1.7,9.2); a*=0.5; } return v; }
void main(){
  #include <logdepthbuf_fragment>
  vec2 q = (vW.xz + uOff)/9000.0 + vec2(uTime*0.004, uTime*0.0015);
  float d = fbm(q) * 0.65 + fbm(q*3.1 + 4.0)*0.35;
  float c = smoothstep(1.0 - uCover - 0.05, 1.0 - uCover + 0.28, d);
  float thick = smoothstep(1.0 - uCover, 1.0, d);
  float r = length(vP);
  c *= 1.0 - smoothstep(60000.0, 110000.0, r);
  vec3 lit = mix(vec3(1.0), uSunCol, 0.35) * (0.35 + 0.75*uDay);
  vec3 shade = mix(vec3(0.55,0.6,0.68), vec3(0.32,0.34,0.38), uDark) * (0.15 + 0.85*uDay);
  vec3 col = mix(lit, shade, thick*0.85 + uDark*0.4);
  col = mix(col, uFog, smoothstep(15000.0, 90000.0, r)*0.85);
  gl_FragColor = vec4(col, c*0.95);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(240000, 240000, 1, 1), mat);
    m.rotation.x = -Math.PI / 2; m.position.y = 2200; m.frustumCulled = false; m.renderOrder = -1;
    return m;
  }

  render() { this.renderer.render(this.scene, this.camera); }
}
