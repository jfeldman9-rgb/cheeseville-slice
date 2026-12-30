// Everything beyond the town: sky, stars, moon and mountains. Each is drawn only while the camera looks up far enough to see it.
import * as T from 'three';
import { Builder, G, glow } from './geom.js';
import { hour } from './paint.js';
import { KEY } from './sky.js';

const { min, max } = Math, WHITE = new T.Color(0xffffff);

// three.js decides what is in view with a ball, and a ball round something this wide always is. This uses the box round it instead, down to the ground, which hides the rest.
function boxed(m) {
  m.updateMatrixWorld(); const box = new T.Box3().setFromBufferAttribute(m.geometry.attributes.position).applyMatrix4(m.matrixWorld); box.min.y = max(0, box.min.y);
  m.intersectsFrustum = f => f.intersectsBox(box); return m;
}

export class Backdrop {
  constructor(scene) {
    const add = (name, m) => { m.name = name; scene.add(m); return boxed(m); };
    // Behind the mountains: the sky, and the glow that climbs it before sunrise.
    this.skyMat = new T.ShaderMaterial({ depthWrite: false, fog: false, uniforms: { uSky: { value: new T.Color() }, uRise: { value: new T.Color(KEY.dawn.lamp) }, uLeak: { value: 0 } },
      vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 vP; uniform vec3 uSky, uRise; uniform float uLeak;
        void main() { float up = clamp((vP.y - 4.) / 74., 0., 1.), east = 1. - abs(vP.x - 46.) / 190.;
          vec3 c = mix(uSky * 1.55 + vec3(.012, .012, .03), uSky, smoothstep(0., .55, up));
          c = mix(c, mix(vec3(.98, .42, .3), uRise, smoothstep(.45, 0., up)), clamp(uLeak, 0., 1.) * pow(1. - up, 2.4) * clamp(east + .25, 0., 1.));
          gl_FragColor = vec4(c, 1.);
          #include <colorspace_fragment>
        }` });
    const m = new T.Mesh(new T.PlaneGeometry(620, 170), this.skyMat); m.position.set(0, 60, -138); m.renderOrder = -2; add('sky', m);
    const far = new Builder();
    for (let i = 0; i < 13; i++) { const x = -90 + i * 15, h = 26 + (i * 17) % 18; far.add(G.cone, 0x8a86b8, x, h / 2 - 2, -92 - (i % 3) * 9, 17, h, 15); far.add(G.cone, 0xf6f6ff, x, h * 0.8 - 2, -92 - (i % 3) * 9, 6.8, h * 0.42, 6); }
    this.far = add('mountains', new T.Mesh(far.build(), glow({ fog: false })));
    // They rise out of mist: the foot of each one is the colour of the sky.
    this.far.material.onBeforeCompile = s => {
      s.uniforms.uSky = this.skyMat.uniforms.uSky; s.vertexShader = 'varying float vUp;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vUp = position.y;');
      s.fragmentShader = 'varying float vUp; uniform vec3 uSky;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = mix(uSky, diffuseColor.rgb, smoothstep(-1., 17., vUp));');
    };
    const moon = this.moonDisc = new T.Mesh(new T.CircleGeometry(6, 32), new T.MeshBasicMaterial({ color: 0xfff2c4, fog: false })); moon.position.set(26, 50, -120); add('moon', moon);
    const st = []; for (let i = 0; i < 260; i++) st.push(((i * 73) % 280) - 140, 14 + (i * 41) % 90, -130);
    const sg = new T.BufferGeometry(); sg.setAttribute('position', new T.Float32BufferAttribute(st, 3)); this.stars = add('stars', new T.Points(sg, new T.PointsMaterial({ color: 0xfff6dd, size: 2, sizeAttenuation: false, fog: false, transparent: true })));
  }
  // sky: the colour of the hour. leak: how far the morning has come. day: 0 to 1, how light it is.
  set(sky, leak, day) {
    const u = this.skyMat.uniforms; u.uSky.value.copy(sky); u.uLeak.value = max(min(1, leak * 1.1), hour.dawn, hour.dusk * 0.3);
    this.far.material.color.copy(sky).lerp(WHITE, 0.16 + 0.34 * hour.dusk + 0.3 * day); this.stars.material.opacity = 1 - day;
  }
}
