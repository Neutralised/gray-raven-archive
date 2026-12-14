// Exploded axonometric module. Dimensions are in local plate coordinates.
function drawMechanism({random, ink, accent, paper, compact}) {
  const turn = 0.39 + random() * 0.82;
  const s = Math.sin(turn), c = Math.cos(turn), pitch = .31 + random() * .055;
  const cut = 12 + Math.floor(random() * 28), core = 64 + Math.round(random() * 24);
  const style = Math.floor(random() * 3);
  const n = x => Math.round(x * 10) / 10;
  const project = ([x, y], z) => [n(480 + c * x - s * y), n(z + (s * x + c * y) * pitch)];
  const face = (z, shapes) => `<g transform="matrix(${[c,s*pitch,-s,c*pitch].map(v=>v.toFixed(6)).join(' ')} 480 ${z})">${shapes}</g>`;
  const outline = (a,b,d) => [[-a+d,-b],[a-d,-b],[a,-b+d],[a,b-d],[a-d,b],[-a+d,b],[-a,b-d],[-a,-b+d]];
  const path = points => 'M' + points.join(' ') + 'Z';
  const loop = (count, fn) => Array.from({length:count},(_,i)=>fn(i)).join('');
  const paint = id => `url(#mech-${id})`;
  const metal = (name,cols) => `<linearGradient id="mech-${name}" x2="1" y2="0.5">${cols.map((col,i)=>`<stop offset="${i/(cols.length-1)}" stop-color="${col}"/>`).join('')}</linearGradient>`;
  const edge = (d,color=paper,width=1,opacity=1) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" opacity="${opacity}"/>`;
  const sheet = (a,b,d,color) => `<path d="${path(outline(a,b,d))}" fill="${color}"/>`;
  // Extrude only edges that face the viewer. The direction of each edge controls its value.
  function plate(z,height,points,top,side,highlight) {
    const p = points.map(v=>project(v,z));
    const sides = p.map(([x,y],i)=>{
      const [u,v] = p[(i+1)%p.length];
      if (x<=u) return '';
      const light = .05 + .48 * (y-v>0 ? .88 : .06) + (i%2===1 ? .18 : 0);
      const d = `M${x} ${y}L${u} ${v}v${height}L${x} ${n(y+height)}Z`;
      return `<path d="${d}" fill="${side}"/><path d="${d}" fill="${highlight}" opacity="${light}"/>`;
    }).join('');
    return sides+`<path d="${path(p)}" fill="${top}" stroke="${highlight}" stroke-width="1.1"/>`;
  }
  let svg = `<defs>${metal('cap',[paper,'#98afc1',paper,'#b2ccda','#7790ab'])}${metal('base',['#5a768e',ink,'#365068',ink])}${metal('die',[accent,paper,accent,'#2873a9'])}<radialGradient id="mech-light"><stop stop-color="${accent}"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient></defs>`;
  const deck = outline(153,135,cut);
  const top = outline(145,125,cut);
  const socket = outline(core,core,core*.34);
  const pins = [[-99,-84],[99,-84],[99,84],[-99,84]];
  const shine = (z,x,y,opacity) => `<ellipse cx="480" cy="${z}" rx="${x}" ry="${y}" fill="${paint('light')}" opacity="${opacity}"/>`;
  svg += `<g fill="none" stroke="${accent}" stroke-width="1" opacity=".44"><path d="M480 9V351 M121 180H839" stroke-dasharray="18 5 2 5"/><circle cx="480" cy="180" r="163" stroke-dasharray="2 5"/>${face(258,edge(path(outline(193,176,cut)),accent))}</g>`;
  svg += shine(180,264,178,.32);
  svg += plate(268,8,outline(142,125,cut),ink,ink,accent);
  svg += plate(250,19,deck,paint('base'),ink,'#93aebd');
  const bolt = `<circle r="8.5" fill="${ink}" stroke="#92aab7" stroke-width="1.5"/><path d="M-4 0H4" stroke="${paper}" stroke-width="2.5"/>`;
  const bolts = pins.map(([x,y])=>`<g transform="translate(${x},${y})">${bolt}</g>`).join('');
  const traces = loop(compact?4:9,i=>`M${-44+i*10} 43v35l22 22v21`);
  svg += face(250, edge(path(outline(145,127,cut)),paper,2,.75)+loop(4,i=>`<g transform="rotate(${i*90})">${edge(traces,accent,compact?2.5:1.2,.65)}</g>`)+bolts);
  // Side vents and an illuminated bus along the front edge of the chassis.
  for (const side of [0,1]) {
    const point = (m,z) => project(side ? [153,m] : [m,135],z);
    const slots = loop(compact?7:14,i=>`M${point(-87+i*(compact?16:8),254)}v10`);
    svg += edge(slots,ink,compact?5:3.2)+edge(`M${point(40,259)}L${point(89,259)}`,accent,4);
  }
  svg += plate(239,10,outline(core+14,core+14,28),ink,ink,accent);
  svg += shine(230,170,64,.95);
  svg += `<g stroke="${paper}" stroke-dasharray="4 4" stroke-width="1.1" opacity=".6">${pins.map(p=>`<path d="M${project(p,96)}v151"/>`).join('')}</g>`;
  svg += plate(194,11,socket,paint('base'),ink,accent);
  const die = style===1 ? outline(core-8,core-8,9) : outline(core-6,core-6,core*.5);
  svg += plate(165,28,die,paint('die'),'#176699',accent);
  svg += loop(3,i=>face(171+i*8,edge(path(die),paper,2.8,.55)));
  svg += shine(179,146,62,.88);
  svg += plate(153,11,socket,paint('die'),ink,accent);
  svg += face(153,edge(path(outline(core-9,core-9,19)),paper,3)+sheet(core-17,core-17,17,accent));
  const cap = style===2 ? outline(130,129,cut+10) : top;
  svg += plate(101,6,outline(122,117,cut),ink,ink,accent);
  svg += plate(90,11,cap,ink,ink,'#8a9eae');
  svg += plate(82,8,cap,paint('cap'),'#617d97',paper);
  const grooves = loop(compact?6:11,i=>`M84 ${-55+i*(compact?20:11)}h27`);
  const vents = loop(2,i=>`<g transform="rotate(${180*i})">${edge(grooves,ink,compact?8:5,.7)}${edge('M-51 -106H51',ink,6)}${edge('M-48 -106H-9',accent,4)}</g>`);
  const ring = `<circle r="77" fill="${ink}" stroke="${paper}" stroke-width="4"/><circle r="65" stroke="${accent}" fill="none" stroke-width="4" stroke-dasharray="78 24"/><circle r="53" fill="${paint('base')}" stroke="${paper}" stroke-width="2"/><path d="M-24 -26H24L38 0L24 26H-24L-38 0Z" fill="${accent}"/>`;
  const grille = sheet(72,76,18,ink)+edge(loop(7,i=>`M${-48+i*16} -56v112`),paper,7,.72)+edge('M-48 2H48',accent,14);
  const matrix = sheet(72,76,19,ink)+loop(4,i=>`<g transform="rotate(${90*i}) translate(32,32)">${sheet(27,27,6,i===3?accent:paint('base'))}${edge(path(outline(21,21,5)),paper,1.8,.75)}</g>`);
  svg += face(82,edge(path(outline(style===2?122:137,117,style===2?cut+2:cut-6)),ink,1.7,.75)+vents+[ring,grille,matrix][style]+bolts);
  // Alignment leaders show the relation between the exploded components.
  for (const [y,x,to,dy] of [[82,595,782,-34],[180,398,167,38],[250,598,803,32]]) {
    const dir = Math.sign(to-x);
    svg += edge(`M${x} ${y}h${dir*70}l${dir*Math.abs(dy)} ${dy}H${to}`,paper,compact?2:1,.74);
    svg += `<circle cx="${x}" cy="${y}" r="4.5" stroke="${paper}" fill="${ink}"/><path d="M${to} ${y+dy-5}l5 5 -5 5 -5 -5Z" fill="${accent}"/>`;
    if (!compact) svg += edge(loop(9,i=>`M${to-dir*(14+i*4)} ${y+dy+5}v${i%4?5:9}`),accent,1.4,.8);
  }
  return compact ? `<g transform="translate(38.4 14.4) scale(.92)">${svg}</g>` : svg;
}

if (typeof module !== 'undefined') module.exports = drawMechanism;
