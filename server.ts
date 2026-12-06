import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { buildDefaultTariffRules, buildThreeGoldenScenarios } from './src/core/defaultData';
import { LandedCostEngine, TariffRuleRegistry } from './src/core/engine';
import {
  createDatabaseBackupBundle,
  LocalDatabaseBackupBundle,
  verifyAndRestoreDatabaseBackupBundle,
} from './src/core/quotationIntake';
import { ScenarioInput, TariffRule } from './src/core/types';

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE_PATH = path.resolve(DATA_DIR, 'local-workbench-db.json');

interface LocalWorkbenchDbState {
  schemaVersion: string;
  updatedAt: string;
  scenarios: ScenarioInput[];
  tariffRules: TariffRule[];
}

function getConfinedDbFilePath(): string {
  const resolved = path.resolve(DATA_DIR, 'local-workbench-db.json');
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Path confinement check failed for local database file.');
  }
  return resolved;
}

function ensureLocalDatabaseInitialized(): LocalWorkbenchDbState {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const dbPath = getConfinedDbFilePath();
  if (fs.existsSync(dbPath)) {
    try {
      const raw = fs.readFileSync(dbPath, 'utf-8');
      const parsed = JSON.parse(raw) as LocalWorkbenchDbState;
      if (Array.isArray(parsed.scenarios) && Array.isArray(parsed.tariffRules)) {
        return parsed;
      }
    } catch {
      // Re-seed if malformed
    }
  }
  const initialState: LocalWorkbenchDbState = {
    schemaVersion: '1.1.0-STAGE1-LOCAL-DB',
    updatedAt: new Date().toISOString(),
    scenarios: buildThreeGoldenScenarios(),
    tariffRules: buildDefaultTariffRules(),
  };
  fs.writeFileSync(dbPath, JSON.stringify(initialState, null, 2), 'utf-8');
  return initialState;
}

function saveLocalDatabaseState(
  scenarios: ScenarioInput[],
  tariffRules: TariffRule[]
): LocalWorkbenchDbState {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const dbPath = getConfinedDbFilePath();
  const nextState: LocalWorkbenchDbState = {
    schemaVersion: '1.1.0-STAGE1-LOCAL-DB',
    updatedAt: new Date().toISOString(),
    scenarios,
    tariffRules,
  };
  fs.writeFileSync(dbPath, JSON.stringify(nextState, null, 2), 'utf-8');
  return nextState;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  ensureLocalDatabaseInitialized();

  // CSRF / Origin & Custom Header check for state-mutating local API calls
  const requireWorkbenchHeader: express.RequestHandler = (req, res, next) => {
    const headerVal = req.header('X-Requested-With');
    if (headerVal !== 'LandedCostWorkbench') {
      res.status(403).json({
        error: 'FORBIDDEN_MUTATION: Missing X-Requested-With: LandedCostWorkbench header.',
      });
      return;
    }
    next();
  };

  // GET local durable state
  app.get('/api/v1/storage/state', (_req, res) => {
    const state = ensureLocalDatabaseInitialized();
    res.json(state);
  });

  // PUT local durable state
  app.put('/api/v1/storage/state', requireWorkbenchHeader, (req, res) => {
    const body = req.body as Partial<LocalWorkbenchDbState>;
    if (
      !body ||
      !Array.isArray(body.scenarios) ||
      !Array.isArray(body.tariffRules) ||
      body.scenarios.length === 0
    ) {
      res.status(400).json({
        error: 'INVALID_STATE_PAYLOAD: scenarios and tariffRules arrays are required.',
      });
      return;
    }
    const saved = saveLocalDatabaseState(body.scenarios, body.tariffRules);
    res.json({ ok: true, updatedAt: saved.updatedAt });
  });

  // GET full tamper-evident database backup bundle
  app.get('/api/v1/storage/backup', (_req, res) => {
    const state = ensureLocalDatabaseInitialized();
    const bundle = createDatabaseBackupBundle(state.scenarios, state.tariffRules);
    res.json(bundle);
  });

  // POST verify & restore database backup bundle
  app.post('/api/v1/storage/restore', requireWorkbenchHeader, (req, res) => {
    const bundle = req.body as LocalDatabaseBackupBundle;
    const verification = verifyAndRestoreDatabaseBackupBundle(bundle);
    if (!verification.valid) {
      res.status(400).json({ error: verification.error });
      return;
    }
    const saved = saveLocalDatabaseState(verification.scenarios, verification.tariffRules);
    res.json({
      ok: true,
      updatedAt: saved.updatedAt,
      scenarios: saved.scenarios,
      tariffRules: saved.tariffRules,
    });
  });

  // POST stateless scenario evaluation endpoint (for Stage 2 ERP Adapter contract parity)
  app.post('/api/v1/scenarios/evaluate', requireWorkbenchHeader, (req, res) => {
    const scenario = req.body as ScenarioInput;
    if (!scenario || typeof scenario.scenarioId !== 'string' || !Array.isArray(scenario.skuLines)) {
      res.status(400).json({ error: 'INVALID_SCENARIO_INPUT' });
      return;
    }
    const state = ensureLocalDatabaseInitialized();
    const registry = new TariffRuleRegistry(state.tariffRules);
    const engine = new LandedCostEngine(registry);
    const result = engine.evaluateScenario(scenario);
    res.json(result);
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Landed-Cost Intelligence Local Workbench running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
