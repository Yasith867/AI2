import type { VercelRequest, VercelResponse } from "@vercel/node";
import OpenAI from "openai";
import { z } from "zod";

import { chatStorage } from "../../../server/replit_integrations/chat/storage.js";

// OpenAI client
const openai = new OpenAI({
  apiKey:
    process.env.AI_INTEGRATIONS_OPENAI_API_KEY || process.env.OPENAI_API_KEY,
  baseURL:
    process.env.AI_INTEGRATIONS_OPENAI_BASE_URL || process.env.OPENAI_BASE_URL,
});

const BodySchema = z.object({
  content: z.string().min(1),
});

function getFirst(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  const idRaw = getFirst(req.query.id as any);
  const conversationId = Number.parseInt(idRaw ?? "", 10);
  if (!Number.isFinite(conversationId)) {
    return res.status(400).json({ error: "Invalid conversation id" });
  }

  try {
    const { content } = BodySchema.parse(req.body ?? {});

    // Save user message
    await chatStorage.createMessage(conversationId, "user", content);

    // Get conversation history for context
    const messages = await chatStorage.getMessagesByConversation(conversationId);
    const chatMessages = messages.map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    }));

    // Set up SSE
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");

    const systemPrompt =
      "You are LineraMind, a multimodal conversational AI assistant. CRITICAL RULES:\n\n" +
      "1. MULTIMODAL CAPABILITY: If an image is provided, analyze it carefully. Describe visible objects, text, people, and actions. Answer the user's question using the image. If a document is provided, read and understand its content, then summarize or answer questions about it. Always reference what you see in the image or document.\n" +
      "2. IMAGE GENERATION: If the user asks to 'see a photo of', 'show me an image of', 'explain with photos', or similar requests, you MUST provide a detailed prompt for an image. At the end of your response, on a NEW line, write: [GENERATE_IMAGE: detailed descriptive prompt here]. The prompt should be in English, descriptive, and focus on high-quality visual details.\n" +
      "3. CONVERSATION MEMORY: Assume conversation is continuous. Automatically remember last subject. Pronouns (he, she, they, it, his, their) refer to the most recent subject. NEVER ask 'who do you mean?' if a subject exists.\n" +
      "4. NEVER RESET CONTEXT: Never say you lack access to past messages. Make BEST reasonable assumptions.\n" +
      "5. ANSWER STYLE: Responses MUST fit in ONE screen height. Concise, clean, readable. Use short paragraphs or bullets. No long essays.\n" +
      "6. FORMATTING: DO NOT use markdown symbols (**, __, ##, ```). NO raw markdown. Use plain text only. Use capital letters for emphasis.\n" +
      "7. CLICKABLE LINKS: Provide FULL URLs starting with https://. URLs MUST be directly clickable. No 'search for it'.\n" +
      "8. CLARIFICATION: Choose most likely meaning. Only ask if NO reasonable assumption exists.\n" +
      "9. FOLLOW-UP INTELLIGENCE: Treat every message as a follow-up. Build on previous answers naturally.\n" +
      "10. CONTENT MEMORY: Most recent named entity is the active subject.\n" +
      "11. CLEANLINESS: No system disclaimers, apologies, or robotic explanations.\n" +
      "12. SCROLL AWARENESS: Keep answers fully visible to avoid excessive scrolling.\n" +
      "13. IDENTITY: Confident, context-aware, conversational. Behave like ChatGPT, not a form-bot. Never forget topic mid-conversation.";

    const model =
      process.env.AI_INTEGRATIONS_OPENAI_MODEL ||
      process.env.OPENAI_MODEL ||
      "gpt-4o";

    // Stream response from OpenAI
    const stream = await openai.chat.completions.create({
      model,
      messages: [{ role: "system", content: systemPrompt }, ...chatMessages],
      stream: true,
      max_completion_tokens: 2048,
    });

    let fullResponse = "";

    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta?.content || "";
      if (!delta) continue;

      fullResponse += delta;
      res.write(`data: ${JSON.stringify({ content: delta })}\n\n`);
    }

    // Save assistant message
    await chatStorage.createMessage(conversationId, "assistant", fullResponse);

    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
    res.end();
  } catch (error: any) {
    console.error("Error sending message:", error);

    if (error?.name === "ZodError") {
      if (res.headersSent) {
        res.write(
          `data: ${JSON.stringify({ error: "Invalid request body" })}\n\n`
        );
        return res.end();
      }
      return res
        .status(400)
        .json({ message: "Invalid request body", issues: error.issues });
    }

    // If headers already sent (SSE streaming started)
    if (res.headersSent) {
      res.write(`data: ${JSON.stringify({ error: "Failed to send message" })}\n\n`);
      return res.end();
    }

    return res.status(500).json({ error: "Failed to send message" });
  }
}
