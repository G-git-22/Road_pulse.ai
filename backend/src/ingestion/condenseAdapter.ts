import { config } from '../config.ts';
import type { StreamStatus, TelemetryPacket } from '../../../shared/contracts.ts';

export interface CondenseTraceItem {
  event_id: string;
  vehicle_id: string;
  road_segment_id: string | null;
  status: 'ACCEPTED' | 'REJECTED';
  quality_score: number;
  timestamp_utc: string;
}

export interface CondenseConnectionInfo {
  status: StreamStatus;
  configured: boolean;
  topic: string;
  consumerGroup: string;
  bootstrapServers: string;
  lastConnectedUtc: string | null;
  lastProcessedUtc: string | null;
  lastError: string | null;
  messagesConsumed: number;
  messagesProcessed: number;
  messagesRejected: number;
  eventsTransformed: number;
  duplicateMessagesDropped: number;
  retryCount: number;
  latencyMs: number | null;
  recentTrace: CondenseTraceItem[];
}

/**
 * Mode B: Condense Live Integration Adapter.
 * Configured strictly via environment variables or authenticated /api/condense/ingest webhook.
 * Never fabricates a live Condense connection or metrics.
 */
export class CondenseAdapter {
  private status: StreamStatus = 'CONDENSE DISCONNECTED';
  private lastConnectedUtc: string | null = null;
  private lastProcessedUtc: string | null = null;
  private lastError: string | null = null;
  private messagesConsumed = 0;
  private messagesProcessed = 0;
  private messagesRejected = 0;
  private eventsTransformed = 0;
  private duplicateMessagesDropped = 0;
  private retryCount = 0;
  private latencyMs: number | null = null;
  private recentTrace: CondenseTraceItem[] = [];
  private pollTimer: NodeJS.Timeout | null = null;
  private seenMessageIds = new Set<string>();
  private onPacket: ((raw: unknown) => { accepted: boolean; qualityScore?: number }) | null = null;
  private onStatusChange: ((status: StreamStatus, info: CondenseConnectionInfo) => void) | null = null;

  public isConfigured(): boolean {
    return Boolean(config.condense.bootstrapServers && config.condense.topic);
  }

  public getInfo(): CondenseConnectionInfo {
    return {
      status: this.status,
      configured: this.isConfigured(),
      topic: config.condense.topic,
      consumerGroup: config.condense.consumerGroup,
      bootstrapServers: config.condense.bootstrapServers ? '***configured***' : 'not_configured',
      lastConnectedUtc: this.lastConnectedUtc,
      lastProcessedUtc: this.lastProcessedUtc,
      lastError: this.lastError,
      messagesConsumed: this.messagesConsumed,
      messagesProcessed: this.messagesProcessed,
      messagesRejected: this.messagesRejected,
      eventsTransformed: this.eventsTransformed,
      duplicateMessagesDropped: this.duplicateMessagesDropped,
      retryCount: this.retryCount,
      latencyMs: this.latencyMs,
      recentTrace: this.recentTrace,
    };
  }

  public recordTransformedEvent(): void {
    this.eventsTransformed += 1;
  }

  public start(
    onPacket: (raw: unknown) => { accepted: boolean; qualityScore?: number },
    onStatusChange: (status: StreamStatus, info: CondenseConnectionInfo) => void
  ): void {
    this.onPacket = onPacket;
    this.onStatusChange = onStatusChange;

    if (!this.isConfigured()) {
      this.setStatus(
        'CONDENSE DISCONNECTED',
        'Awaiting Condense webhook push (/api/condense/ingest) or CONDENSE_BOOTSTRAP_SERVERS in .env.'
      );
      return;
    }

    this.connectAndPoll();
  }

  public stop(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.setStatus('CONDENSE DISCONNECTED', null);
  }

  public ingestExternalMessage(raw: Partial<TelemetryPacket>): { accepted: boolean; reason?: string } {
    const id = raw.event_id ?? `${raw.vehicle_id}-${raw.timestamp_utc}`;
    if (this.seenMessageIds.has(id)) {
      this.duplicateMessagesDropped += 1;
      this.messagesRejected += 1;
      return { accepted: false, reason: 'Duplicate Condense message dropped' };
    }
    this.seenMessageIds.add(id);
    if (this.seenMessageIds.size > 10000) {
      const first = this.seenMessageIds.values().next().value;
      if (first) this.seenMessageIds.delete(first);
    }

    const nowMs = Date.now();
    this.messagesConsumed += 1;
    this.lastConnectedUtc = new Date(nowMs).toISOString();
    this.setStatus('CONDENSE CONNECTED', null);

    const normalized = {
      ...raw,
      source: 'condense',
      is_simulated: false,
      quality_flags: Array.isArray(raw.quality_flags) ? raw.quality_flags : [],
    };
    const res = this.onPacket?.(normalized) ?? { accepted: false };
    if (res.accepted) {
      this.messagesProcessed += 1;
      this.lastProcessedUtc = new Date().toISOString();
      if (raw.timestamp_utc && !Number.isNaN(Date.parse(raw.timestamp_utc))) {
        const diff = nowMs - Date.parse(raw.timestamp_utc);
        if (diff >= 0 && diff < 60_000) {
          this.latencyMs = diff;
        }
      }
    } else {
      this.messagesRejected += 1;
    }

    this.recentTrace.unshift({
      event_id: String(id),
      vehicle_id: String(raw.vehicle_id ?? 'UNKNOWN'),
      road_segment_id: raw.road_segment_id ?? null,
      status: res.accepted ? 'ACCEPTED' : 'REJECTED',
      quality_score: res.qualityScore ?? 0,
      timestamp_utc: new Date().toISOString(),
    });
    if (this.recentTrace.length > 6) this.recentTrace.pop();

    return { accepted: res.accepted };
  }

  private async connectAndPoll(): Promise<void> {
    const poll = async () => {
      try {
        const url = config.condense.bootstrapServers;
        if (!url.startsWith('http://') && !url.startsWith('https://')) {
          this.retryCount += 1;
          this.setStatus(
            'CONNECTION ERROR',
            `Condense broker ${config.condense.bootstrapServers} requires Condense HTTP/Connector bridge or Kafka consumer worker.`
          );
          return;
        }

        const headers: Record<string, string> = { Accept: 'application/json' };
        if (config.condense.apiKey) {
          headers['Authorization'] = `Bearer ${config.condense.apiKey}`;
        }

        const resp = await fetch(
          `${url.replace(/\/$/, '')}/topics/${encodeURIComponent(config.condense.topic)}/messages`,
          { headers, signal: AbortSignal.timeout(4000) }
        );
        if (!resp.ok) {
          throw new Error(`HTTP ${resp.status} from Condense endpoint`);
        }
        const data = (await resp.json()) as unknown[];
        this.lastConnectedUtc = new Date().toISOString();
        this.retryCount = 0;
        this.setStatus('CONDENSE CONNECTED', null);
        if (Array.isArray(data)) {
          for (const msg of data) {
            this.ingestExternalMessage(msg as Partial<TelemetryPacket>);
          }
        }
      } catch (err) {
        this.retryCount += 1;
        const msg = err instanceof Error ? err.message : 'Unknown Condense connection error';
        this.setStatus('CONNECTION ERROR', msg);
      }
    };

    await poll();
    this.pollTimer = setInterval(poll, config.condense.pollIntervalMs);
  }

  private setStatus(status: StreamStatus, error: string | null): void {
    this.status = status;
    this.lastError = error;
    this.onStatusChange?.(status, this.getInfo());
  }
}
