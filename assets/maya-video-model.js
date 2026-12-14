export const videoStyles = {
  flash: { label: 'Oferta Relâmpago', accent: '#f5c369', motion: 'zoom' },
  benefits: { label: '3 Benefícios', accent: '#72e3be', motion: 'pan' },
  compare: { label: 'Comparativo', accent: '#a6c7ff', motion: 'zoom' },
};

const localImage = /^\/media\/[a-f0-9]{64}\.webp$/;
const text = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';

export function normalizeVideoPlan(value, images) {
  if (!value || !Object.hasOwn(videoStyles, value.style) || !['none', 'soft', 'pulse'].includes(value.track)
    || typeof value.narration !== 'boolean' || !Array.isArray(value.scenes)
    || value.scenes.length < 2 || value.scenes.length > 5) return null;
  const hook = text(value.hook, 72);
  if (!hook) return null;
  let elapsed = 0;
  const scenes = [];
  for (const row of value.scenes) {
    const duration = row?.duration;
    const screenText = text(row?.screenText, 88);
    const voice = text(row?.voice, 170);
    if (!Number.isInteger(duration) || duration < 1 || duration > 20 || !screenText
      || !localImage.test(row.image) || !images.includes(row.image)) return null;
    scenes.push({ duration, start: elapsed, time: `${elapsed}–${elapsed + duration}s`, screenText, voice, image: row.image });
    elapsed += duration;
  }
  if (scenes[0].duration > 3 || elapsed < 7 || elapsed > 45 || (value.narration && !scenes.some(scene => scene.voice))) return null;
  return { hook, style: value.style, track: value.track, narration: value.narration, durationSeconds: elapsed, scenes };
}

export function videoSceneAt(plan, elapsedMs) {
  const elapsed = Math.max(0, Math.min(elapsedMs / 1000, plan.durationSeconds));
  const scene = plan.scenes.find(s => elapsed < s.start + s.duration) || plan.scenes.at(-1);
  return { scene, progress: Math.min(1, (elapsed - scene.start) / scene.duration) };
}

export function videoRecorderType(Recorder, audio) {
  const options = audio
    ? ['video/mp4;codecs=avc1.42001f,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/mp4', 'video/webm']
    : ['video/mp4;codecs=avc1.42001f', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/mp4', 'video/webm'];
  return options.find(type => Recorder?.isTypeSupported(type)) || '';
}
