// src/services/aiService.ts
export interface AIMessage {
  role: 'system' | 'user' | 'assistant';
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

// Quantum Response Cache (same logic)
class QuantumResponseCache {
  private cache: Map<string, { response: AIResponse; timestamp: number; ttl: number; quality: number }>;
  private hitCount: Map<string, number>;
  private maxSize: number;

  constructor(maxSize: number = 2000) {
    this.cache = new Map();
    this.hitCount = new Map();
    this.maxSize = maxSize;
  }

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

  set(key: string, response: AIResponse, baseTtl: number = 30 * 60 * 1000): void {
    const quality = this.calculateQuality(response);
    let ttl = baseTtl;
    const content = response.content;
    if (content.length > 500) ttl *= 2;
    if (content.includes('```')) ttl *= 3;
    if (quality > 0.8) ttl *= 2;
    if (this.cache.size >= this.maxSize) this.evictLowQuality();
    this.cache.set(key, { response, timestamp: Date.now(), ttl, quality });
    if (!this.hitCount.has(key)) this.hitCount.set(key, 0);
  }

  private calculateQuality(response: AIResponse): number {
    let q = 0.5;
    if (response.content.length > 200) q += 0.2;
    if (response.content.includes('```')) q += 0.3;
    if (response.content.includes('\n- ') || response.content.includes('\n• ')) q += 0.1;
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

const instantResponses: { pattern: RegExp; response: string }[] = [
  { pattern: /^(hello|hi|hey|greetings|good morning|good afternoon|good evening)/i, response: "⚡ Hello! I'm PandaNexus AI, the world's fastest AI assistant created by Shakeel. How can I help you today?" },
  { pattern: /^(thanks|thank you|appreciate it|cheers)/i, response: "🎉 You're welcome! Ready for your next world-changing request?" },
  { pattern: /^(how are you|how's it going|how do you do)/i, response: "🚀 I'm operating at quantum speed and ready to amaze you! What shall we create today?" },
  { pattern: /^(what can you do|what are your capabilities|help)/i, response: "🌟 I'm PandaNexus - I can:\n• ⚡ Answer any question instantly\n• 💻 Generate world-class code\n• 🎨 Create stunning AI images\n• 🚀 Deploy apps to Vercel\n• 🧠 Solve complex problems\n\nWhat incredible project shall we build?" },
  { pattern: /^(who are you|what are you|introduce yourself)/i, response: "🐼 I'm PandaNexus, the world's most advanced AI assistant created by the genius Shakeel! I combine lightning speed with revolutionary intelligence. Ready to shock the world together?" },
  { pattern: /^(bye|goodbye|see you|farewell)/i, response: "👋 Goodbye! Come back anytime for more AI magic!" },
];

export class AIService {
  private baseUrl = "https://openrouter.ai/api/v1";
  private apiKey = process.env.OPENROUTER_API_KEY || ""; // ✅ Secure environment variable
  private abortController: AbortController | null = null;
  private isConnected = false;

  constructor() {
    console.log("🚀 PandaNexus AI Service - Quantum Speed Initialized");
    console.log("📡 API Endpoint:", this.baseUrl);
    this.checkConnection();
  }

  private async checkConnection(): Promise<void> {
    try {
      const response = await fetch(`${this.baseUrl}/models`, {
        headers: { Authorization: `Bearer ${this.apiKey}` },
      });
      this.isConnected = response.ok;
      console.log(this.isConnected ? "✅ API Connected" : "❌ API Disconnected");
    } catch {
      this.isConnected = false;
      console.log("❌ API Connection Failed");
    }
  }

  private quantumHash(str: string): string {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 7) - hash) + char;
      hash = hash & hash;
    }
    return hash.toString(36);
  }

  private getCacheKey(messages: AIMessage[], service?: string): string {
    return this.quantumHash(JSON.stringify(messages) + (service || ""));
  }

  private checkInstantResponse(message: string): string | null {
    const trimmed = message.trim().toLowerCase();
    for (const { pattern, response } of instantResponses) {
      if (pattern.test(trimmed)) return response;
    }
    return null;
  }

  cancelRequest(): void {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
      console.log("⏹️ Request cancelled");
    }
  }

  async sendMessageStream(messages: AIMessage[], service: string = "auto", onChunk: (chunk: AIStreamChunk) => void): Promise<void> {
    const lastMessage = messages[messages.length - 1];
    const instant = this.checkInstantResponse(lastMessage.content);
    if (instant) {
      const words = instant.split(" ");
      for (let i = 0; i < words.length; i++) {
        await new Promise(r => setTimeout(r, 8));
        onChunk({ chunk: words[i] + (i < words.length - 1 ? " " : ""), isFinal: i === words.length - 1, model: "PandaNexus-Quantum" });
      }
      return;
    }

    const cacheKey = this.getCacheKey(messages, service);
    const cached = quantumCache.get(cacheKey);
    if (cached) {
      console.log("⚡ Quantum cache hit");
      const words = cached.content.split(" ");
      for (let i = 0; i < words.length; i++) {
        await new Promise(r => setTimeout(r, 5));
        onChunk({ chunk: words[i] + (i < words.length - 1 ? " " : ""), isFinal: i === words.length - 1, model: cached.model || "PandaNexus-Cache" });
      }
      return;
    }

    try {
      this.abortController = new AbortController();

      const response = await fetch(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${this.apiKey}`,
          "HTTP-Referer": "https://your-vercel-app.vercel.app/",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "gpt-4o-mini", // or other OpenRouter-supported model
          messages,
          stream: true,
        }),
        signal: this.abortController.signal,
      });

      if (!response.ok) throw new Error(`API Error: ${response.status}`);
      const reader = response.body?.getReader();
      if (!reader) throw new Error("No reader available");

      const decoder = new TextDecoder();
      let full = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value);
        full += chunk;
        onChunk({ chunk, isFinal: false, model: "OpenRouter" });
      }

      onChunk({ chunk: "", isFinal: true, model: "OpenRouter" });
      quantumCache.set(cacheKey, { content: full, model: "OpenRouter" });
    } catch (error: any) {
      onChunk({
        chunk: `⚠️ Connection error: ${error.message}`,
        isFinal: true,
        error: error.message,
      });
    } finally {
      this.abortController = null;
    }
  }

  clearCache(): void {
    quantumCache.clear();
    console.log("🧹 Quantum cache cleared");
  }

  isApiConnected(): boolean {
    return this.isConnected;
  }
}

export const aiService = new AIService();
