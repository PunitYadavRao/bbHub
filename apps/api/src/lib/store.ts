import Redis from "ioredis";

export type HotStore = {
  incrWindow(key: string, windowSec: number): Promise<number>;
  zaddHot(scopeKey: string, score: number, postId: string): Promise<void>;
  zrevrangeHot(scopeKey: string, limit: number): Promise<string[]>;
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSec?: number): Promise<void>;
};

class MemoryHotStore implements HotStore {
  private readonly windows = new Map<string, number[]>();
  private readonly kv = new Map<string, { value: string; expiresAt: number | null }>();
  private readonly zsets = new Map<string, Map<string, number>>();

  async incrWindow(key: string, windowSec: number): Promise<number> {
    const now = Date.now();
    const cutoff = now - windowSec * 1000;
    const prev = this.windows.get(key) ?? [];
    const active = prev.filter((ts) => ts > cutoff);
    active.push(now);
    this.windows.set(key, active);
    return active.length;
  }

  async zaddHot(scopeKey: string, score: number, postId: string): Promise<void> {
    let set = this.zsets.get(scopeKey);
    if (!set) {
      set = new Map();
      this.zsets.set(scopeKey, set);
    }
    set.set(postId, score);
    if (set.size > 1000) {
      const sorted = [...set.entries()].sort((a, b) => b[1] - a[1]).slice(0, 1000);
      this.zsets.set(scopeKey, new Map(sorted));
    }
  }

  async zrevrangeHot(scopeKey: string, limit: number): Promise<string[]> {
    const set = this.zsets.get(scopeKey);
    if (!set) return [];
    return [...set.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([id]) => id);
  }

  async get(key: string): Promise<string | null> {
    const row = this.kv.get(key);
    if (!row) return null;
    if (row.expiresAt !== null && row.expiresAt <= Date.now()) {
      this.kv.delete(key);
      return null;
    }
    return row.value;
  }

  async set(key: string, value: string, ttlSec?: number): Promise<void> {
    this.kv.set(key, {
      value,
      expiresAt: ttlSec ? Date.now() + ttlSec * 1000 : null,
    });
  }
}

class IoRedisHotStore implements HotStore {
  private readonly fallback = new MemoryHotStore();

  constructor(private readonly client: Redis) {}

  private async run<T>(fn: () => Promise<T>, fallbackFn: () => Promise<T>): Promise<T> {
    try {
      if (this.client.status === "wait") {
        await this.client.connect();
      }
      if (this.client.status !== "ready") {
        return await fallbackFn();
      }
      return await fn();
    } catch {
      return await fallbackFn();
    }
  }

  async incrWindow(key: string, windowSec: number): Promise<number> {
    return this.run(
      async () => {
        const now = Date.now();
        const cutoff = now - windowSec * 1000;
        const member = `${now}-${Math.random().toString(36).slice(2, 10)}`;
        const swKey = `sw:${key}`;
        const pipeline = this.client.pipeline();
        pipeline.zremrangebyscore(swKey, 0, cutoff);
        pipeline.zadd(swKey, now, member);
        pipeline.zcard(swKey);
        pipeline.expire(swKey, windowSec + 10);
        const results = await pipeline.exec();
        const cardResult = results?.[2]?.[1];
        return typeof cardResult === "number" ? cardResult : 1;
      },
      () => this.fallback.incrWindow(key, windowSec),
    );
  }

  async zaddHot(scopeKey: string, score: number, postId: string): Promise<void> {
    await this.run(
      async () => {
        await this.client.zadd(scopeKey, score, postId);
        await this.client.zremrangebyrank(scopeKey, 0, -1001);
      },
      () => this.fallback.zaddHot(scopeKey, score, postId),
    );
  }

  async zrevrangeHot(scopeKey: string, limit: number): Promise<string[]> {
    return this.run(
      () => this.client.zrevrange(scopeKey, 0, limit - 1),
      () => this.fallback.zrevrangeHot(scopeKey, limit),
    );
  }

  async get(key: string): Promise<string | null> {
    return this.run(
      () => this.client.get(key),
      () => this.fallback.get(key),
    );
  }

  async set(key: string, value: string, ttlSec?: number): Promise<void> {
    await this.run(
      async () => {
        if (ttlSec) {
          await this.client.set(key, value, "EX", ttlSec);
        } else {
          await this.client.set(key, value);
        }
      },
      () => this.fallback.set(key, value, ttlSec),
    );
  }
}

class UpstashRestHotStore implements HotStore {
  constructor(
    private readonly url: string,
    private readonly token: string,
  ) {}

  private async cmd<T>(args: (string | number)[]): Promise<T> {
    const res = await fetch(this.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args),
    });
    if (!res.ok) throw new Error(`Upstash REST error: ${res.status}`);
    const data = (await res.json()) as { result: T };
    return data.result;
  }

  async incrWindow(key: string, windowSec: number): Promise<number> {
    const now = Date.now();
    const cutoff = now - windowSec * 1000;
    const member = `${now}-${Math.random().toString(36).slice(2, 10)}`;
    const swKey = `sw:${key}`;
    await this.cmd(["ZREMRANGEBYSCORE", swKey, 0, cutoff]);
    await this.cmd(["ZADD", swKey, now, member]);
    const count = await this.cmd<number>(["ZCARD", swKey]);
    await this.cmd(["EXPIRE", swKey, windowSec + 10]);
    return count;
  }

  async zaddHot(scopeKey: string, score: number, postId: string): Promise<void> {
    await this.cmd(["ZADD", scopeKey, score, postId]);
    await this.cmd(["ZREMRANGEBYRANK", scopeKey, 0, -1001]);
  }

  async zrevrangeHot(scopeKey: string, limit: number): Promise<string[]> {
    return this.cmd<string[]>(["ZREVRANGE", scopeKey, 0, limit - 1]);
  }

  async get(key: string): Promise<string | null> {
    return this.cmd<string | null>(["GET", key]);
  }

  async set(key: string, value: string, ttlSec?: number): Promise<void> {
    if (ttlSec) {
      await this.cmd(["SET", key, value, "EX", ttlSec]);
    } else {
      await this.cmd(["SET", key, value]);
    }
  }
}

let cachedStore: HotStore | null = null;

export function getHotStore(env?: {
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
  REDIS_URL?: string;
}): HotStore {
  if (cachedStore) return cachedStore;

  const upstashUrl = env?.UPSTASH_REDIS_REST_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const upstashToken = env?.UPSTASH_REDIS_REST_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  if (upstashUrl && upstashToken) {
    cachedStore = new UpstashRestHotStore(upstashUrl, upstashToken);
    return cachedStore;
  }

  const redisUrl = env?.REDIS_URL ?? process.env.REDIS_URL;
  if (redisUrl && !process.env.VITEST) {
    const client = new Redis(redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    });
    client.on("error", () => {});
    cachedStore = new IoRedisHotStore(client);
    return cachedStore;
  }

  cachedStore = new MemoryHotStore();
  return cachedStore;
}
