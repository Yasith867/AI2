import type { VercelRequest, VercelResponse } from "@vercel/node";

import { storage } from "../../server/storage.js";

function getFirst(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ message: "Method Not Allowed" });
  }

  try {
    const idRaw = getFirst(req.query.id as any);
    const id = Number.parseInt(idRaw ?? "", 10);

    if (!Number.isFinite(id)) {
      return res.status(400).json({ message: "Invalid id" });
    }

    const entry = await storage.getEntry(id);

    if (!entry) {
      return res.status(404).json({ message: "Entry not found on chain" });
    }

    return res.status(200).json(entry);
  } catch (error) {
    console.error("Verification error:", error);
    return res.status(500).json({ message: "Verification failed" });
  }
}
