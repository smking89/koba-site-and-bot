// Sound: background music and effects (taps, the wheel, wins, matches, messages, check-ins).
// Every sound is original, made by scripts/make-sounds.py (no samples, free to use).
// Respects the phone's silent switch, mixes with the player's own music, and stops when the app is in the background.
import { AppState } from "react-native";
import * as SecureStore from "expo-secure-store";
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";

const SOURCES = {
  tap: require("../../assets/sounds/tap.mp3"),
  tick: require("../../assets/sounds/tick.mp3"),
  spin: require("../../assets/sounds/spin.mp3"),
  win: require("../../assets/sounds/win.mp3"),
  "big-win": require("../../assets/sounds/big-win.mp3"),
  lose: require("../../assets/sounds/lose.mp3"),
  claim: require("../../assets/sounds/claim.mp3"),
  match: require("../../assets/sounds/match.mp3"),
  message: require("../../assets/sounds/message.mp3"),
  streak: require("../../assets/sounds/streak.mp3"),
};
export type SoundName = keyof typeof SOURCES;
const VOLUME: Partial<Record<SoundName, number>> = { tap: 0.35, tick: 0.5, message: 0.6 };
const MUSIC = require("../../assets/sounds/music.mp3");
const MUSIC_VOLUME = 0.22;
const KEY = "koba.sound";

type Prefs = { music: boolean; effects: boolean };
let prefs: Prefs = { music: true, effects: true };
const players: Partial<Record<SoundName, AudioPlayer>> = {};
let music: AudioPlayer | null = null;
let ready: Promise<void> | null = null;
const listeners = new Set<(p: Prefs) => void>();

function startMusic() {
  try {
    if (!music) {
      music = createAudioPlayer(MUSIC);
      music.loop = true;
      music.volume = MUSIC_VOLUME;
    }
    music.play();
  } catch {
    // No audio on this device: the app works the same without it.
  }
}
const stopMusic = () => {
  try { music?.pause(); } catch { /* nothing playing */ }
};

/** Loads the player's choices and starts the music (once). Safe to call many times. */
export function initSound() {
  ready ??= (async () => {
    try {
      await setAudioModeAsync({ playsInSilentMode: false, interruptionMode: "mixWithOthers", shouldPlayInBackground: false });
    } catch { /* web and older devices */ }
    try {
      const saved = await SecureStore.getItemAsync(KEY);
      if (saved) prefs = { ...prefs, ...JSON.parse(saved) };
    } catch { /* first run */ }
    if (prefs.music) startMusic();
    AppState.addEventListener("change", (state) => {
      if (state === "active" && prefs.music) startMusic();
      else if (state !== "active") stopMusic();
    });
  })();
  return ready;
}

/** Plays one effect (if effects are on). */
export function play(name: SoundName) {
  // Browsers only allow sound after the first tap, so the music starts then if it couldn't before.
  if (prefs.music && music && !music.playing) startMusic();
  else if (prefs.music && !music) startMusic();
  if (!prefs.effects) return;
  try {
    let p = players[name];
    if (!p) {
      p = createAudioPlayer(SOURCES[name]);
      p.volume = VOLUME[name] ?? 0.8;
      players[name] = p;
    }
    p.seekTo(0);
    p.play();
  } catch { /* no audio */ }
}

export const soundPrefs = () => prefs;
export function onSoundPrefs(fn: (p: Prefs) => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
export async function setSoundPrefs(next: Partial<Prefs>) {
  prefs = { ...prefs, ...next };
  if (next.music === true) startMusic();
  if (next.music === false) stopMusic();
  listeners.forEach((fn) => fn(prefs));
  try { await SecureStore.setItemAsync(KEY, JSON.stringify(prefs)); } catch { /* not saved */ }
}
