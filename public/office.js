const palettes = {
  violet: ['#c08de9','#8051b4','#3d294d'], mint: ['#7ed3b1','#428f78','#294843'],
  blue: ['#88b5f1','#4f72bd','#2c3556'], amber: ['#f2bd79','#b3764b','#5b3d38'],
  rose: ['#f09ab3','#b65c82','#56364e'], cyan: ['#7dcbd8','#43839a','#2e414e']
};

const pixels = (ctx, x, y, width, height, color) => {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(width), Math.round(height));
};

const polygon = (ctx, points, fill, stroke) => {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (const [x, y] of points.slice(1)) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
};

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

function drawWall(ctx) {
  pixels(ctx, 0, 0, 480, 78, '#302d4b');
  pixels(ctx, 0, 0, 480, 7, '#211f38');
  pixels(ctx, 0, 72, 480, 7, '#756482');
  pixels(ctx, 0, 78, 480, 3, '#3e3855');
  windowPanel(ctx, 24, 16, 91, 43);
  windowPanel(ctx, 134, 16, 91, 43);
  windowPanel(ctx, 244, 16, 91, 43);
  bookshelf(ctx, 407, 24);
  pixels(ctx, 369, 24, 22, 38, '#26243f');
  pixels(ctx, 372, 27, 16, 31, '#bd9a87');
  pixels(ctx, 375, 30, 10, 19, '#726b89');
  pixels(ctx, 374, 49, 12, 3, '#d3aa90');
  pixels(ctx, 375, 32, 4, 4, '#f0c68f');
  plant(ctx, 15, 79, .72);
  plant(ctx, 468, 81, .88);
}

function drawFloor(ctx, height) {
  pixels(ctx, 0, 81, 480, height - 81, '#b38e87');
  for (let y = 82; y < height; y += 8) {
    const row = Math.floor((y - 82) / 8);
    const offset = row % 2 ? 14 : -6;
    pixels(ctx, 0, y, 480, 1, '#987d7f');
    for (let x = offset; x < 480; x += 28) {
      pixels(ctx, x + 1, y + 1, 26, 6, row % 3 === 0 ? '#c3a096' : '#bb968d');
      pixels(ctx, x + 4 + (row * 3) % 11, y + 3, 4, 1, '#dec0a8');
      pixels(ctx, x, y + 1, 1, 6, '#9f8382');
    }
  }
  polygon(ctx, [[163,137],[240,112],[317,137],[240,164]], '#8e7890');
  polygon(ctx, [[175,137],[240,116],[305,137],[240,158]], '#b297a5');
  for (let stripe = 0; stripe < 7; stripe++) {
    pixels(ctx, 207 + stripe * 9, 136 + Math.abs(3 - stripe) * 2, 4, 2, '#ddbec0');
  }
  pixels(ctx, 18, height - 23, 76, 14, '#705969');
  pixels(ctx, 21, height - 34, 68, 16, '#937886');
  pixels(ctx, 25, height - 31, 56, 11, '#c39c9e');
  pixels(ctx, 26, height - 17, 6, 9, '#534051');
  pixels(ctx, 80, height - 17, 6, 9, '#534051');
  pixels(ctx, 379, height - 32, 76, 24, '#71555a');
  pixels(ctx, 383, height - 39, 68, 13, '#c69b88');
  pixels(ctx, 386, height - 36, 28, 10, '#89667b');
  pixels(ctx, 419, height - 36, 28, 10, '#8b6e8b');
  plant(ctx, 107, height - 27, .72);
  plant(ctx, 359, height - 25, .8);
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
  const color = agent ? (palettes[agent.color] ?? palettes.violet) : palettes.violet;
  const status = agent?.status ?? 'offline';
  pixels(ctx, x - 43, y + 31, 86, 8, '#483b5460');
  pixels(ctx, x - 10, y + 23, 20, 14, '#55465b');
  pixels(ctx, x - 8, y + 24, 16, 9, '#7a657d');
  pixels(ctx, x - 7, y + 32, 14, 5, '#44394f');
  pixels(ctx, x - 29, y - 30, 58, 23, '#56414f');
  pixels(ctx, x - 27, y - 29, 54, 19, selected ? '#d7a4cb' : '#c49b9b');
  pixels(ctx, x - 25, y - 28, 50, 15, '#805d78');
  pixels(ctx, x - 22, y - 25, 44, 10, status === 'offline' ? '#565d79' : '#769bad');
  pixels(ctx, x - 19, y - 23, 18, 2, '#b0dad2');
  pixels(ctx, x + 4, y - 22, 18, 2, '#9cc8ca');
  pixels(ctx, x - 17, y - 18, 29, 1, '#dfb9c0');
  pixels(ctx, x - 4, y - 7, 8, 8, '#594352');
  pixels(ctx, x - 40, y, 80, 3, '#75525d');
  pixels(ctx, x - 41, y + 3, 82, 15, selected ? '#f1d09a' : '#d4ad87');
  pixels(ctx, x - 40, y + 4, 80, 2, '#f2d2a2');
  pixels(ctx, x - 32, y + 9, 21, 5, '#715468');
  pixels(ctx, x - 31, y + 8, 19, 3, '#baa0b1');
  pixels(ctx, x + 20, y + 7, 9, 6, '#905a57');
  pixels(ctx, x + 21, y + 4, 7, 5, '#e8c6a1');
  pixels(ctx, x - 35, y + 18, 5, 19, '#59414e');
  pixels(ctx, x + 30, y + 18, 5, 19, '#59414e');
  if (agent) drawAvatar(ctx, x - 9, y + 22, agent.color, status, 1.02);
  else pixels(ctx, x - 7, y + 24, 14, 7, '#4f4256');
  if (status === 'working') {
    pixels(ctx, x + 32, y - 35, 7, 7, '#f7d782');
    pixels(ctx, x + 34, y - 33, 3, 3, '#fff0ac');
  } else if (status === 'blocked') {
    pixels(ctx, x + 32, y - 35, 7, 7, '#e88999');
    pixels(ctx, x + 34, y - 33, 3, 3, '#ffe0d7');
  }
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
  const rows = Math.max(2, Math.ceil(agents.length / 3));
  const height = 300 + (rows - 2) * 96;
  canvas.width = 480;
  canvas.height = height;
  canvas.parentElement.style.aspectRatio = `480 / ${height}`;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  pixels(ctx, 0, 0, 480, height, '#28243e');
  drawWall(ctx);
  drawFloor(ctx, height);

  const desks = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < 3; column++) {
      const index = row * 3 + column;
      const x = 80 + column * 160;
      const y = 119 + row * 94;
      const agent = agents[index];
      drawDesk(ctx, x, y, agent, agent?.id === selected);
      if (agent) desks.push({ x: x / 480 * 100, y: (y + 45) / height * 100 });
    }
  }
  return desks;
}
