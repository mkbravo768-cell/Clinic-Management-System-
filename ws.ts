import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';

let wss: WebSocketServer | null = null;

export interface RealtimeEvent {
  type: string;
  payload?: unknown;
  ts: string;
}

export function attachWebSocketServer(server: HttpServer): void {
  wss = new WebSocketServer({ server, path: '/ws' });
  wss.on('connection', (socket) => {
    socket.send(
      JSON.stringify({
        type: 'connected',
        ts: new Date().toISOString(),
      })
    );
    socket.on('error', () => {
      // Ignore client socket disconnects
    });
  });
}

export function broadcastEvent(type: string, payload?: unknown): void {
  if (!wss) return;
  const message = JSON.stringify({
    type,
    payload,
    ts: new Date().toISOString(),
  } satisfies RealtimeEvent);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  }
}

export function getConnectedClientsCount(): number {
  if (!wss) return 0;
  let count = 0;
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) count++;
  }
  return count;
}
