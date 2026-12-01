// Squads: looking-for-group posts. Joining opens a chat with the poster.
import { api } from "./api";
import type { Player } from "./types";

export type Squad = { id: string; text: string; slots: number; game: string; at: number; expiresAt: number; mine: boolean; joined: boolean; interested?: number; poster: Player };

export const loadSquads = () => api<{ squads: Squad[] }>("/api/rivals/squads");
export const postSquad = (text: string, slots: number, game: string) => api<{ squads: Squad[] }>("/api/rivals/squads", { text, slots, game });
export const removeSquad = (id: string) => api<{ squads: Squad[] }>(`/api/rivals/squads/${id}/remove`, {});
export const joinSquad = (id: string) => api<{ matchId: string }>(`/api/rivals/squads/${id}/join`, {});
