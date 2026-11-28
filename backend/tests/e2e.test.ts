import test from 'node:test';
import assert from 'node:assert/strict';
import { createAppServer } from '../src/server.ts';
import type { TelemetryPacket } from '../../shared/contracts.ts';

test('ROADPULSE AI — End-to-End Intelligence, Auth, RBAC & Collective Correlation Suite', async (t) => {
  const { server, pipeline, wsHub } = createAppServer(':memory:');
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const addr = server.address();
  assert(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  t.after(() => {
    pipeline.stop();
    wsHub.close();
    server.close();
  });

  let adminToken = '';
  let viewerToken = '';

  await t.test('1. Authentication & Role-Based Access Control (RBAC)', async () => {
    const unauth = await fetch(`${baseUrl}/api/vehicles`);
    assert.equal(unauth.status, 401);

    const loginAdmin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@roadpulse.ai', password: 'RoadPulse@2026' }),
    });
    assert.equal(loginAdmin.status, 200);
    const adminBody = (await loginAdmin.json()) as { token: string; user: { role: string } };
    adminToken = adminBody.token;
    assert.equal(adminBody.user.role, 'SUPER_ADMIN');

    const loginViewer = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'viewer@roadpulse.ai', password: 'Viewer@2026' }),
    });
    assert.equal(loginViewer.status, 200);
    const viewerBody = (await loginViewer.json()) as { token: string };
    viewerToken = viewerBody.token;

    // Viewer cannot start simulation or view users
    const viewerForbidden = await fetch(`${baseUrl}/api/simulation/start`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${viewerToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenario: 'normal_driving' }),
    });
    assert.equal(viewerForbidden.status, 403);
  });

  await t.test('2. Telemetry Validation, Anomaly Guard, & Representative Test Cases', () => {
    // TRUCK_031 strong braking (-4.23 m/s², high brake, ABS) -> HARSH_BRAKING
    const t0 = Date.now();
    const pkt31: TelemetryPacket = {
      event_id: 'TEST_31_1',
      timestamp_utc: new Date(t0).toISOString(),
      vehicle_id: 'TRUCK_031',
      driver_id: 'DRV_311',
      trip_id: 'TRIP_9081',
      road_segment_id: 'SEG_102',
      latitude: 12.925,
      longitude: 77.63,
      speed_kmh: 67.36,
      longitudinal_acceleration_mps2: -4.23,
      lateral_acceleration_mps2: 0.35,
      brake_position_percent: 89.64,
      brake_pressure_bar: 107.57,
      abs_active: true,
      source: 'simulation',
      quality_flags: [],
      is_simulated: true,
    };
    const r1 = pipeline.ingestRawTelemetry(pkt31);
    assert.equal(r1.accepted, true);

    // Consecutive sample within cooldown should group into the same event, not duplicate!
    const pkt31_2: TelemetryPacket = {
      ...pkt31,
      event_id: 'TEST_31_2',
      timestamp_utc: new Date(t0 + 1000).toISOString(),
      speed_kmh: 52.1,
    };
    pipeline.ingestRawTelemetry(pkt31_2);
    const events31 = pipeline.getEvents().filter((e) => e.vehicle_id === 'TRUCK_031');
    assert.equal(events31.length, 1);
    assert.equal(events31[0].sample_count, 2);
    assert.equal(events31[0].event_type, 'HARSH_BRAKING');

    // One vehicle alone must NOT create a collective episode
    assert.equal(pipeline.collectiveEngine.getEpisodes().length, 0);

    // TRUCK_034 high speed on SEG_104 (null speed limit) -> NOT classified as speeding
    pipeline.ingestRawTelemetry({
      event_id: 'TEST_34_1',
      timestamp_utc: new Date(t0 + 1500).toISOString(),
      vehicle_id: 'TRUCK_034',
      driver_id: 'DRV_314',
      road_segment_id: 'SEG_104',
      latitude: 12.938,
      longitude: 77.646,
      speed_kmh: 88.0,
      longitudinal_acceleration_mps2: 0.1,
      source: 'simulation',
      quality_flags: [],
      is_simulated: true,
    });
    assert.equal(pipeline.getEvents().filter((e) => e.vehicle_id === 'TRUCK_034').length, 0);

    // TRUCK_032 low-speed movement -> NOT dangerous
    pipeline.ingestRawTelemetry({
      event_id: 'TEST_32_1',
      timestamp_utc: new Date(t0 + 2000).toISOString(),
      vehicle_id: 'TRUCK_032',
      driver_id: 'DRV_312',
      road_segment_id: 'SEG_102',
      latitude: 12.926,
      longitude: 77.631,
      speed_kmh: 4.0,
      longitudinal_acceleration_mps2: -0.2,
      source: 'simulation',
      quality_flags: [],
      is_simulated: true,
    });
    assert.equal(pipeline.getEvents().filter((e) => e.vehicle_id === 'TRUCK_032').length, 0);

    // Sensor anomaly spike -> flagged, NOT turned into a collective episode
    pipeline.ingestRawTelemetry({
      event_id: 'TEST_ANOM_1',
      timestamp_utc: new Date(t0 + 2500).toISOString(),
      vehicle_id: 'TRUCK_033',
      driver_id: 'DRV_313',
      road_segment_id: 'SEG_102',
      latitude: 12.9255,
      longitude: 77.6305,
      speed_kmh: 65,
      lateral_acceleration_mps2: 14.5,
      yaw_rate_dps: 130,
      steering_angle_deg: 240,
      source: 'simulation',
      quality_flags: [],
      is_simulated: true,
    });
    assert.equal(pipeline.collectiveEngine.getEpisodes().length, 0);
  });

  await t.test('3. Collective Risk Correlation, Geographic Separation, Safety Relay & Response', () => {
    const t0 = Date.now() + 10_000;
    // TRUCK_035 brakes on SEG_102 -> correlates with TRUCK_031 on SEG_102 -> Collective Episode!
    pipeline.ingestRawTelemetry({
      event_id: 'TEST_35_1',
      timestamp_utc: new Date(t0).toISOString(),
      vehicle_id: 'TRUCK_035',
      driver_id: 'DRV_315',
      road_segment_id: 'SEG_102',
      latitude: 12.9252,
      longitude: 77.6302,
      speed_kmh: 61.0,
      longitudinal_acceleration_mps2: -4.05,
      brake_position_percent: 85,
      abs_active: true,
      source: 'simulation',
      quality_flags: [],
      is_simulated: true,
    });

    const episodes = pipeline.collectiveEngine.getEpisodes();
    assert.equal(episodes.length, 1);
    assert.equal(episodes[0].road_segment_id, 'SEG_102');
    assert.equal(episodes[0].supporting_vehicle_count, 2);

    // Geographically separated braking on SEG_201 (>4km away) must NOT merge into SEG_102 episode
    pipeline.ingestRawTelemetry({
      event_id: 'TEST_FAR_1',
      timestamp_utc: new Date(t0 + 1000).toISOString(),
      vehicle_id: 'TRUCK_033',
      driver_id: 'DRV_313',
      road_segment_id: 'SEG_201',
      latitude: 12.890,
      longitude: 77.608,
      speed_kmh: 65.0,
      longitudinal_acceleration_mps2: -4.1,
      brake_position_percent: 86,
      abs_active: true,
      source: 'simulation',
      quality_flags: [],
      is_simulated: true,
    });
    assert.equal(pipeline.collectiveEngine.getEpisodes().length, 1);

    // Approaching vehicle on upstream SEG_101 receives Safety Relay advisory
    pipeline.ingestRawTelemetry({
      event_id: 'TEST_APPROACH_1',
      timestamp_utc: new Date(t0 + 2000).toISOString(),
      vehicle_id: 'TRUCK_034',
      driver_id: 'DRV_314',
      road_segment_id: 'SEG_101',
      latitude: 12.921,
      longitude: 77.626,
      speed_kmh: 72.0,
      longitudinal_acceleration_mps2: 0.0,
      source: 'simulation',
      quality_flags: [],
      is_simulated: true,
    });

    const advisories = pipeline.relayEngine.getAdvisories();
    assert.equal(advisories.length, 1);
    assert.equal(advisories[0].target_vehicle_id, 'TRUCK_034');

    // Subsequent speed reduction is recorded by Response Monitoring
    pipeline.ingestRawTelemetry({
      event_id: 'TEST_APPROACH_2',
      timestamp_utc: new Date(t0 + 4000).toISOString(),
      vehicle_id: 'TRUCK_034',
      driver_id: 'DRV_314',
      road_segment_id: 'SEG_101',
      latitude: 12.922,
      longitude: 77.627,
      speed_kmh: 54.0,
      longitudinal_acceleration_mps2: -1.8,
      source: 'simulation',
      quality_flags: [],
      is_simulated: true,
    });
    const responses = pipeline.relayEngine.getResponses();
    assert.equal(responses.length, 1);
    assert.equal(responses[0].speed_delta_kmh, -18);
    assert.match(responses[0].outcome_summary, /decreased by 18\.0 km\/h/i);
  });

  await t.test('4. Analytics, Episode Management & AI Grounded Query API', async () => {
    const analyticsRes = await fetch(`${baseUrl}/api/analytics/fleet`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(analyticsRes.status, 200);
    const analytics = (await analyticsRes.json()) as { active_episodes: number; advisories_issued: number };
    assert.equal(analytics.active_episodes, 1);
    assert.equal(analytics.advisories_issued, 1);

    const aiRes = await fetch(`${baseUrl}/api/ai/query`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'Show all high-risk episodes today' }),
    });
    assert.equal(aiRes.status, 200);
    const aiBody = (await aiRes.json()) as { answer: string; mode: string };
    assert.match(aiBody.answer, /SEG_102/);
  });

  await t.test('5. PDF Additional Intelligence Detectors & Safeguards', () => {
    const t0 = Date.now() + 60_000;

    // Vehicle Stability Intelligence (TRUCK_031 steering -30.06°, lat 1.33 m/s², yaw 12.98°/s)
    pipeline.ingestRawTelemetry({
      event_id: 'TEST_STAB_1',
      timestamp_utc: new Date(t0).toISOString(),
      vehicle_id: 'TRUCK_031',
      driver_id: 'DRV_311',
      road_segment_id: 'SEG_103',
      latitude: 12.930,
      longitude: 77.636,
      speed_kmh: 77.39,
      steering_angle_deg: -30.06,
      lateral_acceleration_mps2: 1.33,
      yaw_rate_dps: 12.98,
      source: 'simulation',
      quality_flags: [],
      is_simulated: true,
    });
    assert.ok(pipeline.getEvents().some((e) => e.event_type === 'STABILITY_PATTERN'));

    // Road Surface Anomaly Intelligence (vertical impact peak at speed > 15 km/h)
    pipeline.ingestRawTelemetry({
      event_id: 'TEST_SURF_1',
      timestamp_utc: new Date(t0 + 1000).toISOString(),
      vehicle_id: 'TRUCK_032',
      driver_id: 'DRV_312',
      road_segment_id: 'SEG_103',
      latitude: 12.931,
      longitude: 77.637,
      speed_kmh: 48.0,
      vertical_acceleration_mps2: 4.5,
      source: 'simulation',
      quality_flags: [],
      is_simulated: true,
    });
    assert.ok(pipeline.getEvents().some((e) => e.event_type === 'POSSIBLE_SURFACE_ANOMALY'));

    // Driver Attention Intelligence: suppressed when face_visibility_pct < 50%, triggered when >= 50% for 2+ samples
    pipeline.ingestRawTelemetry({
      event_id: 'TEST_ATT_LOWVIS',
      timestamp_utc: new Date(t0 + 2000).toISOString(),
      vehicle_id: 'TRUCK_035',
      driver_id: 'DRV_315',
      road_segment_id: 'SEG_103',
      latitude: 12.932,
      longitude: 77.638,
      speed_kmh: 55.0,
      driver_monitoring: { phone_detected: true, face_visibility_pct: 30 },
      source: 'simulation',
      quality_flags: [],
      is_simulated: true,
    });
    assert.equal(
      pipeline.getEvents().filter((e) => e.vehicle_id === 'TRUCK_035' && e.event_type === 'ATTENTION_INDICATOR').length,
      0
    );

    for (let i = 0; i < 2; i++) {
      pipeline.ingestRawTelemetry({
        event_id: `TEST_ATT_OK_${i}`,
        timestamp_utc: new Date(t0 + 3000 + i * 1000).toISOString(),
        vehicle_id: 'TRUCK_035',
        driver_id: 'DRV_315',
        road_segment_id: 'SEG_103',
        latitude: 12.932 + i * 0.0001,
        longitude: 77.638 + i * 0.0001,
        speed_kmh: 55.0,
        driver_monitoring: { phone_detected: true, face_visibility_pct: 92 },
        source: 'simulation',
        quality_flags: [],
        is_simulated: true,
      });
    }
    assert.ok(pipeline.getEvents().some((e) => e.event_type === 'ATTENTION_INDICATOR'));
  });
});
