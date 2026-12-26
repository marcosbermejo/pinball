// Genera los sonidos y la música del juego con ElevenLabs y los guarda en public/audio/.
//
//   npm run gen:audio              -> genera lo que falte
//   npm run gen:audio -- bumper    -> regenera solo esos (aunque ya existan)
//   npm run gen:audio -- --force   -> regenera todo
//
// La clave va en .env (ELEVENLABS_API_KEY). Los .mp3 generados se suben al repo: el juego
// no llama nunca a ElevenLabs, así la clave no sale de tu ordenador.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, 'public', 'audio');

// Efectos: duración corta, prompt muy concreto. prompt_influence alto = más fiel al texto.
const SFX = {
  flipper: { text: 'Pinball machine flipper solenoid, short sharp mechanical clack', duration: 0.5 },
  bumper: { text: 'Electronic pinball pop bumper hit, bright punchy zap with a metallic ding, arcade', duration: 0.5 },
  slingshot: { text: 'Pinball slingshot kicker, quick rubber snap thwack', duration: 0.5 },
  launch: { text: 'Pinball plunger spring release, ball launched with a fast whoosh', duration: 1 },
  gate: { text: 'Small light metal flap gate click, pinball', duration: 0.5 },
  drain: { text: 'Arcade ball lost sound, short descending sad synth tones', duration: 1.2 },
  gift: { text: 'Magical golden bonus chime, sparkling arcade coin power-up sound', duration: 1.2 },
  'gift-lost': { text: 'Soft short arcade whoosh down, bonus lost', duration: 0.8 },
  out: { text: 'Electronic power down sound, arcade machine shutting off', duration: 1.5 },
  beep: { text: 'Single short arcade countdown beep, clean synth', duration: 0.5 },
  tick: { text: 'Short tense clock tick, electronic', duration: 0.5 },
  win: { text: 'Triumphant arcade victory fanfare, short bright synth jingle with sparkles', duration: 3 },
  lose: { text: 'Arcade game over jingle, short descending synth melody, disappointed', duration: 3 },
  draw: { text: 'Neutral arcade round end jingle, short synth chord', duration: 2 },
  rollover: { text: 'Pinball rollover lane switch, short bright electronic blip', duration: 0.5 },
  drop: { text: 'Pinball drop target hit, solid plastic thunk dropping down', duration: 0.5 },
  ramp: { text: 'Pinball ball rolling fast up a plastic ramp, rising whoosh with rattle', duration: 1.2 },
  jackpot: { text: 'Huge arcade pinball jackpot fanfare, exciting synth hit with bells and sparkles', duration: 2.5 },
  'jackpot-lit': { text: 'Arcade bonus ready alert, quick rising synth arpeggio', duration: 1 },
  monster: { text: 'Cartoon monster gulping and chomping, playful funny munch', duration: 1 },
  mult: { text: 'Arcade level up sound, bright ascending synth power-up', duration: 1 },
};

// Música: instrumental, en bucle.
const MUSIC = {
  'music-menu': {
    prompt:
      'Chill retro synthwave menu loop for an arcade pinball game, warm pads, soft arpeggios, 100 bpm, instrumental, seamless loop',
    ms: 60_000,
  },
  'music-match': {
    prompt:
      'High energy arcade pinball battle music, fast electronic synthwave with driving drums and bright lead synths, 150 bpm, intense and fun, instrumental, seamless loop',
    ms: 120_000,
  },
};

try {
  process.loadEnvFile(join(root, '.env'));
} catch {}
const KEY = process.env.ELEVENLABS_API_KEY;
if (!KEY) {
  console.error('Falta ELEVENLABS_API_KEY en el archivo .env');
  process.exit(1);
}

const args = process.argv.slice(2);
const force = args.includes('--force');
const only = args.filter((a) => !a.startsWith('--'));
const wanted = (name) => (only.length ? only.includes(name) : true);
const skip = (name) => !force && !only.length && existsSync(join(OUT, `${name}.mp3`));

async function call(path, body) {
  const res = await fetch(`https://api.elevenlabs.io${path}`, {
    method: 'POST',
    headers: { 'xi-api-key': KEY, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return Buffer.from(await res.arrayBuffer());
}

mkdirSync(OUT, { recursive: true });
let failed = 0;
const jobs = [
  ...Object.entries(SFX).map(([name, s]) => [
    name,
    () =>
      call('/v1/sound-generation?output_format=mp3_44100_128', {
        text: s.text,
        duration_seconds: s.duration,
        prompt_influence: 0.6,
      }),
  ]),
  ...Object.entries(MUSIC).map(([name, m]) => [
    name,
    () =>
      call('/v1/music?output_format=mp3_44100_128', {
        prompt: m.prompt,
        music_length_ms: m.ms,
        model_id: 'music_v1',
        force_instrumental: true,
      }),
  ]),
];

for (const [name, run] of jobs) {
  if (!wanted(name) || skip(name)) continue;
  process.stdout.write(`${name}… `);
  try {
    const audio = await run();
    writeFileSync(join(OUT, `${name}.mp3`), audio);
    console.log(`ok (${(audio.length / 1024).toFixed(0)} KB)`);
  } catch (e) {
    failed++;
    console.log(`FALLO: ${e.message}`);
  }
}
console.log(failed ? `\n${failed} fallo(s)` : '\nListo: public/audio/');
process.exit(failed ? 1 : 0);
