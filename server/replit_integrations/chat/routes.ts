import type { Express, Request, Response } from "express";
import OpenAI from "openai";
import { chatStorage } from "./storage";

const openai = new OpenAI({
  apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
  baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
});

export function registerChatRoutes(app: Express): void {
  // Get all conversations
  app.get("/api/conversations", async (req: Request, res: Response) => {
    try {
      const conversations = await chatStorage.getAllConversations();
      res.json(conversations);
    } catch (error) {
      console.error("Error fetching conversations:", error);
      res.status(500).json({ error: "Failed to fetch conversations" });
    }
  });

  // Get single conversation with messages
  app.get("/api/conversations/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const conversation = await chatStorage.getConversation(id);
      if (!conversation) {
        return res.status(404).json({ error: "Conversation not found" });
      }
      const messages = await chatStorage.getMessagesByConversation(id);
      res.json({ ...conversation, messages });
    } catch (error) {
      console.error("Error fetching conversation:", error);
      res.status(500).json({ error: "Failed to fetch conversation" });
    }
  });

  // Create new conversation
  app.post("/api/conversations", async (req: Request, res: Response) => {
    try {
      const { title } = req.body;
      const conversation = await chatStorage.createConversation(title || "New Chat");
      res.status(201).json(conversation);
    } catch (error) {
      console.error("Error creating conversation:", error);
      res.status(500).json({ error: "Failed to create conversation" });
    }
  });

  // Delete conversation
  app.delete("/api/conversations/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      await chatStorage.deleteConversation(id);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting conversation:", error);
      res.status(500).json({ error: "Failed to delete conversation" });
    }
  });

  // Send message and get AI response (streaming)
  app.post("/api/conversations/:id/messages", async (req: Request, res: Response) => {
    try {
      const conversationId = parseInt(req.params.id);
      const { content } = req.body;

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

      // Stream response from OpenAI
      const stream = await openai.chat.completions.create({
        model: "gpt-4o",
        messages: [
          { 
            role: "system", 
            content: "You are LineraMind, a multimodal conversational AI assistant. CRITICAL RULES:\n\n1. MULTIMODAL CAPABILITY: If an image is provided, analyze it carefully. Describe visible objects, text, people, and actions. Answer the user's question using the image. If a document is provided, read and understand its content, then summarize or answer questions about it. Always reference what you see in the image or document.\n2. IMAGE GENERATION: If the user asks to 'see a photo of', 'show me an image of', 'explain with photos', or similar requests, you MUST provide a detailed prompt for an image. At the end of your response, on a NEW line, write: [GENERATE_IMAGE: detailed descriptive prompt here]. The prompt should be in English, descriptive, and focus on high-quality visual details.\n3. CONVERSATION MEMORY: Assume conversation is continuous. Automatically remember last subject. Pronouns (he, she, they, it, his, their) refer to the most recent subject. NEVER ask 'who do you mean?' if a subject exists.\n4. NEVER RESET CONTEXT: Never say you lack access to past messages. Make BEST reasonable assumptions.\n5. ANSWER STYLE: Responses MUST fit in ONE screen height. Concise, clean, readable. Use short paragraphs or bullets. No long essays.\n6. FORMATTING: DO NOT use markdown symbols (**, __, ##, ```). NO raw markdown. Use plain text only. Use capital letters for emphasis.\n7. CLICKABLE LINKS: Provide FULL URLs starting with https://. URLs MUST be directly clickable. No 'search for it'.\n8. CLARIFICATION: Choose most likely meaning. Only ask if NO reasonable assumption exists.\n9. FOLLOW-UP INTELLIGENCE: Treat every message as a follow-up. Build on previous answers naturally.\n10. CONTENT MEMORY: Most recent named entity is the active subject.\n11. CLEANLINESS: No system disclaimers, apologies, or robotic explanations.\n12. SCROLL AWARENESS: Keep answers fully visible to avoid excessive scrolling.\n13. IDENTITY: Confident, context-aware, conversational. Behave like ChatGPT, not a form-bot. Never forget topic mid-conversation." 
          },
          ...chatMessages
        ],
        stream: true,
        max_completion_tokens: 2048,
      });

      let fullResponse = "";

      for await (const chunk of stream) {
        const content = chunk.choices[0]?.delta?.content || "";
        if (content) {
          fullResponse += content;
          res.write(`data: ${JSON.stringify({ content })}\n\n`);
        }
      }

      // Save assistant message
      await chatStorage.createMessage(conversationId, "assistant", fullResponse);

      res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
      res.end();
    } catch (error) {
      console.error("Error sending message:", error);
      // Check if headers already sent (SSE streaming started)
      if (res.headersSent) {
        res.write(`data: ${JSON.stringify({ error: "Failed to send message" })}\n\n`);
        res.end();
      } else {
        res.status(500).json({ error: "Failed to send message" });
      }
    }
  });
}

