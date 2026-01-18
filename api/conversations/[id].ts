import type { VercelRequest, VercelResponse } from "@vercel/node";

import { chatStorage } from "../../server/replit_integrations/chat/storage.js";

function getFirst(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const idRaw = getFirst(req.query.id as any);
  const id = Number.parseInt(idRaw ?? "", 10);

  if (!Number.isFinite(id)) {
    return res.status(400).json({ error: "Invalid id" });
  }

  try {
    if (req.method === "GET") {
      const conversation = await chatStorage.getConversation(id);
      if (!conversation) {
        return res.status(404).json({ error: "Conversation not found" });
      }
      const messages = await chatStorage.getMessagesByConversation(id);
      return res.status(200).json({ ...conversation, messages });
    }

    if (req.method === "DELETE") {
      await chatStorage.deleteConversation(id);
      return res.status(204).send("");
    }

    res.setHeader("Allow", "GET, DELETE");
    return res.status(405).json({ error: "Method Not Allowed" });
  } catch (error) {
    console.error("Error in /api/conversations/:id:", error);
    return res.status(500).json({ error: "Failed to process request" });
  }
}
