// src/services/aiService.ts
export interface AIMessage {
  role: "system" | "user" | "assistant";
  content: string;
  image?: string;
}

export interface AIResponse {
  content: string;
  model: string;
  imageUrl?: string;
  error?: string;
}

export interface AIStreamChunk {
  chunk: string;
  isFinal: boolean;
  error?: string;
  model?: string;
}

/* ============================================================
   🧠 Quantum Response Cache
   ============================================================ */
class QuantumResponseCache {
  private cache = new Map<
    string,
    { response: AIResponse; timestamp: number; ttl: number; quality: number }
  >();
  private hitCount = new Map<string, number>();

  constructor(private maxSize = 2000) {}

  get(key: string): AIResponse | null {
    const item = this.cache.get(key);
    if (!item) return null;

    const adaptiveTtl = item.ttl * (1 + item.quality * 0.5);
    if (Date.now() > item.timestamp + adaptiveTtl) {
      this.cache.delete(key);
      this.hitCount.delete(key);
      return null;
    }

    const hits = (this.hitCount.get(key) || 0) + (1 + item.quality);
    this.hitCount.set(key, hits);
    return item.response;
  }

  set(key: string, response: AIResponse, baseTtl = 30 * 60 * 1000): void {
    const quality = this.calculateQuality(response);
    let ttl = baseTtl;

    if (response.content.length > 500) ttl *= 2;
    if (response.content.includes("```")) ttl *= 3;
    if (quality > 0.8) ttl *= 2;

    if (this.cache.size >= this.maxSize) this.evictLowQuality();

    this.cache.set(key, { response, timestamp: Date.now(), ttl, quality });
    if (!this.hitCount.has(key)) this.hitCount.set(key, 0);
  }

  private calculateQuality(response: AIResponse): number {
    let q = 0.5;
    if (response.content.length > 200) q += 0.2;
    if (response.content.includes("```")) q += 0.3;
    if (response.content.includes("\n- ") || response.content.includes("\n• "))
      q += 0.1;
    return Math.min(q, 1.0);
  }

  private evictLowQuality(): void {
    let lowKey: string | null = null;
    let low = Infinity;

    for (const [key, item] of this.cache.entries()) {
      if (item.quality < low) {
        low = item.quality;
        lowKey = key;
      }
    }

    if (lowKey) {
      this.cache.delete(lowKey);
      this.hitCount.delete(lowKey);
    }
  }

  clear(): void {
    this.cache.clear();
    this.hitCount.clear();
  }
}

const quantumCache = new QuantumResponseCache(2000);

/* ============================================================
   💬 Instant (pre-cached) Responses
   ============================================================ */
