// Your card photo: pick from the phone, cropped square and shrunk to 512px before upload.
import * as ImagePicker from "expo-image-picker";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { api } from "./api";

export async function pickAndUploadPhoto(): Promise<{ ok: true; avatar: string } | { ok: false; error: string } | { cancelled: true }> {
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 1 });
  if (picked.canceled || !picked.assets?.[0]) return { cancelled: true };
  const small = await manipulateAsync(picked.assets[0].uri, [{ resize: { width: 512, height: 512 } }], { compress: 0.85, format: SaveFormat.JPEG, base64: true });
  if (!small.base64) return { ok: false, error: "Couldn't read that photo. Try another one." };
  const res = await api<{ avatar?: string; profile?: { avatar?: string } }>("/api/profile", { avatar: `data:image/jpeg;base64,${small.base64}` });
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, avatar: res.avatar ?? res.profile?.avatar ?? "" };
}

export type PictureSource = "discord" | "steam" | "xbox" | "playstation";
export const loadPictures = () => api<{ options: { source: PictureSource; url: string }[]; current: string }>("/api/profile/pictures");
/** Uses the picture from a connected account (KOBA saves its own copy). */
export const choosePicture = (source: PictureSource) => api<{ profile: { avatar?: string } }>("/api/profile/picture", { source });

/** Picks a square picture and returns it as a small JPEG data URL (for clan and team pictures), without uploading. */
export async function pickSquareImage(): Promise<string | null> {
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 1 });
  if (picked.canceled || !picked.assets?.[0]) return null;
  const small = await manipulateAsync(picked.assets[0].uri, [{ resize: { width: 512, height: 512 } }], { compress: 0.85, format: SaveFormat.JPEG, base64: true });
  return small.base64 ? `data:image/jpeg;base64,${small.base64}` : null;
}
