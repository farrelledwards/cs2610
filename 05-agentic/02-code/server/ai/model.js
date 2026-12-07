import { ChatAnthropic } from "@langchain/anthropic";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";

// Pick the model from MODEL_PROVIDER, or from whichever API key is set
export function makeModel() {
  const provider =
    process.env.MODEL_PROVIDER ||
    (process.env.GOOGLE_API_KEY ? "gemini" : "anthropic");

  if (provider === "gemini") {
    return new ChatGoogleGenerativeAI({
      model: process.env.GEMINI_MODEL || "gemini-3.5-flash",
    });
  }
  return new ChatAnthropic({ model: "claude-sonnet-5-5" });
}
