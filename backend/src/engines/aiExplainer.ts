import { config } from '../config.ts';
import type {
  AdvisoryResponse,
  DriverEvent,
  RiskEpisode,
  SafetyAdvisory,
  VehicleState,
} from '../../../shared/contracts.ts';

export interface NLQueryContext {
  episodes: RiskEpisode[];
  events: DriverEvent[];
  advisories: SafetyAdvisory[];
  responses: AdvisoryResponse[];
  vehicles: VehicleState[];
  driverScores: Array<{ driver_id: string; safety_index: number; category: string }>;
}

export function buildDeterministicEpisodeExplanation(ep: RiskEpisode, events: DriverEvent[]): string {
  const linked = events.filter((e) => ep.contributing_event_ids.includes(e.event_id));
  const brakeConfirmCount = linked.filter(
    (e) =>
      Number(e.supporting_telemetry.brake_position_percent ?? 0) >= 60 ||
      Boolean(e.supporting_telemetry.abs_active)
  ).length;

  return `${ep.supporting_vehicle_count} distinct vehicles (${ep.supporting_vehicles.join(', ')}) reported ${ep.supporting_event_count} correlated events on ${ep.road_segment_id} within the active observation window. ${brakeConfirmCount} event(s) included high brake application or ABS activation. The system has marked this episode ${ep.severity} (${ep.status}) for preventive monitoring and advisory relay. Correlated telemetry alone does not confirm a road defect or collision.`;
}

export async function answerSafetyQuery(
  question: string,
  ctx: NLQueryContext
): Promise<{ answer: string; data_references: Record<string, unknown>; mode: 'deterministic' | 'llm_grounded' }> {
  const q = question.toLowerCase().trim();

  // Deterministic grounded retrieval first
  if (q.includes('high-risk') || q.includes('high risk') || q.includes('episode')) {
    const highOrOpen = ctx.episodes.filter((e) => e.severity === 'HIGH' || e.status === 'OPEN' || e.status === 'INVESTIGATING');
    if (highOrOpen.length === 0) {
      return {
        answer: 'There are currently 0 active or high-risk collective road-risk episodes in stored records.',
        data_references: { episode_count: 0 },
        mode: 'deterministic',
      };
    }
    const lines = highOrOpen.slice(0, 5).map(
      (e) => `${e.episode_id} on ${e.road_segment_id} (${e.severity}, ${e.status}): ${e.supporting_vehicle_count} vehicles, ${e.supporting_event_count} events.`
    );
    return {
      answer: `Found ${highOrOpen.length} matching collective episode(s):\n${lines.join('\n')}`,
      data_references: { episodes: highOrOpen.slice(0, 5).map((e) => e.episode_id) },
      mode: 'deterministic',
    };
  }

  if (q.includes('harsh braking') || q.includes('which vehicles') || q.includes('repeated')) {
    const counts = new Map<string, number>();
    for (const e of ctx.events) {
      if (e.event_type === 'HARSH_BRAKING' || e.event_type === 'SUDDEN_DECELERATION') {
        counts.set(e.vehicle_id, (counts.get(e.vehicle_id) ?? 0) + 1);
      }
    }
    const ranked = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
    if (ranked.length === 0) {
      return {
        answer: 'No harsh braking events are currently recorded in the active dataset.',
        data_references: { vehicles: [] },
        mode: 'deterministic',
      };
    }
    const summary = ranked.map(([v, c]) => `${v} (${c} event${c > 1 ? 's' : ''})`).join(', ');
    return {
      answer: `Vehicles with recorded harsh braking / sudden deceleration events: ${summary}.`,
      data_references: { vehicles: ranked },
      mode: 'deterministic',
    };
  }

  if (q.includes('advisories') || q.includes('advisory') || q.includes('relay')) {
    const latest = ctx.advisories.slice(0, 5);
    if (latest.length === 0) {
      return {
        answer: 'No preventive safety advisories have been issued yet.',
        data_references: { advisories: [] },
        mode: 'deterministic',
      };
    }
    const lines = latest.map(
      (a) => `${a.advisory_id} -> ${a.target_vehicle_id} (${a.road_segment_id}, ${a.severity}, ${a.delivery_status})`
    );
    return {
      answer: `Latest ${latest.length} safety advisories:\n${lines.join('\n')}`,
      data_references: { advisories: latest.map((a) => a.advisory_id) },
      mode: 'deterministic',
    };
  }

  if (q.includes('driver') || q.includes('improved') || q.includes('score')) {
    const sorted = [...ctx.driverScores].sort((a, b) => b.safety_index - a.safety_index);
    const lines = sorted.map((d) => `${d.driver_id}: Prototype Safety Index ${d.safety_index} (${d.category})`);
    return {
      answer: `Current driver safety index summary (prototype metric, not collision probability):\n${lines.join('\n')}`,
      data_references: { drivers: sorted },
      mode: 'deterministic',
    };
  }

  // Optional LLM grounded mode if OPENAI_API_KEY is configured
  if (config.openAiApiKey) {
    try {
      const systemPrompt =
        'You are ROADPULSE AI Safety Assistant. Answer strictly using the provided JSON telemetry summary. Never invent accidents, road defects, or unverified metrics.';
      const snapshot = {
        active_vehicles: ctx.vehicles.length,
        total_events: ctx.events.length,
        episodes: ctx.episodes.slice(0, 5),
        advisories: ctx.advisories.slice(0, 5),
      };
      const resp = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.openAiApiKey}`,
        },
        body: JSON.stringify({
          model: config.openAiModel,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: `Data: ${JSON.stringify(snapshot)}\n\nQuestion: ${question}` },
          ],
          temperature: 0.1,
        }),
        signal: AbortSignal.timeout(6000),
      });
      if (resp.ok) {
        const json = (await resp.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const text = json.choices?.[0]?.message?.content;
        if (text) {
          return {
            answer: text,
            data_references: { source: 'grounded_backend_snapshot' },
            mode: 'llm_grounded',
          };
        }
      }
    } catch {
      // Fall back cleanly to deterministic summary
    }
  }

  return {
    answer: `Operational snapshot: ${ctx.vehicles.length} tracked vehicles, ${ctx.events.length} driver events, ${ctx.episodes.length} collective risk episodes, and ${ctx.advisories.length} safety advisories issued. Try asking about "high-risk episodes", "harsh braking vehicles", "latest advisories", or "driver scores".`,
    data_references: {
      vehicles: ctx.vehicles.length,
      events: ctx.events.length,
      episodes: ctx.episodes.length,
      advisories: ctx.advisories.length,
    },
    mode: 'deterministic',
  };
}
