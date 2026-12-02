// Sound: background music and effects (taps, the wheel, wins, matches, messages, check-ins).
// Every sound is original, made by scripts/make-sounds.py (no samples, free to use).
// Plays even with the ringer on silent (Music and Sound effects switches in Settings turn it off), mixes with the
// player's own music, and stops when the app is in the background.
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
/** The music should be playing (the player starts it as soon as its file has loaded). */
let musicWanted = false;
const warn = (what: string, err: unknown) => console.warn(`[sound] ${what}:`, err instanceof Error ? err.message : err);
const listeners = new Set<(p: Prefs) => void>();

// On Android a play() sent before the file has loaded is ignored, so the music waits for "loaded" and the effects
// are all loaded when the app starts (makePlayers), not the first time they're needed.
function startMusic() {
  musicWanted = true;
  try {
    if (!music) {
      music = createAudioPlayer(MUSIC);
      music.loop = true;
      music.volume = MUSIC_VOLUME;
      // Start once, the first time the file reports it has loaded. Not on every update: where playing is blocked
      // (a browser before the first tap) that would retry forever and freeze the page.
      let startedOnLoad = false;
      music.addListener("playbackStatusUpdate", (status) => {
        if (!startedOnLoad && status.isLoaded) {
          startedOnLoad = true;
          if (musicWanted && !status.playing) music?.play();
        }
      });
    }
    if (music.isLoaded) music.play();
  } catch (err) {
    warn("music", err);
  }
}
const stopMusic = () => {
  musicWanted = false;
  try { music?.pause(); } catch (err) { warn("pause", err); }
};
function makePlayers() {
  for (const name of Object.keys(SOURCES) as SoundName[]) {
    if (players[name]) continue;
    try {
      const p = createAudioPlayer(SOURCES[name]);
      p.volume = VOLUME[name] ?? 0.8;
      players[name] = p;
    } catch (err) {
      warn(`load ${name}`, err);
    }
  }
}

/** Loads the player's choices and starts the music (once). Safe to call many times. */
export function initSound() {
  ready ??= (async () => {
    try {
      // playsInSilentMode must be true: with false, Android mutes every sound whenever the ringer is on silent or vibrate
      // (most phones, most of the time). Players control sound with the in-app switches and the media volume.
      await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: "mixWithOthers", shouldPlayInBackground: false });
    } catch (err) { warn("audio mode", err); }
    try {
      const saved = await SecureStore.getItemAsync(KEY);
      if (saved) prefs = { ...prefs, ...JSON.parse(saved) };
    } catch { /* first run */ }
    makePlayers();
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
  if (prefs.music && (!music || !music.playing)) startMusic();
  if (!prefs.effects) return;
  try {
    if (!players[name]) makePlayers();
    const p = players[name];
    if (!p) return;
    // Back to the start (if it played before), then play.
    if (p.currentTime > 0) p.seekTo(0).catch((err) => warn(`seek ${name}`, err));
    p.play();
  } catch (err) {
    warn(`play ${name}`, err);
  }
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
