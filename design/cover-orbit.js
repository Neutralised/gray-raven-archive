// Orthographic projection of a twisted antiprism capped with two pyramids.
function drawOrbit({random, ink, accent, paper, compact}) {
  const tau = 2 * Math.PI;
  const sides = 4 + Math.floor(3 * random());
  const yaw = random() * tau, tilt = (random() - .5) * .96, roll = (random() - .5) * .98;
  const width = 102 + 23 * random(), waist = 41 + 17 * random();
  const direction = random() < .5 ? 1 : -1;
  const angle = direction * (8 + 11 * random());
  const minor = 68 + random() * 25;
  const fixed = v => Math.round(v * 10) / 10;
  const xy = ([x, y]) => `${fixed(x)},${fixed(y)}`;
  const mix = (a,b,t) => a.map((v,i) => v + (b[i] - v) * t);
  const turn = (x, y, a) => [x*Math.cos(a)-y*Math.sin(a), y*Math.cos(a)+x*Math.sin(a)];
  function project(x,y,z) {
    [y,z] = turn(y,z,tilt);
    [x,y] = turn(x,y,roll);
    return [x,y,z];
  }
  const apex = project(0,-137,0), base = project(0,137,0);
  function ring(offset) {
    return Array.from({length:sides}, (_,i) => {
      const t = yaw + tau * (i + offset / 2) / sides;
      return project(width*Math.cos(t), waist*(2*offset-1), width*Math.sin(t));
    });
  }
  const upper = ring(0), lower = ring(1);
  let defs = `<radialGradient id="orb-bloom"><stop stop-color="${paper}"/><stop offset=".22" stop-color="${accent}" stop-opacity=".5"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient>`;
  let crystal = '', count = 0;
  function facet(a,b,c) {
    const [x,y,z] = b.map((v,i) => v-a[i]);
    const [u,v,w] = c.map((n,i) => n-a[i]);
    const nx = y*w-z*v, ny = z*u-x*w, nz = x*v-y*u;
    if (nz <= 0) return;
    const light = (-.74*nx - .57*ny + .32*nz) / Math.hypot(nx,ny,nz);
    const points = [a,b,c].sort((p,q) => p[2]-q[2]);
    const [far,mid,near] = points;
    const gradient = `orb-${count++}`;
    const shades = light > .58 ? [accent, paper, '#a1ebff'] : light > .18 ? ['#6fb3ed', accent, paper] : light > -.16 ? [ink, accent, '#a1ebff'] : [accent, ink, '#708ec9'];
    defs += `<linearGradient id="${gradient}" gradientUnits="userSpaceOnUse" x1="${fixed(far[0])}" y1="${fixed(far[1])}" x2="${fixed(near[0])}" y2="${fixed(near[1])}"><stop stop-color="${shades[0]}"/><stop offset=".57" stop-color="${shades[1]}"/><stop offset="1" stop-color="${shades[2]}"/></linearGradient>`;
    crystal += `<polygon points="${points.map(xy).join(' ')}" fill="url(#${gradient})" stroke="${paper}" stroke-width="1.2"/>`;
    crystal += `<path d="M${xy(far)}L${xy(mix(far,mid,.62))}L${xy(near)}Z" fill="${light > .1 ? paper : ink}" opacity=".24"/>`;
    if (!compact) crystal += `<path d="M${xy(mix(mid,far,.05))}L${xy(mix(mid,near,.86))}L${xy(mix(near,far,.08))}" fill="none" stroke="${paper}" opacity=".38"/>`;
  }
  for (let i=0; i<sides; i++) {
    const j = (i+1)%sides;
    facet(apex,upper[i],upper[j]);
    facet(upper[j],upper[i],lower[i]);
    facet(upper[j],lower[i],lower[j]);
    facet(base,lower[j],lower[i]);
  }
  const spark = [...upper,...lower].sort((a,b) => b[2]-a[2])[0];
  const halo = (r,opacity) => `<circle r="${r}" fill="url(#orb-bloom)" opacity="${opacity}"/>`;
  const glint = `<g transform="translate(${xy(spark)})">${halo(66,.72)}<path fill="white" d="M-41 0L-3 -2L0 -21L2 -2L39 0L2 2L0 22L-3 2Z"/></g>`;
  const guides = `<g fill="none" stroke="${accent}"><path d="M-381 0H381M0 -169V169" opacity=".52" stroke-dasharray="12 6 1 6"/><circle r="148" opacity=".4"/><circle r="157" stroke-width="7" stroke-dasharray="1 5.16" opacity=".48"/></g>`;
  let front = '', back = '';
  // Split the ellipses in local coordinates so the crystal hides their far halves.
  for (let j=0; j<2; j++) {
    const a = j ? 272 : 355, b = j ? 60 : fixed(minor);
    const t = (j ? .78 : .19) + random() * .23;
    const x = fixed(a*Math.cos(t)) * (j ? -1 : 1), y = fixed(b*Math.sin(t));
    const open = `<g transform="rotate(${j ? fixed(-angle*1.16) : fixed(angle)})" fill="none" stroke="${j ? accent : paper}" stroke-width="${compact ? 3.4 : 1.7}">`;
    back += `${open}<path d="M${-a} 0A${a} ${b} 0 0 1 ${a} 0" opacity=".72"/><circle cx="${-x}" cy="${-y}" r="5" fill="${accent}"/></g>`;
    front += `${open}<path d="M${-a} 0A${a} ${b} 0 0 0 ${a} 0" stroke="${ink}" opacity=".45" stroke-width="5"/><path d="M${-a} 0A${a} ${b} 0 0 0 ${a} 0"/><g transform="translate(${x},${y})" stroke="none">${halo(32,.8)}<circle r="${j ? 6 : 8}" fill="${paper}"/><circle r="14" stroke="${accent}" fill="none" stroke-width="1"/></g></g>`;
  }
  return `<defs>${defs}</defs><g transform="translate(480 180)">${halo(240,.43)}${guides}${back}${crystal}${glint}${front}</g>`;
}

if (typeof module !== 'undefined') module.exports = drawOrbit;
