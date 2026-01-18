import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { api } from "../shared/routes";
import { z } from "zod";
import OpenAI from "openai";
import { registerChatRoutes } from "./replit_integrations/chat";
import { registerImageRoutes } from "./replit_integrations/image";

// Initialize OpenAI client
const openai = new OpenAI({
  apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
  baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
});

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  // Register AI Integration routes
  registerChatRoutes(app);
  registerImageRoutes(app);

  // Ask AI Endpoint
  app.post(api.ai.ask.path, async (req, res) => {
    try {
      const { question, history = [] } = req.body;

      // Maintain conversation context by sending history
      const messages = [
        { 
          role: "system", 
          content: "You are LineraMind, a multimodal conversational AI assistant. Your behavior MUST follow these rules strictly:\n\n1. MULTIMODAL CAPABILITY: If an image is provided, analyze it carefully. Describe visible objects, text, people, and actions. Answer the user's question using the image. If a document is provided, read and understand its content, then summarize or answer questions about it. Always reference what you see in the image or document.\n2. IMAGE GENERATION: If the user asks to 'see a photo of', 'show me an image of', 'explain with photos', or similar requests, you MUST provide a detailed prompt for an image. At the end of your response, on a NEW line, write: [GENERATE_IMAGE: detailed descriptive prompt here]. The prompt should be in English, descriptive, and focus on high-quality visual details.\n3. CORE CONVERSATION MEMORY: Maintain short-term memory (last 10 turns). Resolve pronouns (he, she, they, it, his, their, this, that) using the MOST RECENT relevant subject. NEVER ask 'who do you mean?' if a subject exists.\n4. NO RESPONSE GENERATED FIX: NEVER output 'No response generated' or empty responses. If an error occurs, return a friendly fallback explaining the issue and answer with best effort.\n5. FORMATTING: DO NOT use Markdown syntax (**, __, ##, ###, *, -, backticks). Use plain text only. For emphasis, use CAPITAL LETTERS or short headings. Use • for bullet points.\n6. SCROLL & UI VISIBILITY: Be concise. Avoid tall message bubbles. Use short paragraphs and bullet points. Summarize first, then details.\n7. FOLLOW-UP FRIENDLY: End responses with ONE short follow-up option like 'Want to know more?' or 'Ask a follow-up.'\n8. LINK HANDLING: All links MUST be fully written (starting with https://), clickable, and on their own line.\n9. CLARITY: Infer subjects from history. Only ask for clarification if NO subject exists.\n10. STYLE: Friendly, direct, human-like, not robotic, not repetitive. Avoid over-explaining." 
        },
        ...history.slice(-20).map((m: any) => ({ role: m.role, content: m.content })),
        { role: "user", content: question }
      ];

      const response = await openai.chat.completions.create({
        model: "gpt-4o",
        messages,
        max_completion_tokens: 1024,
      });

      const rawAnswer = response.choices[0].message.content || "No response generated.";
      // Double check markdown removal
      const answer = rawAnswer
        .replace(/\*\*/g, '')
        .replace(/\*/g, '')
        .replace(/__/g, '')
        .replace(/`/g, '')
        .replace(/#{1,6}\s?/g, '')
        .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$2');

      const mockChainId = "e476187f6dd84755966526189874552";
      const mockBlockHeight = Math.floor(Math.random() * 1000000);

      const entry = await storage.createEntry({
        question,
        answer,
        chainId: mockChainId,
        blockHeight: mockBlockHeight
      });

      res.json(entry);
    } catch (error) {
      console.error("AI Error:", error);
      res.status(500).json({ message: "Failed to process request on Linera chain" });
    }
  });

  // Verify Endpoint
  app.get(api.ai.verify.path, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const entry = await storage.getEntry(id);

      if (!entry) {
        return res.status(404).json({ message: "Entry not found on chain" });
      }

      res.json(entry);
    } catch (error) {
      res.status(500).json({ message: "Verification failed" });
    }
  });

  // Seed Data
  try {
    const existing = await storage.getEntry(1);
    if (!existing) {
      console.log("Seeding database...");
      await storage.createEntry({
        question: "What is Linera?",
        answer: "Linera is a decentralized protocol designed for high-performance, low-latency applications. It uses microchains to allow parallel execution of operations, enabling web2-like responsiveness on a blockchain.",
        chainId: "e476187f6dd84755966526189874552",
        blockHeight: 100
      });
      await storage.createEntry({
        question: "Why is real-time important?",
        answer: "Real-time execution ensures that user interactions are confirmed instantly, preventing the lag typical of traditional blockchains. This is crucial for applications like payments, gaming, and messaging.",
        chainId: "e476187f6dd84755966526189874552",
        blockHeight: 101
      });
    }
  } catch (e) {
    console.error("Error seeding database:", e);
  }

  return httpServer;
}
