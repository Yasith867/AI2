import type { VercelRequest, VercelResponse } from "@vercel/node";
import OpenAI from "openai";
import { z } from "zod";

const openai = new OpenAI({
  apiKey:
    process.env.AI_INTEGRATIONS_OPENAI_API_KEY || process.env.OPENAI_API_KEY,
  baseURL:
    process.env.AI_INTEGRATIONS_OPENAI_BASE_URL || process.env.OPENAI_BASE_URL,
});

const BodySchema = z.object({
  prompt: z.string().min(1),
  size: z.enum(["1024x1024", "512x512", "256x256"]).optional(),
});

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  try {
    const { prompt, size = "1024x1024" } = BodySchema.parse(req.body ?? {});

    const response = await openai.images.generate({
      model: process.env.AI_INTEGRATIONS_IMAGE_MODEL || "gpt-image-1",
      prompt,
      n: 1,
      size,
    });

    const imageData = response.data?.[0];
    if (!imageData) {
      return res.status(500).json({ error: "No image data returned" });
    }

    return res.status(200).json({
      url: imageData.url,
      b64_json: imageData.b64_json,
    });
  } catch (error: any) {
    if (error?.name === "ZodError") {
      return res
        .status(400)
        .json({ message: "Invalid request body", issues: error.issues });
    }

    console.error("Error generating image:", error);
    return res.status(500).json({ error: "Failed to generate image" });
  }
}
