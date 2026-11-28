import React from 'react';
import { Check, Radio } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../api/client';

export const SafetyRelayPage: React.FC = () => {
  const { advisories, user } = useAppStore();
  const canAck = user?.role === 'SUPER_ADMIN' || user?.role === 'FLEET_MANAGER' || user?.role === 'SAFETY_ANALYST';

  const ack = async (id: string) => {
    await apiFetch(`/advisories/${id}/ack`, { method: 'POST' });
    await useAppStore.getState().bootstrapData();
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold text-white">Safety Relay — Preventive Advisories</h1>
        <p className="text-xs text-slate-400">
          Contextual warnings delivered via WebSocket to vehicles approaching active collective risk zones
        </p>
      </div>

      {advisories.length === 0 ? (
        <div className="bg-[#0f1623] border border-slate-800 rounded-xl p-8 text-center text-xs text-slate-500">
          No safety advisories issued yet. Launch Scenario 5 (Safety Relay) in the Scenario Lab or Command Centre.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {advisories.map((adv) => (
            <div
              key={adv.advisory_id}
              className="bg-[#0f1623] border border-slate-800 rounded-xl p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Radio className="w-4 h-4 text-amber-400" />
                  <span className="font-mono text-xs font-semibold text-amber-300">
                    {adv.advisory_id} → {adv.target_vehicle_id}
                  </span>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300">
                  {adv.delivery_status}
                </span>
              </div>

              <div className="bg-[#090d14] p-3 rounded-lg border border-slate-800 space-y-1">
                <div className="text-xs font-semibold text-white">{adv.title}</div>
                <p className="text-xs text-slate-300">{adv.message}</p>
                <div className="text-[11px] text-cyan-300 pt-1">
                  Recommended: {adv.recommended_action}
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                <span>
                  Episode: {adv.episode_id} · Segment: {adv.road_segment_id} ·{' '}
                  {adv.distance_m != null ? `${adv.distance_m} m ahead` : ''}
                </span>
                {adv.acknowledged ? (
                  <span className="text-emerald-300 flex items-center gap-1">
                    <Check className="w-3 h-3" /> Acknowledged
                  </span>
                ) : (
                  canAck && (
                    <button
                      onClick={() => ack(adv.advisory_id)}
                      className="px-2.5 py-1 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-300"
                    >
                      Acknowledge
                    </button>
                  )
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
