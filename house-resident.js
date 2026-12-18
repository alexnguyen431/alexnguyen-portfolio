// A miniature resident in the same orthographic coordinates as the house render.
(() => {
  const plan = document.getElementById('housePlan');
  const canvas = plan?.querySelector('.house-resident');
  const ctx = canvas?.getContext('2d');
  if (!ctx) return;

  const tau = 2 * Math.PI;
  const clamp = t => Math.min(1, Math.max(0, t));
  const ease = t => t * t * (3 - 2 * t);
  const ramp = (t, start, end) => ease(clamp((t-start)/(end-start)));
  const mix = (a, b, t) => a + (b - a) * t;
  const tween = (a, b, t) => a.map((v, k) => mix(v, b[k], t));
  const turn = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
  const angle = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
  const distance = (a, b) => Math.hypot(b[0]-a[0], b[1]-a[1]);

  // Each stop has a seat and a clear approach point. The automatic tour
  // follows this order, including a visit to the shelf before watching TV.
  const stops = [
    { job: 'type', seat: .52, facing: -90, duration: 5.5, at: [6,1.95], stand: [6.64,1.88] },
    { job: 'paint', seat: .64, facing: -90, duration: 7, at: [9.68,2.24], stand: [10.43,2.21] },
    { job: 'laptop', seat: .53, facing: 90, duration: 6.5, at: [9,5.68], stand: [9.84,6.35] },
    { job: 'eat', seat: .52, facing: 90, duration: 7.2, at: [6.53,4.95], stand: [7.19,4.94] },
    { job: 'read', seat: .6, facing: 90, duration: 7.5, at: [1.57,1.055], stand: [1.57,1.73] },
    { job: 'books', facing: 180, duration: 3.3, at: [1.02,6.06], stand: [1.02,6.06] },
    { job: 'watch', seat: .62, facing: -90, duration: 5.8, at: [2.06,6.54], stand: [2.06,5.83] }
  ];
  const [desk, easel, laptop, dining, sofa, shelf, tvChair] = stops;
  const junction = [6.89,2.88], hall = [3.19,2.88], lounge = [2.07,5.53];
  const studio = [10.43,2.93], reading = [9,6.36], officeEntry = [4,2.88];
  const cat = [10.2,5.65];
  const lanes = [
    [desk.stand,[6.71,2.63],junction],
    [junction,[8,2.88],[9.58,3.14],studio,easel.stand],
    [studio,[11.1,3.24],[11.1,4.44],[10.82,4.68],[10.25,4.69],[10,5.02],cat,[10,5.98],laptop.stand,reading],
    [reading,[8.55,6.46],[8.23,6.86],[7.6,6.86],[7.42,6.57],[7.4,5.14],dining.stand],
    [dining.stand,[7.12,3.35],junction,officeEntry,hall,[2.99,2.23],[2.68,1.79],[2.2,1.73],sofa.stand],
    [hall,[3.13,3.39],[3.25,4.03],[3.38,4.46],[3.38,4.94],[3,5.45],lounge,tvChair.stand],
    [lounge,[1.42,5.6],shelf.stand]
  ];

  // Compute the shortest next step to each destination once. Retargeting
  // never cuts across a wall, even if the pointer moves during a walk.
  const graph = new Map(lanes.flat().map(point => [point, []]));
  for (const lane of lanes) {
    for (let i=1; i<lane.length; i++) {
      graph.get(lane[i-1]).push(lane[i]);
      graph.get(lane[i]).push(lane[i-1]);
    }
  }
  function directions(goal) {
    const cost = new Map([[goal,0]]);
    const next = new Map();
    const queue = [goal];
    for (const point of queue) {
      for (const neighbor of graph.get(point)) {
        const d = cost.get(point) + distance(point,neighbor);
        if (cost.has(neighbor) && cost.get(neighbor) <= d) continue;
        cost.set(neighbor,d);
        next.set(neighbor,point);
        queue.push(neighbor);
      }
    }
    return next;
  }
  for (const stop of stops) stop.next = directions(stop.stand);
  const toCat = directions(cat);

  // Arrival and departure run the same poses in opposite directions, so
  // even an interrupted pickup returns the computer to its exact position.
  // Give each movement its own timing. The same clock can run backwards
  // from any point if another room is hovered during the transition.
  function readingPose(heading,t) {
    const sit = ramp(t,.38,1.12);
    const scoot = ramp(t,1.86,2.94);
    const turnIn = ramp(t,2.05,3.32);
    const recline = ramp(t,2.54,3.63);
    const pickup = ramp(t,1.44,2.1);
    const open = ramp(t,3.01,3.84);
    return {
      stop:sofa, sit, recline, pickup, open, work:open, sofaTime:t,
      facing:turn(heading,Math.PI/2,ramp(t,0,.48))-1.21*turnIn,
      at:[sofa.at[0],mix(sofa.stand[1],1.225,sit)-.17*scoot],
      // Shift his weight over his knees before lowering onto the edge.
      lean:.2*(ramp(t,.29,.78)-ramp(t,.78,1.29))-.15*recline,
      look:ramp(t,.85,1.4)-ramp(t,1.52,2.12),
      brace:ramp(t,.46,.99)-ramp(t,2.04,2.65)
    };
  }

  function settle(stop, heading, t, direction = 1) {
    if (stop === sofa) return readingPose(heading,t);
    const facing = turn(heading, stop.facing*tau/360, ramp(t,0,.36));
    if (stop === laptop) {
      const grip = ramp(t,.36,.95);
      const lift = ramp(t,.95,1.6);
      const pivot = ramp(t,1.6,2) - ramp(t,2.86,3.26);
      const carry = ramp(t,2,2.86);
      const sit = ramp(t,3.26,4.12);
      const at = tween(tween(stop.stand,reading,carry),stop.at,sit);
      // Turn in place, take two forward steps, then face the table again.
      return {stop, at, facing:facing+direction*pivot*Math.PI/2, sit,
        work:ramp(t,4.12,4.84), grip, lift, bend:grip-lift,
        walk:Math.min(1,carry*6,(1-carry)*6), stride:direction*carry*tau};
    }
    const sit = ramp(t,.36,1.23);
    if (stop === dining) {
      return {stop, at:tween(stop.stand,stop.at,sit), facing, sit, work:ramp(t,.9,1.3),
        reachForSticks:ramp(t,1.22,1.82), pickSticks:ramp(t,1.89,2.83)};
    }
    return {stop, at:tween(stop.stand,stop.at,sit), facing, sit, work:ramp(t,.9,1.3)};
  }
  const settleTime = stop => stop === laptop ? 4.84 : stop === sofa ? 3.84 : stop === dining ? 2.83 : 1.3;

  let hovered = null;
  let destination = desk, current = desk;
  let phase = 'rest', progress = 0, heading = -Math.PI/2;
  let carryDirection = 1, mealTime = 0;
  let node = desk.stand, strideDistance = 0, leg;
  let greeted = false, petExit = 0;
  const visitingCat = () => destination === laptop && !greeted;
  const route = () => visitingCat() ? toCat : destination.next;
  function nextLeg() {
    if (visitingCat() && node === cat) {
      phase = 'pet';
      progress = 0;
      petExit = 0;
      return;
    }
    if (!visitingCat() && node === destination.stand) {
      current = destination;
      greeted = false;
      mealTime = 0;
      progress = 0;
      phase = 'arrive';
      return;
    }
    const end = route().get(node);
    leg = {end, length:distance(node,end), facing:angle(node,end), start:heading};
    progress = 0;
    phase = node === cat && (phase === 'pet' || phase === 'turn') ? 'turn' : 'walk';
  }

  function advance(dt) {
    if (hovered) destination = hovered;
    if (phase === 'pet') {
      // Approach the chair from either doorway. When redirected, straighten
      // up from the current pose before returning to the walking path.
      progress += dt;
      petExit = clamp(petExit + (visitingCat() ? -dt : dt)/.55);
      const facing = turn(heading,.29,ramp(progress,0,.43));
      const bend = .64*(ramp(progress,.28,1)-ramp(progress,3.07,3.8))*(1-ease(petExit));
      const pet = (ramp(progress,.32,1.08)-ramp(progress,3.01,3.65))*(1-ramp(petExit,0,.85));
      // Lift the palm on the return so both strokes follow the fur.
      const reset = ramp(progress,1.81,2.26);
      const stroke = ramp(progress,1.1,1.83)-reset+.87*ramp(progress,2.25,3);
      const arc = Math.sin(Math.PI*reset);
      if (progress >= 3.8 || petExit === 1) {
        greeted = visitingCat();
        heading = facing;
        strideDistance = 0;
        nextLeg();
      }
      return {at:cat,facing,bend,pet,stroke,arc,sit:0,work:0};
    }
    if (phase === 'turn') {
      // Face the aisle before taking a step away from the armchair.
      if (route().get(node) !== leg.end) nextLeg();
      if (phase === 'turn') {
        progress += dt;
        heading = turn(leg.start,leg.facing,ramp(progress,0,.42));
        if (progress >= .42) {
          leg.start = heading;
          progress = 0;
          phase = 'walk';
        }
      }
      return {at:cat,facing:heading,sit:0,work:0};
    }
    if (phase === 'rest') {
      if (current === dining) mealTime = (mealTime+dt)%3.6;
      progress += dt;
      if (!hovered && progress >= current.duration) {
        destination = stops[(stops.indexOf(current)+1)%stops.length];
      }
      if (destination !== current) {
        phase = current === tvChair ? 'off' : 'leave';
        progress = phase === 'off' ? 0 : settleTime(current);
      }
    }
    if (phase === 'rest') return settle(current,heading,settleTime(current));
    if (phase === 'off') {
      progress += dt;
      const remote = Math.sin(Math.PI*clamp(progress/.66));
      const off = progress >= .33;
      if (progress >= .66) {
        phase = 'leave';
        progress = settleTime(current);
      }
      return {...settle(current,heading,settleTime(current)),remote,off};
    }
    if (phase === 'arrive' || phase === 'leave') {
      const arriving = destination === current;
      phase = arriving ? 'arrive' : 'leave';
      const duration = settleTime(current);
      const direction = arriving ? 1 : -1;
      if (current === laptop && progress > 1.6 && progress < 3.26 && direction !== carryDirection) {
        // If the destination changes mid-carry, turn before taking another step.
        carryDirection += Math.sign(direction-carryDirection)*Math.min(dt*5,Math.abs(direction-carryDirection));
        const pose = settle(current,heading,progress,carryDirection);
        pose.walk = 0;
        return pose;
      }
      carryDirection = direction;
      progress = Math.max(0,Math.min(duration,progress + direction*dt));
      if (!arriving && progress >= (current === sofa ? .54 : .36)) heading = angle(node,route().get(node));
      const pose = settle(current,heading,progress,direction);
      pose.off = current === tvChair && !arriving;
      if (progress === duration && arriving) {
        phase = 'rest';
        progress = 0;
      } else if (!progress && !arriving) {
        heading = pose.facing;
        strideDistance = 0;
        nextLeg();
      }
      return pose;
    }

    // Shorten the last step before the sofa and ease out of the first one.
    let speed = hovered ? 2.05 : 1.43;
    if (leg.end === cat && visitingCat()) speed *= .32+.68*ramp(leg.length-progress,0,.29);
    if (leg.end === sofa.stand) speed *= .21+.79*ramp(leg.length-progress,0,.54);
    if (node === sofa.stand) speed *= .21+.79*ramp(progress,0,.54);
    const step = Math.min(leg.length-progress,dt*speed);
    progress += step;
    strideDistance += step;
    const left = leg.length-progress;
    const at = tween(node,leg.end,progress/leg.length);
    const after = route().get(leg.end);
    const blend = Math.min(.2,leg.length/2);
    heading = turn(leg.start,leg.facing,ramp(progress,0,blend));
    if (after && left < blend) heading = turn(heading,angle(leg.end,after),.5*ramp(blend-left,0,blend));
    const walk = Math.min(1,strideDistance/.2,after ? 1 : left/.2);
    if (left < 1e-6) {
      node = leg.end;
      nextLeg();
    }
    return {at,facing:heading,work:0,sit:0,stride:strideDistance*tau/1.04,walk};
  }

  const match = plan.querySelector('.tv-picture');
  function playMatch() {
    match.muted = true;
    match.play().catch(() => {}); // The poster stays visible if playback is blocked.
  }

  // Render only a tile around him, with four samples per output pixel.
  // The static house depth map uses 18 levels per metre toward the camera.
  const tile = 200, width = tile * 2;
  const frame = ctx.createImageData(tile, tile);
  const pixels = frame.data;
  const depth = new Float32Array(width * width);
  const material = new Uint32Array(width * width);
  let terrain, left = 0, top = 0;
  function project([x, y, z]) {
    x -= 6; y -= 4; z -= 1;
    return [750 + 80*x - 60*y, 570 + 37.8*x + 50.4*y - 77.66*z,
      7 + .465965*x + .621286*y + .63*z];
  }
  function local(point) {
    const [x,y,z] = project(point);
    return [(x-left)*2, (y-top)*2, z*200];
  }

  // Intersect each camera ray with the entire rounded segment. This keeps
  // the silhouette and shading continuous along long sleeves and trouser legs.
  function rod(a, b, radius, color) {
    const [ax,ay,az] = local(a), [bx,by,bz] = local(b);
    const dx = bx-ax, dy = by-ay, dz = bz-az;
    const r = 200*radius;
    const span = dx*dx + dy*dy;
    const inv = span ? 1/span : 0;
    const slope = span ? dz / Math.sqrt(span * (span + dz*dz)) : 0;
    const x0 = Math.max(1, Math.floor(Math.min(ax,bx)-r));
    const y0 = Math.max(1, Math.floor(Math.min(ay,by)-r));
    const x1 = Math.min(width-1, Math.ceil(Math.max(ax,bx)+r));
    const y1 = Math.min(width-1, Math.ceil(Math.max(ay,by)+r));
    for (let y=y0; y<y1; y++) {
      const v = y+.5-ay;
      for (let x=x0; x<x1; x++) {
        const u = x+.5-ax;
        const nearest = (u*dx + v*dy)*inv;
        const h = r*r - (u-dx*nearest)**2 - (v-dy*nearest)**2;
        if (h <= 0) continue;
        const t = span ? clamp(nearest + slope*Math.sqrt(h)) : Number(dz>0);
        const surface = r*r - (u-dx*t)**2 - (v-dy*t)**2;
        if (surface <= 0) continue;
        const d = az + dz*t + Math.sqrt(surface);
        const i = y*width+x;
        if (material[i] === color) {
          // Smooth the crease between adjacent parts of the same fabric.
          const k = Math.min(r*.45, 10);
          const blend = Math.max(0, k - Math.abs(depth[i]-d));
          depth[i] = Math.max(depth[i],d) + blend*blend/(4*k);
        } else if (d > depth[i]) {
          depth[i] = d;
          material[i] = color;
        }
      }
    }
  }

  // A planar surface for the laptop, with a real hinge and a thin bevel.
  function panel(a, b, c, color) {
    const [x,y,z] = local(a);
    const [u,v,w] = local(b).map((p,i) => p - [x,y,z][i]);
    const [s,t,h] = local(c).map((p,i) => p - [x,y,z][i]);
    const det = u*t - s*v;
    if (Math.abs(det) < .01) return;
    const right = Math.ceil(x + Math.max(0,u) + Math.max(0,s));
    const bottom = Math.ceil(y + Math.max(0,v) + Math.max(0,t));
    for (let j=Math.floor(y+Math.min(0,v)+Math.min(0,t)); j<bottom; j++) {
      for (let i=Math.floor(x+Math.min(0,u)+Math.min(0,s)); i<right; i++) {
        const l = ((i+.5-x)*t - (j+.5-y)*s)/det;
        const m = ((j+.5-y)*u - (i+.5-x)*v)/det;
        if (l<0 || m<0 || l>1 || m>1) continue;
        const k = j*width+i;
        const d = z+l*w+m*h;
        if (d > depth[k]) {
          depth[k] = d;
          material[k] = color;
        }
      }
    }
  }

  // Project contact shadows only onto the floor or the seat underneath him.
  function shadow(position, radius, strength) {
    const [cx,cy,z] = local(position);
    const r = radius*100;
    for (let j=Math.max(0,Math.floor(cy/2-r*.63)); j<Math.min(tile,cy/2+r*.63); j++) {
      for (let i=Math.max(0,Math.floor(cx/2-r)); i<Math.min(tile,cx/2+r); i++) {
        const d = terrain[(top+j)*canvas.width+left+i] / 18;
        if (Math.abs(d - z/200 - (j-cy/2)*.0123) > .066) continue;
        const falloff = 1 - ((i-cx/2)/r)**2 - ((j-cy/2)/(r*.63))**2;
        if (falloff>0) pixels[(j*tile+i)*4+3] += 255*strength*falloff**2;
      }
    }
  }

  const hair = 0x201a1a, jacket = 0x212125, trousers = 0xc8c5be;
  function shade(floorDepth,face,point,hip,lean) {
    // Keep the part and the sheen aligned with his head as he turns.
    const origin = local(face(0,0,0));
    const across = local(face(1,0,0)).map((v,i) => (v-origin[i])/200);
    const forward = local(face(0,1,0)).map((v,i) => (v-origin[i])/200);
    const waist = local(point(0,0,hip));
    const lateral = local(point(1,0,hip)).map((v,i) => (v-waist[i])/200);
    const front = local(point(0,1,hip)).map((v,i) => (v-waist[i])/200);
    // Derive normals from the joined surfaces, then average the four samples.
    for (let j=0; j<tile; j++) for (let i=0; i<tile; i++) {
      const dest = (j*tile+i)*4;
      const k = (2*j)*width+2*i;
      const ground = terrain[(top+j)*canvas.width+left+i] * (200/18);
      let red=0, green=0, blue=0, count=0;
      for (let n=0; n<4; n++) {
        const p = k + (n&1) + (n>>1)*width;
        let color = material[p];
        if (!color || depth[p] < ground) continue;
        const z = depth[p];
        const nx = (Math.max(z-4,depth[p-1]) - Math.max(z-4,depth[p+1]))*.5;
        const ny = (Math.max(z-4,depth[p-width]) - Math.max(z-4,depth[p+width]))*.5;
        const len = Math.sqrt(1+nx*nx+ny*ny);
        let light = .71 + .39*Math.max(0,(-.42*nx-.62*ny+.66)/len);
        if (color === hair) {
          const dx = 2*i+(n&1)+.5-origin[0], dy = 2*j+(n>>1)+.5-origin[1], dz = z-origin[2];
          const u = Math.abs(dx*across[0]+dy*across[1]+dz*across[2]);
          const v = dx*forward[0]+dy*forward[1]+dz*forward[2];
          const part = Math.max(0,1-u/5);
          const sweep = v+.013*u*u;
          light += ramp(v,-27,0)*(.17+.036*Math.cos(sweep*.61)-.54*part);
        }
        if (color === jacket || color === trousers) {
          const dx = 2*i+(n&1)+.5-waist[0], dy = 2*j+(n>>1)+.5-waist[1], dz = z-waist[2];
          const u = dx*lateral[0]+dy*lateral[1]+dz*lateral[2];
          if (color === trousers) {
            light *= .89 + .11*Math.cos(u*1.37);
          } else {
            // Keep the tee and zip centred on the torso while he leans forward.
            const height = -.7766*dy+.63*dz;
            const v = dx*front[0]+dy*front[1]+dz*front[2] - 200*lean*clamp((height-26)/40);
            const edge = Math.abs(u) - (23-.102*height);
            if (v>5 && height<99) {
              if (edge<0) color = 0xfff4db;
              else if (edge<2) color = 0x918579;
            }
          }
        }
        const rim = 13*(1-1/len)**2;
        red += (color>>16)*light + rim;
        green += ((color>>8)&255)*light + rim;
        blue += (color&255)*light + rim;
        count++;
      }
      if (count) {
        pixels[dest] = red/count;
        pixels[dest+1] = green/count;
        pixels[dest+2] = blue/count;
        pixels[dest+3] = count*63.75;
      } else if (j>140 && Math.abs(ground/200 - floorDepth - (j-162)*.0123)<.09) {
        const radius = ((i-100)/42)**2 + ((j-162)/25)**2;
        if (radius<1) pixels[dest+3] += 74*(1-radius)**2;
      }
    }
  }

  // Rasterise the resting device once, with the same geometry, projection and
  // depth test as the first frame of pickup.
  const tableReach = .6, tableHeight = .532;
  function drawDevice(point,deviceReach,deviceHeight,lid) {
    const hinge = side => point(side,deviceReach+.145,deviceHeight);
    const edge = side => point(side,deviceReach+.145-.29*Math.cos(lid),deviceHeight+.012+.29*Math.sin(lid));
    panel(hinge(-.236),hinge(.236),point(-.236,deviceReach-.145,deviceHeight),0x626e7c);
    panel(hinge(-.236),hinge(.236),edge(-.236),0xb7c1cb);
    for (const side of [-.236,.236]) rod(hinge(side),edge(side),.012,0xabb6c0);
    rod(edge(-.236),edge(.236),.012,0xced6dd);
    const logo = tween(hinge(0),edge(0),.5);
    rod(logo,logo,.026,0xf6f7ff);
  }

  function cacheTableLaptop() {
    const layer = plan.querySelector('.table-laptop');
    const [x,y] = laptop.stand;
    const point = (side,forward,z) => [x-side,y+forward,z];
    const [sx,sy] = project([x,y,0]);
    left = Math.round(sx)-100;
    top = Math.round(sy)-162;
    layer.style.left = (left / canvas.width * 100) + '%';
    layer.style.top = (top / canvas.height * 100) + '%';
    drawDevice(point,tableReach,tableHeight,0);
    shade(-Infinity,point,point,0,0);
    layer.getContext('2d').putImageData(frame,0,0);
  }

  let television = false, carrying = false, holdingBook = false, holdingSticks = false;
  function draw(time, pose) {
    const {at: [x,y], facing, work, stop, sit, remote=0, walk=0, stride=0,
      bend=0, grip=0, lift=0, pet=0, stroke=0, arc=0} = pose;
    const tv = x < 4 && y > 4.3 && !pose.off && (destination === shelf || destination === tvChair);
    const renderingLaptop = stop === laptop && grip > 0;
    if (carrying !== renderingLaptop) {
      carrying = renderingLaptop;
      plan.classList.toggle('carrying-laptop',carrying);
    }
    if (holdingBook !== (pose.pickup>0)) {
      holdingBook = pose.pickup>0;
      plan.classList.toggle('holding-book',holdingBook);
    }
    if (holdingSticks !== (pose.pickSticks>0)) {
      holdingSticks = pose.pickSticks>0;
      plan.classList.toggle('holding-chopsticks',holdingSticks);
    }
    if (television !== tv) {
      television = tv;
      plan.classList.toggle('tv-on', tv);
      if (tv) playMatch();
      else match.pause();
    }
    const [sx, sy, floorDepth] = project([x,y,0]);
    ctx.clearRect(left, top, tile, tile);
    left = Math.round(sx) - 100;
    top = Math.round(sy) - 162;
    pixels.fill(0);
    depth.fill(0);
    material.fill(0);
    const c = Math.cos(facing), s = Math.sin(facing);
    const point = (side, fwd, z) => [x - side*s + fwd*c, y + side*c + fwd*s, z];
    const job = stop?.job;
    const seated = stop?.seat ? sit : 0;
    const rising = 4*seated*(1-seated);
    const hip = mix(.83, (stop?.seat || 0) + .116, seated) + .035*walk*Math.cos(stride*2) - .272*bend;
    const breath = .01*Math.sin(time*3.4);
    const eating = stop===dining ? ramp(pose.pickSticks,.54,1) : 0;
    const bite = eating*(ramp(mealTime,1.08,1.57)-ramp(mealTime,2.03,2.68));
    const chew = eating*(ramp(mealTime,2.04,2.25)-ramp(mealTime,3.14,3.47));
    const lean = stop === sofa ? pose.lean+breath : .048*bite + (job==='watch' ? -.02 : .053)*work + .03*walk + .122*rising + .284*bend + breath + pet*(.087+.057*stroke-.025*arc);
    const skin = 0xf6b88c, sleeves = 0x252529;
    const spot = (position, r, tint) => rod(position,position,r,tint);

    if (seated) shadow(point(0,.036,stop.seat), .38, seated*.49);
    for (const sign of [-1,1]) {
      const swing = sign * walk * Math.sin(stride);
      const lift = Math.max(0, sign * Math.cos(stride)) * walk;
      // Feet stay in front of the cushion as the hips settle back.
      const sideStep = stop && stop.at[0] !== stop.stand[0];
      const reach = sideStep ? .415 : .494;
      if (stop === sofa) {
        // Step into the turn and plant each shoe before the hips move back.
        // The first leg tucks in to leave space for the other to follow.
        const t = pose.sofaTime;
        const step = ramp(t,sign < 0 ? 0 : .19,sign < 0 ? .33 : .54);
        const delay = sign < 0 ? 0 : .24;
        const lift = ramp(t,1.9+delay,2.64+delay);
        const turnLeg = ramp(t,2.06+delay*.37,3.27+delay*.37);
        const stretch = ramp(t,2.58+delay,3.19+delay);
        const swivel = Math.PI/2-1.54*turnLeg;
        const leg = (side,forward,z) => [x-side*Math.sin(swivel)+forward*Math.cos(swivel),
          y+side*Math.cos(swivel)+forward*Math.sin(swivel),z];
        const pivot = 1.31*lift;
        const planted = tween(point(sign*.116,0,.124),[x-sign*.116,1.688,.124],step);
        planted[2] += .06*Math.sin(Math.PI*step);
        // A bent knee clears the front of the seat, then the heel settles.
        const raised = leg(sign*.116,.81+.07*stretch,.761-.057*stretch);
        const ankle = tween(planted,raised,lift);
        const upper = leg(sign*.097,0,hip);
        const horizontal = distance(upper,ankle);
        const vertical = hip-ankle[2];
        const length = Math.hypot(horizontal,vertical);
        const bendHeight = Math.sqrt(Math.max(0,.455**2-length**2/4));
        const knee = leg(sign*.11,horizontal/2+vertical*bendHeight/length,
          (hip+ankle[2])/2+horizontal*bendHeight/length);
        const standing = point(sign*.116,.045,hip-.342);
        const joint = tween(standing,knee,ramp(t,.44,.98));
        rod(tween(point(sign*.097,0,hip),upper,step),joint,.105,trousers);
        rod(joint,tween(joint,ankle,.92),.094,trousers);
        shadow([ankle[0],ankle[1]+.05,.03],.187,.48*(1-lift));
        shadow([ankle[0],ankle[1],.6],.17,.5*stretch);
        const shoeAngle = turn(facing,swivel,step);
        sneakers((side,along,z) => {
          const forward = along*Math.cos(pivot)-z*Math.sin(pivot);
          return [ankle[0]-side*Math.sin(shoeAngle)+forward*Math.cos(shoeAngle),
            ankle[1]+side*Math.cos(shoeAngle)+forward*Math.sin(shoeAngle),
            ankle[2]+along*Math.sin(pivot)+z*Math.cos(pivot)];
        });
        continue;
      }
      const foot = .215*swing + reach*seated + (sideStep ? .09 : -.01)*rising;
      const height = .124 + .145*lift + Math.max(0,hip-.666)*seated*.27;
      shadow(point(sign*.116,foot+.076,.03), .187, .48*(1-lift));
      const footSide = sign*.116;
      const ankle = point(footSide, foot, height);
      const knee = point(sign*.116, .045+.106*swing+.11*lift+(.86*reach-.045)*seated+.07*rising+.25*bend,
        hip-.342+.33*seated+.067*lift+.16*bend);
      rod(point(sign*.097,0,hip),knee,.105,trousers);
      rod(knee,tween(knee,ankle,.92),.094,trousers);
      sneakers((side,along,z) => point(footSide+side,foot+along,height+z));
    }

    function sneakers(shoe) {
      rod(shoe(0,0,0),shoe(0,.121,-.012),.087,0x1d2028);
      rod(shoe(0,0,-.049),shoe(0,.139,-.049),.062,0xf6f0e3);
      spot(shoe(0,.159,-.026),.069,0xfff9e9);
      for (const lace of [.058,.102]) {
        rod(shoe(-.045,lace,.082),shoe(.045,lace,.082),.009,0xfff8e9);
      }
    }

    const head = -.032*bite+.01*chew*Math.sin(mealTime*17)+hip+.683+breath+.009*Math.sin(time*4.2);
    const yaw = facing-.63*(pose.look || 0)+(1-bite)*.132*Math.sin(time*2.2)*work+pet*(-.02-.32*stroke);
    const pitch = -.26*(pose.look || 0)-.31*bend-pet*(.51+.065*stroke-.06*arc) + work * (job==='watch' ? .08 : job==='laptop' || job==='eat' || job==='read' ? -.14 : 0);
    const face = (dx,fwd,z) => {
      const f = fwd*Math.cos(pitch)-z*Math.sin(pitch);
      return [x+lean*c-dx*Math.sin(yaw)+f*Math.cos(yaw),y+lean*s+dx*Math.cos(yaw)+f*Math.sin(yaw),
        head+z*Math.cos(pitch)+fwd*Math.sin(pitch)];
    };

    // Open jacket with a raised collar.
    rod(point(0,0,hip+.131),point(0,lean,hip+.331+breath),.209,jacket);
    rod(point(-.073,lean,hip+.335),point(.073,lean,hip+.335),.16,jacket);
    rod(point(-.104,lean-.106,hip+.473),point(.104,lean-.106,hip+.473),.076,0x17171b);
    for (const sign of [-1,1]) {
      rod(point(sign*.152,lean-.086,hip+.475),point(sign*.145,lean+.079,hip+.448),.05,0x19191d);
    }

    // The hands, base and lid share a grip point from the tabletop to his lap.
    const deviceReach = mix(tableReach,.397,lift) - .057*seated;
    const deviceHeight = mix(tableHeight,hip+.19-.061*seated,lift);
    const lid = 1.8*work;
    if (carrying) drawDevice(point,deviceReach,deviceHeight,lid);
    // Both covers turn around a common spine. The spine starts at the
    // closed book on the cushion and travels with his hand into his lap.
    let bookGrip;
    if (stop === sofa) {
      const {pickup,open} = pose;
      const tilt = mix(Math.PI/2,-.1,pickup);
      const center = tween([2.155,1.1,.65],point(-.061*(1-open),.398,hip+.46-.151*open),pickup);
      center[2] += .122*Math.sin(Math.PI*pickup);
      const page = (side,z,r) => {
        const angle = 1.06*pickup + (Math.PI/2-1.06)*open - side*1.19*open;
        const lateral = r*Math.cos(angle);
        const fwd = z*Math.sin(tilt)-r*Math.sin(angle)*Math.cos(tilt);
        return [center[0]-lateral*s+fwd*c,center[1]+lateral*c+fwd*s,
          center[2]+z*Math.cos(tilt)+r*Math.sin(angle)*Math.sin(tilt)];
      };
      bookGrip = sign => page(sign,-.028,.222);
      if (pickup>0) {
        const low = page(1,-.125,0), high = page(1,.125,0);
        for (const side of [-1,1]) {
          const edge = page(side,.125,.24);
          panel(low,high,page(side,-.125,.24),0x497963);
          rod(high,edge,.013,0xffefd3);
          rod(page(side,-.125,.24),edge,.009,0x355b47);
        }
        rod(low,high,.014,0x355b47);
      }
    }
    for (const sign of [-1,1]) {
      const swing = -sign*walk*Math.sin(stride);
      const shoulder = point(.188*sign,lean,hip+.375+breath);
      let reach = .34, level = hip+.155, side = sign*.145;
      if (job==='type' || job==='laptop') {
        level = (job==='type' ? .901 : hip+.203) + .021*Math.sin(time*17+sign*1.5);
        reach = (job==='type' ? .572 : .326) + .033*Math.cos(time*8+sign);
      } else if (job==='read') {
        side = sign*.214;
        reach = .298;
        level = hip+.267;
      } else if (job==='paint' && sign===1) {
        side = .14+.146*Math.sin(time*3);
        reach = .55;
        level = 1.28+.12*Math.cos(time*4.2);
      } else if (job==='eat') {
        side = sign*.28;
        level = sign===1 ? 1.04 : .942;
        reach = sign===1 ? .26 : .408;
      } else if (job==='books') {
        reach = sign===1 ? .46 : .25;
        level = sign===1 ? 1.19+.19*Math.cos(time*2) : .93;
        side += .07*Math.cos(time*3);
      } else if (job==='watch') {
        side = .095*sign;
        reach = .365 + .134*remote;
        level = hip+.205 + .15*remote;
      }
      let elbow = point(.258*sign,.115*swing+.168*work,hip+.125+.084*work+.04*rising);
      let hand = point(mix(sign*.282,side,work),mix(.105+.26*swing+.15*rising,reach,work),mix(hip-.047+.05*swing+.145*seated,level,work));
      if (pet) {
        if (sign === -1) {
          // Follow the crown between the ears, then curve down over the back.
          const target = [
            10.924+.15*stroke**3-.032*Math.sin(Math.PI*stroke)**2,
            5.848-.278*stroke,
            .913-.05*ramp(stroke,.17,.61)-.014*ramp(stroke,.78,1)+.127*arc
          ];
          hand = tween(hand,target,pet);
          hand[2] += .235*Math.sin(Math.PI*pet);
          elbow = tween(elbow,point(-.235-.125*stroke,.496+.074*stroke,
            1.03-.085*stroke+.045*arc),pet);
        } else {
          hand = tween(hand,point(.16,.197,hip-.15),pet);
          elbow = tween(elbow,point(.25,.085,hip+.105),pet);
        }
      }
      if (stop === sofa) {
        const t = pose.sofaTime;
        // Brace one hand on the seat while the other picks up the book.
        const supporting = sign===1;
        const grab = supporting ? ramp(t,2.16,2.87) : ramp(t,1.03,1.44);
        const palm = supporting ? [1.296,1.251,.676] : point(-.23,.15,hip+.05);
        hand = tween(hand,palm,pose.brace);
        const grip = bookGrip(sign);
        grip[2] += .05*(1-pose.pickup);
        grip[0] -= sign*.056*(1-pose.open)*s;
        grip[1] += sign*.056*(1-pose.open)*c;
        hand = tween(hand,grip,grab);
        const middle = tween(shoulder,hand,.51);
        middle[0] -= sign*.088*s;
        middle[1] += sign*.088*c;
        middle[2] -= .121*grab;
        elbow = tween(elbow,middle,Math.max(pose.brace,grab));
      }
      if (stop === dining && sign===1) {
        // Reach first, then lift the pair clear of the rim before tipping
        // them into the soup. On departure the same arc runs in reverse.
        const {reachForSticks,pickSticks} = pose;
        const pinch = ramp(mealTime,.28,.53)-ramp(mealTime,2.01,2.43);
        const scoop = Math.sin(mealTime*tau/3.6);
        const lift = ramp(mealTime,.5,1.19)-ramp(mealTime,1.92,2.87);
        const source = point(.075+.045*scoop,.578,.994);
        const tip = tween(tween(source,point(.094,.538,1.282),lift),face(0,.265,-.119),bite);
        const wrist = point(.333,.432+.027*scoop,1.145+.185*lift-.095*bite);
        const end = tween([6.76,5.44,1.026],tip,ramp(pickSticks,.16,1));
        end[2] += .185*Math.sin(Math.PI*pickSticks);
        const axis = tween([-1,0,0],wrist.map((v,i)=>v-tip[i]),ramp(pickSticks,.03,.84));
        const scale = .54/Math.hypot(...axis);
        const handle = end.map((v,i)=>v+axis[i]*scale);
        const grip = tween(end,handle,.645);
        grip[2] += .034*(1-pickSticks);
        hand = tween(hand,grip,reachForSticks);
        hand[2] += .103*Math.sin(Math.PI*reachForSticks);
        elbow = tween(elbow,point(.349,.206,.933+.12*lift*eating+.099*Math.sin(Math.PI*pickSticks)),reachForSticks);
        if (holdingSticks) {
          for (const side of [-1,1]) {
            const tail = handle.slice();
            tail[1] += side*(.03+.019*pickSticks);
            tail[2] += side*.032*pickSticks;
            const pointEnd = end.slice();
            pointEnd[1] += side*(.03-.023*pinch*eating);
            rod(tail,pointEnd,.011,0x754123);
            rod(tail,tween(tail,pointEnd,.15),.014,0x452a20);
          }
        }

        // The hanging ends clear the bowl, sway and shorten with the bite.
        const remaining = eating*(1-ramp(mealTime,1.47,2.03));
        if (lift>.01 && remaining>.01) {
          for (let strand=-1; strand<=1; strand++) {
            let last = end;
            const length = Math.min(.232+.028*strand,Math.max(0,end[2]-.992))*remaining;
            for (let i=1; i<=8; i++) {
              const u = i/8;
              const sway = Math.sin(9*u+strand+time*5)*.012;
              const next = [end[0]+(.021*strand+sway)*Math.sin(u*2.45),
                end[1]+u*.045+.009*Math.sin(strand+u*6),end[2]-length*u];
              rod(last,next,.008,0xffe6ac);
              last = next;
            }
          }
        }
      }
      if (stop === laptop) {
        const open = ramp(work,.62,1);
        const followLid = sign === 1 ? ramp(work,0,.23)*(1-open) : 0;
        const hold = point(sign*.222,deviceReach,deviceHeight+.025);
        const rim = point(sign*.173,deviceReach+.145-.29*Math.cos(lid),deviceHeight+.045+.29*Math.sin(lid));
        const target = tween(tween(hold,rim,followLid),hand,open);
        const rest = point(sign*.282,.105,hip-.047);
        const wrist = tween(rest,target,grip);
        hand = wrist;
        const middle = tween(shoulder,wrist,.53);
        middle[2] -= .124*grip;
        elbow = tween(elbow,middle,grip);
      }
      rod(shoulder,elbow,.098,sleeves);
      rod(elbow,tween(elbow,hand,.72),.091,sleeves);
      rod(tween(elbow,hand,.72),tween(elbow,hand,.85),.077,0x17171b);
      if (pet && sign === -1) {
        rod(hand,[hand[0]+.036*pet,hand[1]-.031*pet,hand[2]-.008*pet],.074-.015*pet,skin);
      } else spot(hand,.074,skin);
      if (job==='paint' && sign===1 && work>.7) {
        const tip=point(side,.77,level+.15);
        rod(hand,tip,.012,0x583821);
        spot(tip,.024,0xcf4c2f);
      }
      if (job==='watch' && sign===1 && work>.7) {
        rod(point(-.09,reach,level),point(.09,reach,level),.045,0x303138);
        spot(point(.045,reach,level+.044),.018,0xed6153);
      }
    }

    rod(face(0,.024,-.042),face(0,.011,.029),.232,skin);
    // Centre-parted curtains with a longer lock and a loose strand on one side.
    rod(face(0,-.062,.018),face(0,-.041,.094),.241,hair);
    for (const side of [-1,1]) {
      const sweep = (x,y,z) => face(side*x,y,z);
      rod(sweep(.115,.088,.222+.006*side),sweep(.079,-.071,.188),.133,hair);
      rod(sweep(.143,.129,.18),sweep(.169,.053,.107),.097,hair);
      rod(sweep(.149,.169,.153),sweep(.164,.171,.095),.063,hair);
      rod(sweep(.155,.182,.103),sweep(side>0?.104:.133,.204,side>0?.079:.104),.029,hair);
      rod(sweep(.199,.061,.115),sweep(.203,.041,.032),.041,hair);
    }
    rod(face(.048,.179,.206),face(.03,.229,.124),.01,hair);
    rod(face(.03,.229,.124),face(.019,.25,.065),.006,hair);
    const blink = Math.min(1,Math.abs((time+.9)%3.7-1.85)*13);
    for (const sign of [-1,1]) {
      spot(face(sign*.225,.025,-.054),.045,skin);
      const eye = sign*.091;
      rod(face(eye,.238,-.038),face(eye,.238,-.038+.024*blink),.026,0x30282a);
      if (blink>.6) spot(face(eye-.007,.259,-.011),.008,0xfff9e8);
      rod(face(sign*.059,.238,.052),face(sign*.125,.21,.057),.012,hair);
      rod(face(0,.239,-.121),face(sign*.047,.238,-.111),.008,0x9a5042);
    }
    if (bite>.76) spot(face(0,.234,-.121),.034*ramp(bite,.76,.99),0x6f352e);
    spot(face(0,.251,-.069),.026,0xe49970);
    shade(floorDepth,face,point,hip,lean);
    ctx.putImageData(frame,left,top);
  }

  const motion = window.matchMedia('(prefers-reduced-motion: no-preference)');
  let raf, previous, elapsed = 0, loading = false;
  let hoverTimer;
  function clearHover() {
    clearTimeout(hoverTimer);
    hovered = null;
  }
  for (const room of plan.querySelectorAll('.plan-room')) {
    const stop = stops.find(item => item.job === room.dataset.stop);
    room.addEventListener('pointerenter', event => {
      if (event.pointerType === 'touch' || !motion.matches || plan.hasAttribute('inert')) return;
      clearHover();
      // Ignore passing over a room on the way to another.
      hoverTimer = setTimeout(() => { hovered = stop; }, 110);
    });
    room.addEventListener('pointerleave', clearHover);
    room.addEventListener('pointercancel', clearHover);
  }
  function tick(now) {
    if (previous == null || now - previous >= 1000 / 30 - 1) {
      const dt = previous == null ? 0 : Math.min(now - previous, 80) / 1000;
      elapsed += dt;
      previous = now;
      draw(elapsed,advance(dt));
    }
    raf = requestAnimationFrame(tick);
  }

  const hourHand = plan.querySelector('.clock-hour');
  const minuteHand = plan.querySelector('.clock-minute');
  const home = plan.querySelector('[data-stop="read"]');
  let clockTimer;
  function syncClock() {
    clearTimeout(clockTimer);
    if (document.hidden || plan.hasAttribute('inert')) return;
    const now = new Date();
    const minutes = now.getMinutes();
    hourHand.setAttribute('transform', 'rotate(' + (now.getHours()%12*30 + minutes/2) + ')');
    minuteHand.setAttribute('transform', 'rotate(' + minutes*6 + ')');
    home.setAttribute('aria-label', 'Home, local time ' + now.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}));
    clockTimer = setTimeout(syncClock, 60000 - now.getTime()%60000);
  }

  let opening = true;
  function sync() {
    syncClock();
    cancelAnimationFrame(raf);
    previous = null;
    const closed = plan.hasAttribute('inert');
    if (closed) opening = true;
    if (closed || document.hidden) {
      clearHover();
      match.pause();
    }
    // Prepare the depth map ahead of the first opening, without running the tour.
    if (!terrain) {
      if (loading) return;
      loading = true;
      const map = new Image();
      map.fetchPriority = 'low';
      map.onload = () => {
        const buffer = document.createElement('canvas');
        buffer.width = canvas.width;
        buffer.height = canvas.height;
        const layer = buffer.getContext('2d');
        layer.drawImage(map, 0, 0);
        const data = layer.getImageData(0, 0, buffer.width, buffer.height).data;
        terrain = new Uint8Array(buffer.width * buffer.height);
        for (let i = 0; i < terrain.length; i++) terrain[i] = data[i*4];
        cacheTableLaptop();
        sync();
      };
      map.onerror = () => { loading = false; };
      map.src = 'assets/house-depth.png?v=6';
      return;
    }
    if (closed || document.hidden) return;
    if (motion.matches) {
      if (opening) {
        // Start partway along a real route so the first frame is mid-stride.
        opening = false;
        current = destination = desk;
        greeted = false;
        carryDirection = 1;
        node = officeEntry;
        heading = angle(node,junction);
        nextLeg();
        progress = strideDistance = .28;
      } else if (television) playMatch();
      tick(performance.now());
    } else {
      clearHover();
      draw(0,settle(desk,-Math.PI/2,settleTime(desk)));
    }
  }

  new MutationObserver(sync).observe(plan, { attributes: true, attributeFilter: ['inert'] });
  document.addEventListener('visibilitychange', sync);
  motion.addEventListener('change', sync);
  sync();
})();
