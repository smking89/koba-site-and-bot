import type { Metadata } from "next";
import { PublicProfile } from "@/components/PublicProfile";

export const metadata: Metadata = {
  title: "KOBA player",
  description: "A KOBA player's page: their score and where to find them.",
};

// Served for koba.games/@username; the page reads the name from the address.
export default function PlayerPage() {
  return <PublicProfile />;
}
