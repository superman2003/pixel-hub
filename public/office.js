const palettes = {
  violet: ['#c08de9','#8051b4','#3d294d'], mint: ['#7ed3b1','#428f78','#294843'],
  blue: ['#88b5f1','#4f72bd','#2c3556'], amber: ['#f2bd79','#b3764b','#5b3d38'],
  rose: ['#f09ab3','#b65c82','#56364e'], cyan: ['#7dcbd8','#43839a','#2e414e']
};

const pixels = (ctx, x, y, width, height, color) => {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(width), Math.round(height));
};

const floorWidth = 640;
const rugColors = { violet:'#e0d8f0', mint:'#c6e2d2', blue:'#d2e5ef', amber:'#f0dfac', rose:'#ecd1d8', cyan:'#c9e6e7' };

function plant(ctx, x, y, scale = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  pixels(ctx, -10, 10, 20, 3, '#382b4180');
  pixels(ctx, -8, 0, 16, 11, '#9d5e59');
  pixels(ctx, -9, -2, 18, 4, '#d68b68');
  pixels(ctx, -5, 2, 10, 7, '#b76b5b');
  pixels(ctx, -1, -12, 3, 14, '#3b6659');
  const leaves = [
    [-9,-10,8,4,'#54836c'],[-11,-15,8,5,'#6a9a77'],[2,-9,9,5,'#72a780'],
    [6,-15,8,5,'#527f69'],[-5,-20,8,5,'#7bb28a'],[1,-24,7,5,'#659977'],
    [-8,-23,7,5,'#4d795f'],[3,-19,7,5,'#87b48a']
  ];
  for (const [leafX, leafY, width, height, color] of leaves) {
    pixels(ctx, leafX, leafY, width, height, '#315647');
    pixels(ctx, leafX, leafY, width - 1, height - 1, color);
  }
  ctx.restore();
}

function windowPanel(ctx, x, y, width, height) {
  pixels(ctx, x - 3, y - 3, width + 6, height + 7, '#211e38');
  pixels(ctx, x, y, width, height, '#6f849b');
  pixels(ctx, x + 3, y + 3, width - 6, height - 6, '#a4b8cd');
  pixels(ctx, x + 3, y + height * .48, width - 6, height * .52 - 3, '#e7b8ab');
  pixels(ctx, x + 5, y + height * .37, width - 10, 3, '#f2d0b1');
  const skyline = [14,22,12,30,18,25,12,20,27,15,22,12];
  for (let index = 0; index < skyline.length; index++) {
    const buildingX = x + 5 + index * (width - 10) / skyline.length;
    const buildingWidth = Math.max(3, (width - 15) / skyline.length - 2);
    const buildingHeight = skyline[index] % Math.max(12, Math.floor(height * .45));
    pixels(ctx, buildingX, y + height - 4 - buildingHeight, buildingWidth, buildingHeight, index % 2 ? '#59637f' : '#6d7289');
    for (let lightY = y + height - 8; lightY > y + height - 4 - buildingHeight; lightY -= 6) {
      pixels(ctx, buildingX + 1, lightY, 2, 2, index % 3 ? '#eac590' : '#9cc8cf');
    }
  }
  pixels(ctx, x + width / 2 - 2, y, 4, height, '#4a4969');
  pixels(ctx, x, y + height * .58, width, 3, '#4a4969');
  pixels(ctx, x - 4, y + height - 1, width + 8, 5, '#7d7791');
  pixels(ctx, x - 4, y + height + 4, width + 8, 2, '#37324f');
}

