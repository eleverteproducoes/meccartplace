import { videoSceneAt, videoStyles } from './maya-video-model.js';

function writeLines(ctx, text, y, width, lineHeight, maxLines) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (let word of words) {
    while (word.length > 1 && ctx.measureText(word).width > width) word = word.slice(0, -1);
    const next = line ? line + ' ' + word : word;
    if (line && ctx.measureText(next).width > width) { lines.push(line); line = word; }
    else line = next;
  }
  lines.push(line);
  lines.slice(0, maxLines).forEach((value, index) => ctx.fillText(value, 360, y + index * lineHeight, width));
}

export function drawMayaFrame(ctx, plan, product, images, elapsedMs, reducedMotion = false) {
  const { scene, progress } = videoSceneAt(plan, elapsedMs);
  const theme = videoStyles[plan.style] || videoStyles.flash;
  ctx.save();
  ctx.scale(ctx.canvas.width / 720, ctx.canvas.height / 1280);
  const bg = ctx.createLinearGradient(0, 0, 720, 1280);
  bg.addColorStop(0, '#242b3b');
  bg.addColorStop(1, '#10121a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 720, 1280);
  ctx.textAlign = 'center';
  ctx.fillStyle = theme.accent;
  ctx.font = 'bold 23px system-ui';
  ctx.fillText('MECCARTPLACE', 360, 83);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 42px system-ui';
  writeLines(ctx, scene.start === 0 ? plan.hook : scene.screenText, 158, 580, 50, 2);
  const image = images.get(scene.image);
  if (image) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(74, 267, 572, 572, 28);
    ctx.clip();
    ctx.fillStyle = '#272c39';
    ctx.fillRect(74, 267, 572, 572);
    const motion = reducedMotion ? 0 : progress;
    const scale = (1 + motion * 0.08) * Math.min(532 / image.naturalWidth, 532 / image.naturalHeight);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    ctx.drawImage(image, (720 - width) / 2 + (theme.motion === 'pan' ? motion * 14 : 0), 553 - height / 2, width, height);
    ctx.restore();
  }
  ctx.fillStyle = '#fff';
  ctx.font = '600 30px system-ui';
  writeLines(ctx, scene.start === 0 ? scene.screenText : product.name, 901, 580, 35, 2);
  ctx.fillStyle = theme.accent;
  ctx.font = 'bold 34px system-ui';
  ctx.fillText(product.priceLabel || 'Consulte o anúncio', 360, 993, 570);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 30px system-ui';
  ctx.fillText('Confira no Link na Bio', 360, 1083);
  ctx.fillStyle = '#c6cad5';
  ctx.font = '21px system-ui';
  ctx.fillText('Publicidade · link de afiliado', 360, 1150);
  if (plan.narration) ctx.fillText('Narração gerada por IA', 360, 1185);
  ctx.restore();
}

export async function loadMayaImages(paths) {
  return new Map(await Promise.all([...new Set(paths)].map(async path => {
    if (!/^\/media\/[a-f0-9]{64}\.webp$/.test(path)) throw Error('Foto inválida.');
    const image = new Image();
    image.src = path;
    await image.decode();
    return [path, image];
  })));
}
