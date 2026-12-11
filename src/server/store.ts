import fs from 'node:fs/promises';
import path from 'node:path';
import { MongoClient, MongoServerError, type Collection, type Document } from 'mongodb';
import type {
  AnalyticsEventRecord,
  AuditLogEntry,
  DataCategory,
  JobListingRecord,
  LearningProgram,
  LearningResourceRecord,
  RoleGapAnalysis,
  SessionRecord,
  UserAccountRecord,
  UserActivityEvent,
  UserProfile,
} from '../shared/types.js';

export interface SkillPathStoreData {
  profile: UserProfile | null;
  activities: UserActivityEvent[];
  learning_programs: LearningProgram[];
  gap_analyses: RoleGapAnalysis[];
  verified_resources: LearningResourceRecord[];
  verified_jobs: JobListingRecord[];
  last_successful_updates: Partial<Record<DataCategory, string>>;
  users: UserAccountRecord[];
  sessions: SessionRecord[];
  audit_logs: AuditLogEntry[];
  analytics_events: AnalyticsEventRecord[];
}

export interface SkillPathStore {
  read(): Promise<SkillPathStoreData>;
  write(data: SkillPathStoreData): Promise<void>;
  update(updater: (current: SkillPathStoreData) => SkillPathStoreData): Promise<SkillPathStoreData>;
  healthCheck?(): Promise<{ backend: 'mongodb' | 'json'; connected: boolean }>;
}

interface MongoStateDocument extends Document {
  _id: string;
  revision: number;
  state: SkillPathStoreData;
}

const STATE_DOCUMENT_ID = 'skillpath-state';
const STATE_COLLECTION = 'application_state';

const DEFAULT_STORE: SkillPathStoreData = {
  profile: null,
  activities: [],
  learning_programs: [],
  gap_analyses: [],
  verified_resources: [],
  verified_jobs: [],
  last_successful_updates: {},
  users: [],
  sessions: [],
  audit_logs: [],
  analytics_events: [],
};

function createDefaultStore(): SkillPathStoreData {
  return {
    ...DEFAULT_STORE,
    activities: [],
    learning_programs: [],
    gap_analyses: [],
    verified_resources: [],
    verified_jobs: [],
    last_successful_updates: {},
    users: [],
    sessions: [],
    audit_logs: [],
    analytics_events: [],
  };
}

function isNodeErrorWithCode(error: unknown, code: string): error is NodeJS.ErrnoException {
  return error instanceof Error && 'code' in error && error.code === code;
}

function normalizeStoreData(value: unknown): SkillPathStoreData {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Stored SkillPath data must be a JSON object.');
  }
  const parsed = value as Partial<SkillPathStoreData>;
  const readArray = <T>(field: string, array: unknown): T[] => {
    if (array === undefined) return [];
    if (!Array.isArray(array)) throw new Error(`Stored SkillPath field "${field}" must be an array.`);
    return array as T[];
  };
  const profile = parsed.profile ?? null;
  if (profile !== null && (typeof profile !== 'object' || Array.isArray(profile))) {
    throw new Error('Stored SkillPath profile must be an object or null.');
  }
  const updates = parsed.last_successful_updates ?? {};
  if (typeof updates !== 'object' || Array.isArray(updates)) {
    throw new Error('Stored SkillPath update timestamps must be an object.');
  }
  return {
    profile,
    activities: readArray('activities', parsed.activities),
    learning_programs: readArray('learning_programs', parsed.learning_programs),
    gap_analyses: readArray('gap_analyses', parsed.gap_analyses),
    verified_resources: readArray('verified_resources', parsed.verified_resources),
    verified_jobs: readArray('verified_jobs', parsed.verified_jobs),
    last_successful_updates: updates,
    users: readArray('users', parsed.users),
    sessions: readArray('sessions', parsed.sessions),
    audit_logs: readArray('audit_logs', parsed.audit_logs),
    analytics_events: readArray('analytics_events', parsed.analytics_events),
  };
}

async function loadLegacyStore(filePath: string): Promise<{ data: SkillPathStoreData; found: boolean }> {
  let raw: string;
  try {
    raw = await fs.readFile(filePath, 'utf-8');
  } catch (error) {
    if (isNodeErrorWithCode(error, 'ENOENT')) return { data: createDefaultStore(), found: false };
    throw error;
  }
  try {
    return { data: normalizeStoreData(JSON.parse(raw) as unknown), found: true };
  } catch (error) {
    throw new Error(`Could not import legacy SkillPath data from ${filePath}.`, { cause: error });
  }
}

export class JsonStore implements SkillPathStore {
  private readonly filePath: string;

  constructor(filePath: string = path.resolve(process.cwd(), 'data', 'skillpath-store.json')) {
    this.filePath = filePath;
  }

  async read(): Promise<SkillPathStoreData> {
    let raw: string;
    try {
      raw = await fs.readFile(this.filePath, 'utf-8');
    } catch (error) {
      if (isNodeErrorWithCode(error, 'ENOENT')) return createDefaultStore();
      throw error;
    }
    try {
      return normalizeStoreData(JSON.parse(raw) as unknown);
    } catch (error) {
      throw new Error(`Could not read SkillPath data from ${this.filePath}.`, { cause: error });
    }
  }