function bookshelf(ctx, x, y) {
  pixels(ctx, x + 3, y + 4, 48, 36, '#201d35');
  pixels(ctx, x, y, 48, 34, '#8a5e66');
  pixels(ctx, x + 3, y + 3, 42, 25, '#554056');
  for (let index = 0; index < 8; index++) {
    const height = 9 + (index * 7) % 9;
    pixels(ctx, x + 6 + index * 5, y + 24 - height, 4, height, ['#dca878','#9f9bc8','#7bb29a','#dc8f98'][index % 4]);
    pixels(ctx, x + 6 + index * 5, y + 24 - height, 3, 2, '#f0c6a3');
  }
  pixels(ctx, x, y + 28, 48, 5, '#bd8977');
  pixels(ctx, x, y + 33, 48, 3, '#573950');
}

function drawRoom(ctx, height) {
  pixels(ctx, 0, 0, floorWidth, height, '#e9e4d0');
  for (let y = 38; y < height; y += 24) {
    for (let x = 0; x < floorWidth; x += 24) {
      pixels(ctx, x, y, 23, 23, (x+y)%48===0 ? '#e3dfca' : '#efead6');
      pixels(ctx, x+5, y+7, 2, 1, '#d9d6c3');
    }
  }
  pixels(ctx, 0, 0, floorWidth, 34, '#b0cfcd');
  pixels(ctx, 0, 30, floorWidth, 3, '#81a6a3');
  pixels(ctx, 0, 34, floorWidth, 4, '#bfd3c6');
  windowPanel(ctx, 70, 7, 92, 19);
  windowPanel(ctx, 274, 7, 92, 19);
  windowPanel(ctx, 478, 7, 92, 19);
  bookshelf(ctx, 586, 13);
  pixels(ctx, 14, 4, 23, 37, '#654839');
  pixels(ctx, 16, 6, 19, 33, '#a7744f');
  pixels(ctx, 18, 9, 15, 10, '#84a9ad');
  pixels(ctx, 29, 26, 3, 2, '#f2d283');
  plant(ctx, 18, 70, .72);
  plant(ctx, 622, 70, .72);

  const loungeY = height - 56;
  pixels(ctx, 19, loungeY, 124, 40, '#c6dbcd');
  pixels(ctx, 19, loungeY, 124, 2, '#9cbdad');
  pixels(ctx, 29, loungeY+6, 76, 12, '#435f64');
  pixels(ctx, 32, loungeY+7, 70, 10, '#6a9194');
  pixels(ctx, 34, loungeY+17, 67, 5, '#55787d');
  pixels(ctx, 62, loungeY+27, 39, 8, '#7d5a48');
  pixels(ctx, 64, loungeY+26, 35, 7, '#c39266');
  pixels(ctx, 76, loungeY+27, 8, 3, '#ede4cb');
  plant(ctx, 127, loungeY+22, .62);

  pixels(ctx, 478, loungeY, 144, 40, '#d7d8e4');
  pixels(ctx, 478, loungeY, 144, 2, '#a9a9c3');
  pixels(ctx, 501, loungeY+13, 68, 16, '#8b6653');
  pixels(ctx, 504, loungeY+12, 62, 13, '#c79b71');
  for (const x of [510,530,550]) {
    pixels(ctx, x, loungeY+6, 10, 4, '#66848a');
    pixels(ctx, x, loungeY+31, 10, 4, '#66848a');
    pixels(ctx, x+1, loungeY+14, 8, 4, '#ece5d7');
  }
  plant(ctx, 603, loungeY+21, .69);
}

function drawAvatar(ctx, x, y, color, status, scale = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  const [light, shade, hair] = palettes[color] ?? palettes.violet;
  pixels(ctx, 1, 22, 18, 2, '#34284370');
  pixels(ctx, 3, 17, 5, 6, '#332d44');
  pixels(ctx, 12, 17, 5, 6, '#332d44');
  pixels(ctx, 2, 11, 16, 8, '#493c58');
  pixels(ctx, 4, 11, 12, 8, light);
  pixels(ctx, 5, 16, 10, 3, shade);
  pixels(ctx, 4, 3, 12, 9, '#e8b697');
  pixels(ctx, 2, 2, 15, 5, hair);
  pixels(ctx, 4, 0, 11, 4, hair);
  pixels(ctx, 7, 1, 7, 2, shade);
  pixels(ctx, 5, 7, 2, 2, '#342b43');
  pixels(ctx, 12, 7, 2, 2, '#342b43');
  pixels(ctx, 8, 10, 4, 2, '#c77f78');
  if (status === 'working') {
    pixels(ctx, 4, 12, 12, 4, shade);
    pixels(ctx, 7, 12, 7, 2, light);
  }
  if (status === 'blocked') {
    pixels(ctx, 16, 0, 6, 7, '#a24663');
    pixels(ctx, 18, 1, 2, 3, '#ffd1be');
    pixels(ctx, 18, 5, 2, 1, '#ffd1be');
  }
  ctx.restore();
}

