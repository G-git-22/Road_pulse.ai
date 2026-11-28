import { config } from '../config.ts';
import type { StreamStatus, TelemetryPacket } from '../../../shared/contracts.ts';

export interface CondenseConnectionInfo {
  status: StreamStatus;
  configured: boolean;
  topic: string;
  consumerGroup: string;
  bootstrapServers: string;
  lastConnectedUtc: string | null;
  lastError: string | null;
  messagesConsumed: number;
  duplicateMessagesDropped: number;
  retryCount: number;
}

/**
 * Mode B: Condense Live Integration Adapter.
 * Configured strictly via environment variables (CONDENSE_BOOTSTRAP_SERVERS, CONDENSE_TOPIC, etc.).
 * Never fabricates a live Condense connection when credentials or endpoints are absent.
 */
export class CondenseAdapter {
  private status: StreamStatus = 'CONDENSE DISCONNECTED';
  private lastConnectedUtc: string | null = null;
  private lastError: string | null = null;
  private messagesConsumed = 0;
  private duplicateMessagesDropped = 0;
  private retryCount = 0;
  private pollTimer: NodeJS.Timeout | null = null;
  private seenMessageIds = new Set<string>();
  private onPacket: ((raw: unknown) => void) | null = null;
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
      lastError: this.lastError,
      messagesConsumed: this.messagesConsumed,
      duplicateMessagesDropped: this.duplicateMessagesDropped,
      retryCount: this.retryCount,
    };
  }

  public start(
    onPacket: (raw: unknown) => void,
    onStatusChange: (status: StreamStatus, info: CondenseConnectionInfo) => void
  ): void {
    this.onPacket = onPacket;
    this.onStatusChange = onStatusChange;

    if (!this.isConfigured()) {
      this.setStatus(
        'CONDENSE DISCONNECTED',
        'CONDENSE_BOOTSTRAP_SERVERS is not configured. Provide Condense workspace credentials in .env to connect.'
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

  /**
   * Accepts an externally pushed Condense webhook/connector payload (e.g., from Condense HTTP sink)
   * when authenticated and in Condense mode.
   */
  public ingestExternalMessage(raw: Partial<TelemetryPacket>): { accepted: boolean; reason?: string } {
    const id = raw.event_id ?? `${raw.vehicle_id}-${raw.timestamp_utc}`;
    if (this.seenMessageIds.has(id)) {
      this.duplicateMessagesDropped += 1;
      return { accepted: false, reason: 'Duplicate Condense message dropped' };
    }
    this.seenMessageIds.add(id);
    if (this.seenMessageIds.size > 10000) {
      const first = this.seenMessageIds.values().next().value;
      if (first) this.seenMessageIds.delete(first);
    }

    this.messagesConsumed += 1;
    this.lastConnectedUtc = new Date().toISOString();
    this.setStatus('CONDENSE CONNECTED', null);

    const normalized = {
      ...raw,
      source: 'condense',
      is_simulated: false,
      quality_flags: Array.isArray(raw.quality_flags) ? raw.quality_flags : [],
    };
    this.onPacket?.(normalized);
    return { accepted: true };
  }

  private async connectAndPoll(): Promise<void> {
    const poll = async () => {
      try {
        const url = config.condense.bootstrapServers;
        if (!url.startsWith('http://') && !url.startsWith('https://')) {
          // Non-HTTP Kafka/Condense broker configured without native librdkafka;
          // report honest status rather than faking a connection.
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
