import type { VercelRequest, VercelResponse } from "@vercel/node";
import { z } from "zod";

import { chatStorage } from "../../server/replit_integrations/chat/storage.js";

const CreateConversationSchema = z.object({
  title: z.string().optional(),
});

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (req.method === "GET") {
      const conversations = await chatStorage.getAllConversations();
      return res.status(200).json(conversations);
    }

    if (req.method === "POST") {
      const { title } = CreateConversationSchema.parse(req.body ?? {});
      const conversation = await chatStorage.createConversation(title || "New Chat");
      return res.status(201).json(conversation);
    }

    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method Not Allowed" });
  } catch (error: any) {
    if (error?.name === "ZodError") {
      return res
        .status(400)
        .json({ message: "Invalid request body", issues: error.issues });
    }

    console.error("Error in /api/conversations:", error);
    return res.status(500).json({ error: "Failed to process request" });
  }
}
