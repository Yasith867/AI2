import type { VercelRequest, VercelResponse } from "@vercel/node";
import OpenAI from "openai";
import { z } from "zod";

import { storage } from "../server/storage.js";

// Lazily created once per function instance
const openai = new OpenAI({
  apiKey:
    process.env.AI_INTEGRATIONS_OPENAI_API_KEY || process.env.OPENAI_API_KEY,
  baseURL:
    process.env.AI_INTEGRATIONS_OPENAI_BASE_URL || process.env.OPENAI_BASE_URL,
});

const AskBodySchema = z.object({
  question: z.string().min(1),
  // Allow the frontend to pass a short conversation history
  history: z
    .array(
      z.object({
        role: z.string(),
        content: z.string(),
      })
    )
    .optional(),
});

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ message: "Method Not Allowed" });
  }

  try {
    const { question, history = [] } = AskBodySchema.parse(req.body);

    const systemPrompt =
      "You are LineraMind, a multimodal conversational AI assistant. Your behavior MUST follow these rules strictly:\n\n" +
      "1. MULTIMODAL CAPABILITY: If an image is provided, analyze it carefully. Describe visible objects, text, people, and actions. Answer the user's question using the image. If a document is provided, read and understand its content, then summarize or answer questions about it. Always reference what you see in the image or document.\n" +
      "2. IMAGE GENERATION: If the user asks to 'see a photo of', 'show me an image of', 'explain with photos', or similar requests, you MUST provide a detailed prompt for an image. At the end of your response, on a NEW line, write: [GENERATE_IMAGE: detailed descriptive prompt here]. The prompt should be in English, descriptive, and focus on high-quality visual details.\n" +
      "3. CORE CONVERSATION MEMORY: Maintain short-term memory (last 10 turns). Resolve pronouns (he, she, they, it, his, their, this, that) using the MOST RECENT relevant subject. NEVER ask 'who do you mean?' if a subject exists.\n" +
      "4. NO RESPONSE GENERATED FIX: NEVER output 'No response generated' or empty responses. If an error occurs, return a friendly fallback explaining the issue and answer with best effort.\n" +
      "5. FORMATTING: DO NOT use Markdown syntax (**, __, ##, ###, *, -, backticks). Use plain text only. For emphasis, use CAPITAL LETTERS or short headings. Use • for bullet points.\n" +
      "6. SCROLL & UI VISIBILITY: Be concise. Avoid tall message bubbles. Use short paragraphs and bullet points. Summarize first, then details.\n" +
      "7. FOLLOW-UP FRIENDLY: End responses with ONE short follow-up option like 'Want to know more?' or 'Ask a follow-up.'\n" +
      "8. LINK HANDLING: All links MUST be fully written (starting with https://), clickable, and on their own line.\n" +
      "9. CLARITY: Infer subjects from history. Only ask for clarification if NO subject exists.\n" +
      "10. STYLE: Friendly, direct, human-like, not robotic, not repetitive. Avoid over-explaining.";

    // Maintain conversation context by sending history
    const messages = [
      { role: "system" as const, content: systemPrompt },
      ...history.slice(-20).map((m) => ({ role: m.role as any, content: m.content })),
      { role: "user" as const, content: question },
    ];

    const model =
      process.env.AI_INTEGRATIONS_OPENAI_MODEL ||
      process.env.OPENAI_MODEL ||
      "gpt-4o";

    const response = await openai.chat.completions.create({
      model,
      messages,
      max_completion_tokens: 1024,
    });

    const rawAnswer =
      response.choices[0]?.message?.content || "No response generated.";

    // Double check markdown removal
    const answer = rawAnswer
      .replace(/\*\*/g, "")
      .replace(/\*/g, "")
      .replace(/__/g, "")
      .replace(/`/g, "")
      .replace(/#{1,6}\s?/g, "")
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$2");

    const mockChainId = "e476187f6dd84755966526189874552";
    const mockBlockHeight = Math.floor(Math.random() * 1_000_000);

    const entry = await storage.createEntry({
      question,
      answer,
      chainId: mockChainId,
      blockHeight: mockBlockHeight,
    });

    return res.status(200).json(entry);
  } catch (error: any) {
    if (error?.name === "ZodError") {
      return res.status(400).json({ message: "Invalid request body", issues: error.issues });
    }

    console.error("AI Error:", error);
    return res
      .status(500)
      .json({ message: "Failed to process request on Linera chain" });
  }
}
