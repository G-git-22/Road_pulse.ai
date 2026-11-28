import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import express from 'express';
import cors from 'cors';
import { config } from './config.ts';
import { RoadPulseDB } from './db/database.ts';
import { WSHub } from './ws/wsHub.ts';
import { RoadPulsePipeline } from './pipeline.ts';
import { createApiRouter } from './routes/api.ts';

export function createAppServer(dbPath = config.sqlitePath) {
  const app = express();
  app.use(cors({ origin: config.corsOrigin, credentials: true }));
  app.use(express.json({ limit: '1mb' }));

  const server = http.createServer(app);
  const wsHub = new WSHub(server);
  const db = new RoadPulseDB(dbPath);
  const pipeline = new RoadPulsePipeline(db, wsHub);

  app.use('/api', createApiRouter(pipeline));

  // Serve built React frontend in production / single-container cloud deployments
  const frontendDist = path.resolve(process.cwd(), '../frontend/dist');
  if (fs.existsSync(frontendDist)) {
    app.use(express.static(frontendDist));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(frontendDist, 'index.html'));
    });
  }

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    res.status(500).json({ error: msg });
  });

  return { app, server, db, wsHub, pipeline };
}

const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const { server, pipeline } = createAppServer();
  server.listen(config.port, () => {
    console.log(`[ROADPULSE AI] Backend listening on http://localhost:${config.port}`);
    console.log(`[ROADPULSE AI] WebSocket endpoint ready at ws://localhost:${config.port}/ws`);
    console.log(`[ROADPULSE AI] Initial data source mode: ${pipeline.getMode().toUpperCase()}`);
  });
}
