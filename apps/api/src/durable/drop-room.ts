/**
 * Cloudflare Durable Object for the 9 PM Drop page:
 * maintains live WebSocket connections for countdown sync and real-time vote tickers.
 */
export class DropRoom {
  private readonly sockets = new Set<WebSocket>();

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("upgrade")?.toLowerCase() === "websocket") {
      const pair = new WebSocketPair();
      const client = pair[0];
      const server = pair[1];
      server.accept();
      this.sockets.add(server);
      server.addEventListener("close", () => this.sockets.delete(server));
      server.addEventListener("error", () => this.sockets.delete(server));
      server.send(JSON.stringify({ type: "connected", serverTime: Date.now() }));
      return new Response(null, { status: 101, webSocket: client });
    }

    if (request.method === "POST") {
      const payload = await request.text();
      for (const ws of this.sockets) {
        try {
          ws.send(payload);
        } catch {
          this.sockets.delete(ws);
        }
      }
      return new Response(JSON.stringify({ ok: true, listeners: this.sockets.size }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ listeners: this.sockets.size }), {
      headers: { "Content-Type": "application/json" },
    });
  }
}