const instantResponses: { pattern: RegExp; response: string }[] = [
  {
    pattern: /^(hello|hi|hey|greetings|good (morning|afternoon|evening))/i,
    response:
      "⚡ Hello! I'm PandaNexus AI, the world's fastest AI assistant created by Shakeel. How can I help you today?",
  },
  {
    pattern: /^(thanks|thank you|appreciate it|cheers)/i,
    response: "🎉 You're welcome! Ready for your next world-changing request?",
  },
  {
    pattern: /^(how are you|how's it going|how do you do)/i,
    response:
      "🚀 I'm operating at quantum speed and ready to amaze you! What shall we create today?",
  },
  {
    pattern: /^(what can you do|help|capabilities)/i,
    response:
      "🌟 I'm PandaNexus - I can:\n• ⚡ Answer any question instantly\n• 💻 Generate code\n• 🎨 Create AI images\n• 🚀 Deploy apps\n• 🧠 Solve problems\n\nWhat incredible project shall we build?",
  },
  {
    pattern: /^(who are you|what are you|introduce yourself)/i,
    response:
      "🐼 I'm PandaNexus, the world's most advanced AI assistant created by the genius Shakeel! Let's shock the world together!",
  },
  {
    pattern: /^(bye|goodbye|see you|farewell)/i,
    response: "👋 Goodbye! Come back anytime for more AI magic!",
  },
];

/* ============================================================
   🚀 AI Service Class
   ============================================================ */
export class AIService {
  private baseUrl = "https://openrouter.ai/api/v1";
  private apiKey = process.env.OPENROUTER_API_KEY || "";
  private abortController: AbortController | null = null;
  private isConnected = false;

  constructor() {
    console.log("🚀 PandaNexus AI Service Initialized");
    this.checkConnection();
  }

  private async checkConnection(): Promise<void> {
    try {
      const res = await fetch(`${this.baseUrl}/models`, {
        headers: { Authorization: `Bearer ${this.apiKey}` },
      });
      this.isConnected = res.ok;
      console.log(this.isConnected ? "✅ API Connected" : "❌ API Disconnected");
    } catch {
      this.isConnected = false;
      console.log("❌ API Connection Failed");
    }
  }

  private quantumHash(str: string): string {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = (hash << 7) - hash + str.charCodeAt(i);
      hash |= 0;
    }
    return hash.toString(36);
  }

  private getCacheKey(messages: AIMessage[], service = ""): string {
    return this.quantumHash(JSON.stringify(messages) + service);
  }

  private checkInstantResponse(msg: string): string | null {
    const trimmed = msg.trim().toLowerCase();
    for (const { pattern, response } of instantResponses)
      if (pattern.test(trimmed)) return response;
    return null;
  }

  cancelRequest(): void {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
      console.log("⏹️ Request cancelled");
    }
  }

  /* ============================================================
     🧬 Main AI Stream Handler
     ============================================================ */
  async sendMessageStream(
    messages: AIMessage[],
    service = "auto",
    onChunk: (chunk: AIStreamChunk) => void
  ): Promise<void> {
    const last = messages[messages.length - 1];
    const instant = this.checkInstantResponse(last.content);

    // ⚡ Handle instant replies
    if (instant) {
      const words = instant.split(" ");
      for (let i = 0; i < words.length; i++) {
        await new Promise((r) => setTimeout(r, 8));
        onChunk({
          chunk: words[i] + (i < words.length - 1 ? " " : ""),
          isFinal: i === words.length - 1,
          model: "PandaNexus-Quantum",
        });
      }
      return;
    }

    const key = this.getCacheKey(messages, service);
    const cached = quantumCache.get(key);
    if (cached) {
      console.log("⚡ Cache hit");
      const words = cached.content.split(" ");
      for (let i = 0; i < words.length; i++) {
        await new Promise((r) => setTimeout(r, 5));
        onChunk({
          chunk: words[i] + (i < words.length - 1 ? " " : ""),
          isFinal: i === words.length - 1,
          model: cached.model || "PandaNexus-Cache",
        });
      }
      return;
    }

    /* ====================== STREAM REQUEST ====================== */
    try {
      this.abortController = new AbortController();

      const res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://your-vercel-app.vercel.app/",
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          messages,
          stream: true,
        }),
        signal: this.abortController.signal,
      });

      if (!res.ok) throw new Error(`API Error: ${res.status}`);
      const reader = res.body?.getReader();
      if (!reader) throw new Error("No response stream reader");

      const decoder = new TextDecoder();
      let buffer = "";
      let full = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n\n");

        for (const part of parts) {
          if (part.startsWith("data:")) {
            const jsonStr = part.replace(/^data:\s*/, "").trim();
            if (jsonStr === "[DONE]") continue;
            try {
              const data = JSON.parse(jsonStr);
              const delta = data.choices?.[0]?.delta?.content;
              if (delta) {
                full += delta;
                onChunk({ chunk: delta, isFinal: false, model: data.model });
              }
            } catch {
              // ignore malformed chunks
            }
          }
        }
      }

      // ✅ Stream complete
      onChunk({ chunk: "", isFinal: true, model: "OpenRouter" });
      quantumCache.set(key, { content: full, model: "OpenRouter" });
    } catch (err: any) {
      onChunk({
        chunk: `⚠️ Error: ${err.message}`,
        isFinal: true,
        error: err.message,
      });
    } finally {
      this.abortController = null;
    }
  }

  clearCache(): void {
    quantumCache.clear();
    console.log("🧹 Cache cleared");
  }

  isApiConnected(): boolean {
    return this.isConnected;
  }
}

export const aiService = new AIService();