  async write(data: SkillPathStoreData): Promise<void> {
    const dir = path.dirname(this.filePath);
    await fs.mkdir(dir, { recursive: true });
    const tmpPath = `${this.filePath}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
    await fs.rename(tmpPath, this.filePath);
  }

  async update(updater: (current: SkillPathStoreData) => SkillPathStoreData): Promise<SkillPathStoreData> {
    const current = await this.read();
    const next = updater(current);
    await this.write(next);
    return next;
  }

  async healthCheck(): Promise<{ backend: 'mongodb' | 'json'; connected: boolean }> {
    return { backend: 'json', connected: true };
  }
}

export class MongoStore implements SkillPathStore {
  private readonly client: MongoClient;
  private readonly databaseName: string;
  private readonly legacyFilePath: string;
  private collection: Collection<MongoStateDocument> | undefined;
  private updateTail: Promise<void> = Promise.resolve();

  constructor(
    uri = process.env.MONGODB_URI ?? 'mongodb://localhost:27017/',
    databaseName = process.env.MONGODB_DATABASE ?? 'skillpath',
    legacyFilePath = path.resolve(process.cwd(), 'data', 'skillpath-store.json'),
  ) {
    this.client = new MongoClient(uri, { serverSelectionTimeoutMS: 5_000 });
    this.databaseName = databaseName;
    this.legacyFilePath = legacyFilePath;
  }

  async connect(): Promise<void> {
    try {
      await this.client.connect();
      this.collection = this.client.db(this.databaseName).collection<MongoStateDocument>(STATE_COLLECTION);
      await this.initializeState();
    } catch (error) {
      this.collection = undefined;
      try {
        await this.client.close();
      } catch (closeError) {
        throw new AggregateError([error, closeError], 'MongoDB connection failed and the client could not be closed.');
      }
      throw error;
    }
  }

  async close(): Promise<void> {
    this.collection = undefined;
    await this.client.close();
  }

  async healthCheck(): Promise<{ backend: 'mongodb' | 'json'; connected: boolean }> {
    try {
      await this.getCollection();
      await this.client.db(this.databaseName).command({ ping: 1 });
      return { backend: 'mongodb', connected: true };
    } catch {
      return { backend: 'mongodb', connected: false };
    }
  }

  async read(): Promise<SkillPathStoreData> {
    const document = await this.getCollection().findOne({ _id: STATE_DOCUMENT_ID });
    return document ? normalizeStoreData(document.state) : createDefaultStore();
  }

  async write(data: SkillPathStoreData): Promise<void> {
    await this.update(() => data);
  }

  async update(updater: (current: SkillPathStoreData) => SkillPathStoreData): Promise<SkillPathStoreData> {
    const operation = this.updateTail.then(() => this.applyUpdate(updater));
    this.updateTail = operation.then(() => undefined, () => undefined);
    return operation;
  }

  private async applyUpdate(
    updater: (current: SkillPathStoreData) => SkillPathStoreData,
  ): Promise<SkillPathStoreData> {
    const collection = this.getCollection();
    for (let attempt = 0; attempt < 25; attempt += 1) {
      const currentDocument = await collection.findOne({ _id: STATE_DOCUMENT_ID });
      const current = currentDocument
        ? normalizeStoreData(currentDocument.state)
        : createDefaultStore();
      const next = normalizeStoreData(updater(current));
      try {
        const result = await collection.replaceOne(
          currentDocument
            ? { _id: STATE_DOCUMENT_ID, revision: currentDocument.revision }
            : { _id: STATE_DOCUMENT_ID },
          {
            _id: STATE_DOCUMENT_ID,
            revision: (currentDocument?.revision ?? 0) + 1,
            state: next,
          },
          { upsert: !currentDocument },
        );
        if (result.matchedCount === 1 || result.upsertedCount === 1) return next;
      } catch (error) {
        if (!(error instanceof MongoServerError) || error.code !== 11000) throw error;
      }
    }
    throw new Error('MongoDB state update conflicted repeatedly; no changes were saved.');
  }

  private getCollection(): Collection<MongoStateDocument> {
    if (!this.collection) throw new Error('MongoStore.connect() must complete before using the store.');
    return this.collection;
  }

  private async initializeState(): Promise<void> {
    const collection = this.getCollection();
    if (await collection.findOne({ _id: STATE_DOCUMENT_ID })) return;

    const legacy = await loadLegacyStore(this.legacyFilePath);
    const result = await collection.updateOne(
      { _id: STATE_DOCUMENT_ID },
      {
        $setOnInsert: {
          revision: 0,
          state: legacy.data,
        },
      },
      { upsert: true },
    );
    if (legacy.found && result.upsertedCount > 0) {
      console.info('Imported existing SkillPath JSON data into MongoDB.');
    }
  }
}