function drawDesk(ctx, x, y, agent, selected) {
  const [light, shade, outline] = palettes[agent.color] ?? palettes.violet;
  const rug = rugColors[agent.color] ?? rugColors.violet;
  pixels(ctx, x-39, y-33, 78, 65, selected ? shade : '#bbc7b5');
  pixels(ctx, x-37, y-31, 74, 61, rug);
  pixels(ctx, x-37, y-31, 74, 2, light);
  pixels(ctx, x-31, y+14, 66, 7, '#4f504e30');
  pixels(ctx, x-27, y+3, 5, 13, '#72523f');
  pixels(ctx, x+22, y+3, 5, 13, '#72523f');
  pixels(ctx, x-30, y-10, 60, 17, '#875a42');
  pixels(ctx, x-30, y-12, 60, 11, '#b77d54');
  pixels(ctx, x-28, y-11, 56, 2, '#e1b384');
  pixels(ctx, x-25, y+1, 15, 3, '#a57757');
  pixels(ctx, x-20, y-18, 24, 8, '#44545c');
  pixels(ctx, x-18, y-17, 20, 5, agent.status==='offline' ? '#879698' : '#b2dfd9');
  pixels(ctx, x-13, y-15, 9, 1, '#e9f6ee');
  pixels(ctx, x+15, y-15, 5, 5, '#f1e7ce');
  pixels(ctx, x+20, y-14, 2, 2, '#f1e7ce');
  if (agent.status==='offline') {
    pixels(ctx, x-6, y-25, 14, 6, '#87989a');
    pixels(ctx, x-4, y-24, 10, 3, '#a7b5b1');
  } else {
    drawAvatar(ctx, x-8, y-38, agent.color, agent.status, .85);
  }
  pixels(ctx, x+24, y+10, 8, 5, outline);
  pixels(ctx, x+25, y+10, 6, 3, shade);
}

export function avatar(color, status, className = 'ra-avatar') {
  const canvas = document.createElement('canvas');
  canvas.className = className;
  canvas.width = 26;
  canvas.height = 26;
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d');
  pixels(ctx, 2, 2, 22, 22, (palettes[color] ?? palettes.violet)[2]);
  drawAvatar(ctx, 4, 3, color, status, .92);
  return canvas;
}

export function drawOffice(canvas, agents, selected) {
  const columns = 4;
  const rows = Math.max(2, Math.ceil(agents.length/columns));
  const height = 110 + rows*104 + 18;
  canvas.width = floorWidth;
  canvas.height = height;
  const scene = canvas.parentElement;
  scene.style.aspectRatio = `${floorWidth} / ${height}`;
  scene.style.setProperty('--desk-width', 82/floorWidth*100+'%');
  scene.style.setProperty('--desk-height', 64/height*100+'%');
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  drawRoom(ctx, height);

  return agents.map((agent, index) => {
    const column = index%columns;
    const row = Math.floor(index/columns);
    const count = Math.min(columns, agents.length-row*columns);
    const x = floorWidth/2+(column-(count-1)/2)*131;
    const y = 109+row*104;
    drawDesk(ctx, x, y, agent, agent.id===selected);
    return { x: x/floorWidth*100, y: (y+1)/height*100 };
  });
}
