import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type { WSEventType, WSMessage } from '../../../shared/contracts.ts';

export class WSHub {
  private wss: WebSocketServer;
  private seq = 0;
  private heartbeatTimer: NodeJS.Timeout | null = null;

  constructor(server: HttpServer) {
    this.wss = new WebSocketServer({ server, path: '/ws' });
    this.wss.on('connection', (ws) => {
      (ws as WebSocket & { isAlive?: boolean }).isAlive = true;
      ws.on('pong', () => {
        (ws as WebSocket & { isAlive?: boolean }).isAlive = true;
      });
    });

    this.heartbeatTimer = setInterval(() => {
      for (const client of this.wss.clients) {
        const c = client as WebSocket & { isAlive?: boolean };
        if (c.isAlive === false) {
          c.terminate();
          continue;
        }
        c.isAlive = false;
        c.ping();
      }
    }, 15_000);
  }

  public broadcast<T>(type: WSEventType, payload: T): void {
    this.seq += 1;
    const msg: WSMessage<T> = {
      seq: this.seq,
      type,
      timestamp_utc: new Date().toISOString(),
      payload,
    };
    const raw = JSON.stringify(msg);
    for (const client of this.wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(raw);
      }
    }
  }

  public close(): void {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.wss.close();
  }
}
