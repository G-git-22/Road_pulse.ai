# ROADPULSE AI — Real-Time Road Risk Intelligence Network

**Every Vehicle Is a Signal. Every Risk Deserves a Warning.**

ROADPULSE AI is a connected-vehicle safety intelligence prototype built for **CONFIGURE 2026**. It ingests real-time vehicle telemetry, detects multi-signal driver behaviour events, correlates independent vehicles into collective road-risk episodes, tracks emerging segment trends (**Risk Horizon**), and delivers contextual preventive advisories (**Safety Relay**) with post-advisory response monitoring.

> **Important Prototype & Accuracy Notice**
> - All prototype-generated telemetry, driver safety indices, and risk trend scores are clearly tagged as **SIMULATED** when running in Simulation Mode (Mode A).
> - Correlated telemetry alone does not confirm a physical road defect or collision, and post-advisory speed reductions do not claim accident prevention or causal proof.
> - Condense Live Mode (Mode B) connects only when valid `CONDENSE_*` environment variables are configured; otherwise it honestly reports `CONDENSE DISCONNECTED`.

## Architecture

```
Telemetry Sources (Mode A: Simulator | Mode B: Condense Adapter)
  -> Telemetry Validation & Quality Monitor (Zod + spike/duplicate/GPS checks)
  -> Driver Behaviour Engine (Multi-signal fusion + cooldown + deduplication)
  -> Collective Road-Risk Engine (Spatial-temporal correlation, distinct vehicle count)
  -> Risk Horizon Engine + Safety Relay & Response Monitoring
  -> SQLite (Local) / PostgreSQL+PostGIS (Prod) + WebSocket Hub (/ws)
  -> React + TypeScript + Tailwind + Leaflet 2D + Three.js/R3F 3D Command Centre
```

## Quick Start

### 1. Environment Configuration
Copy `.env.example` to `.env` if you want to customize ports, JWT secrets, PostgreSQL URL, or Condense credentials.

### 2. Install Dependencies
```bash
npm --prefix backend install
npm --prefix frontend install
```

### 3. Run Automated Tests & Typechecks
```bash
npm --prefix backend run build
npm --prefix backend test
npm --prefix frontend run build
```

### 4. Start Development Servers
Terminal 1 (Backend + WebSocket):
```bash
npm --prefix backend run dev
```
Terminal 2 (Frontend Vite):
```bash
npm --prefix frontend run dev
```
Open `http://localhost:5173` in your browser.

## Demo Accounts
| Role | Email | Password |
| :--- | :--- | :--- |
| Super Admin | `admin@roadpulse.ai` | `RoadPulse@2026` |
| Fleet Manager | `fleet@roadpulse.ai` | `Fleet@2026` |
| Safety Analyst | `analyst@roadpulse.ai` | `Analyst@2026` |
| Viewer | `viewer@roadpulse.ai` | `Viewer@2026` |

## E2E Demo Walkthrough
1. Sign in as **Super Admin** (`admin@roadpulse.ai`).
2. On the **Command Centre**, click **Launch E2E Demo Scenario** (runs Scenario 5: Safety Relay).
3. Observe vehicles moving on the 2D Map / 3D WebGL Corridor (`TRUCK_031`..`TRUCK_035`).
4. Watch `TRUCK_031` and `TRUCK_035` trigger harsh braking events on `SEG_102`, creating a **Collective Risk Episode**.
5. Watch **Safety Relay** detect approaching `TRUCK_034` on `SEG_101`, deliver a preventive advisory via WebSocket, and record its subsequent speed reduction in **Response Monitoring**.
