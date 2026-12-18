import type { Express, Request, Response } from "express";
import { createServer, type Server } from "http";
import { Server as SocketIOServer } from "socket.io";
import { setupSocketHandlers } from "./socketHandlers";
import { getLanUrl, getPort } from "./network";
import { checkMusic } from "./music";
import { bankSummary } from "./songBank";

export async function registerRoutes(app: Express): Promise<Server> {
  // Status: lampan för låtklippen, låtbankens teman och adresser. Mac-appen väntar på ok:true.
  // Kontrollen hos Apple cachas i 60 s så att sidan kan fråga ofta.
  let musicCache: { at: number; value: { ok: boolean; message: string } } | null = null;

  app.get('/api/status', async (req: Request, res: Response) => {
    const base = {
      ok: true,
      port: getPort(),
      lanUrl: getLanUrl(),
      publicUrl: process.env.PUBLIC_URL || null,
    };
    if (req.query.quick === '1') return res.json(base);

    if (req.query.refresh === '1' || !musicCache || Date.now() - musicCache.at > 60_000) {
      musicCache = { at: Date.now(), value: await checkMusic() };
    }
    res.json({ ...base, music: musicCache.value, themes: bankSummary() });
  });

  // Vanlig HTTP: spelet körs på hemmanätet
  const httpServer = createServer(app);

  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: process.env.NODE_ENV === "production"
        ? false
        : ["http://localhost:3000", "http://127.0.0.1:3000", "http://localhost:5173"],
      credentials: true
    },
    // Längre tidsgränser så att mobiler som somnar en stund inte kastas ut
    pingTimeout: 60000,
    pingInterval: 25000,
    connectTimeout: 45000,
    transports: ['websocket', 'polling']
  });

  setupSocketHandlers(io);

  return httpServer;
}
