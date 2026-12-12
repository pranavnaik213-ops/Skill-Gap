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
  OccupationRecord,
  RoleGapAnalysis,
  SessionRecord,
  SkillRecord,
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
  searchOccupationCatalog?(query: string): Promise<OccupationRecord[]>;
  searchSkillCatalog?(query: string): Promise<SkillRecord[]>;
  healthCheck?(): Promise<{ backend: 'mongodb' | 'json'; connected: boolean }>;
}

interface MongoStateDocument extends Document {
  _id: string;
  revision: number;
  state: SkillPathStoreData;
}

interface ImportedEscoSkillDocument extends Document {
  source?: string;
  externalId?: string;
  name?: string;
  description?: string;
  skillType?: string;
  sourceUrl?: string;
  importedAt?: Date | string;
}

interface ImportedEscoOccupationDocument extends Document {
  source?: string;
  externalId?: string;
  name?: string;
  description?: string;
  sourceUrl?: string;
  importedAt?: Date | string;
  essentialSkills?: string[];
  optionalSkills?: string[];
}

interface ImportedSkillRelationshipDocument extends Document {
  source?: string;
  occupationId?: string;
  destinationSkill?: string;
  relationshipType?: string;
  verificationStatus?: string;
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

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function toIsoTimestamp(value: Date | string | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function normalizeEscoSourceUrl(value: string | undefined, fallback: string): string {
  const sourceUrl = value || fallback;
  try {
    const url = new URL(sourceUrl);
    if (url.protocol === 'http:' && url.hostname === 'data.europa.eu') {
      url.protocol = 'https:';
    }
    return url.toString();
  } catch {
    return fallback;
  }
}

function mapImportedEscoSkill(document: ImportedEscoSkillDocument): SkillRecord | null {
  if (document.source !== 'ESCO' || !document.externalId || !document.name?.trim()) return null;
  const importedAt = toIsoTimestamp(document.importedAt);
  if (!importedAt) return null;
  const sourceUrl = normalizeEscoSourceUrl(document.sourceUrl, document.externalId);
  return {
    id: document.externalId,
    uri: document.externalId,
    title: document.name.trim(),
    description: document.description?.trim() ?? '',
    skill_type: document.skillType,
    provenance: {
      source_name: 'ESCO',
      source_url: sourceUrl,
      retrieved_at: importedAt,
      last_verified_at: importedAt,
      data_category: 'skill',
      region: 'EU',
      license_or_usage: 'ESCO classification data; see the linked source record.',
      verification_status: 'verified',
    },
  };
}

function mapImportedEscoOccupation(
  document: ImportedEscoOccupationDocument,
  essentialSkills: string[],
  optionalSkills: string[],
): OccupationRecord | null {
  if (document.source !== 'ESCO' || !document.externalId || !document.name?.trim()) return null;
  const importedAt = toIsoTimestamp(document.importedAt);
  if (!importedAt) return null;
  const sourceUrl = normalizeEscoSourceUrl(document.sourceUrl, document.externalId);
  return {
    id: document.externalId,
    uri: document.externalId,
    title: document.name.trim(),
    description: document.description?.trim() ?? '',
    alternative_labels: [],
    ...(essentialSkills.length > 0 ? { essential_skills: essentialSkills } : {}),
    ...(optionalSkills.length > 0 ? { optional_skills: optionalSkills } : {}),
    provenance: {
      source_name: 'ESCO',
      source_url: sourceUrl,
      retrieved_at: importedAt,
      last_verified_at: importedAt,
      data_category: 'occupation',
      region: 'EU',
      license_or_usage: 'ESCO classification data; see the linked source record.',
      verification_status: 'verified',
    },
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
  private updateTail: Promise<void> = Promise.resolve();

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
    const operation = this.updateTail.then(async () => {
      const current = await this.read();
      const next = updater(current);
      await this.write(next);
      return next;
    });
    this.updateTail = operation.then(() => undefined, () => undefined);
    return operation;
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
    uri = process.env.MONGODB_URI ?? '',
    databaseName = process.env.MONGODB_DATABASE ?? 'skillpath',
    legacyFilePath = path.resolve(process.cwd(), 'data', 'skillpath-store.json'),
  ) {
    if (!uri.trim()) {
      throw new Error('MONGODB_URI must be configured; refusing to connect to a local default database.');
    }
    if (databaseName !== 'skillpath') {
      throw new Error('SkillPath must use the existing "skillpath" MongoDB database.');
    }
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

  async searchSkillCatalog(query: string): Promise<SkillRecord[]> {
    const term = query.trim();
    if (!term) return [];
    this.getCollection();
    const pattern = new RegExp(escapeRegex(term), 'i');
    const documents = await this.client
      .db(this.databaseName)
      .collection<ImportedEscoSkillDocument>('skills')
      .find({
        source: 'ESCO',
        name: pattern,
      })
      .limit(12)
      .toArray();
    return documents
      .map(mapImportedEscoSkill)
      .filter((record): record is SkillRecord => record !== null);
  }

  async searchOccupationCatalog(query: string): Promise<OccupationRecord[]> {
    const term = query.trim();
    if (!term) return [];
    this.getCollection();
    const pattern = new RegExp(escapeRegex(term), 'i');
    const database = this.client.db(this.databaseName);
    const occupations = await database
      .collection<ImportedEscoOccupationDocument>('occupations')
      .find({
        source: 'ESCO',
        $or: [{ name: pattern }, { description: pattern }],
      })
      .limit(12)
      .toArray();
    if (occupations.length === 0) return [];

    const occupationIds = occupations.flatMap((occupation) =>
      typeof occupation.externalId === 'string' ? [occupation.externalId] : [],
    );
    const relationships = await database
      .collection<ImportedSkillRelationshipDocument>('skillrelationships')
      .find({
        source: 'ESCO',
        relationshipType: 'essential-occupation-skill',
        occupationId: { $in: occupationIds },
      })
      .toArray();
    const skillIdsByOccupation = new Map<string, {
      essential: Set<string>;
      optional: Set<string>;
    }>();
    for (const relationship of relationships) {
      if (!relationship.occupationId || !relationship.destinationSkill) continue;
      const skills = skillIdsByOccupation.get(relationship.occupationId) ?? {
        essential: new Set<string>(),
        optional: new Set<string>(),
      };
      if (relationship.relationshipType === 'essential-occupation-skill') {
        skills.essential.add(relationship.destinationSkill);
      } else if (relationship.relationshipType === 'optional-occupation-skill') {
        skills.optional.add(relationship.destinationSkill);
      }
      skillIdsByOccupation.set(relationship.occupationId, skills);
    }

    for (const occupation of occupations) {
      if (!occupation.externalId) continue;
      const skillIds = skillIdsByOccupation.get(occupation.externalId) ?? {
        essential: new Set<string>(),
        optional: new Set<string>(),
      };
      for (const skillId of occupation.essentialSkills ?? []) skillIds.essential.add(skillId);
      for (const skillId of occupation.optionalSkills ?? []) skillIds.optional.add(skillId);
      skillIdsByOccupation.set(occupation.externalId, skillIds);
    }

    const skillIds = Array.from(new Set(
      Array.from(skillIdsByOccupation.values()).flatMap((ids) => [
        ...Array.from(ids.essential),
        ...Array.from(ids.optional),
      ]),
    ));
    const skills = skillIds.length > 0
      ? await database
          .collection<ImportedEscoSkillDocument>('skills')
          .find({ source: 'ESCO', externalId: { $in: skillIds } })
          .toArray()
      : [];
    const skillNames = new Map(
      skills.flatMap((skill) =>
        skill.externalId && skill.name?.trim()
          ? [[skill.externalId, skill.name.trim()] as const]
          : [],
      ),
    );

    return occupations
      .map((occupation) => {
        const skills = skillIdsByOccupation.get(occupation.externalId ?? '');
        const namesFor = (skillIds: Set<string>) => Array.from(skillIds).flatMap((skillId) => {
          const name = skillNames.get(skillId);
          return name ? [name] : [];
        });
        return mapImportedEscoOccupation(
          occupation,
          namesFor(skills?.essential ?? new Set()),
          namesFor(skills?.optional ?? new Set()),
        );
      })
      .filter((record): record is OccupationRecord => record !== null);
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
        if (result.matchedCount === 1 || result.upsertedCount === 1) {
          await this.syncUserCollections(next);
          return next;
        }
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

  private async syncCollection(
    collectionName: string,
    docs: Array<{ _id: string } & Record<string, unknown>>,
  ): Promise<void> {
    const col = this.client
      .db(this.databaseName)
      .collection<{ _id: string } & Record<string, unknown>>(collectionName);
    if (docs.length > 0) {
      await col.bulkWrite(
        docs.map((doc) => ({
          replaceOne: {
            filter: { _id: doc._id },
            replacement: doc,
            upsert: true,
          },
        })),
        { ordered: false },
      );
    }
    const ids = docs.map((doc) => doc._id);
    await col.deleteMany(ids.length > 0 ? { _id: { $nin: ids } } : {});
  }

  private async syncUserCollections(state: SkillPathStoreData): Promise<void> {
    const weeklyTaskDocs: Array<{ _id: string } & Record<string, unknown>> = [];
    for (const program of state.learning_programs) {
      const weekNumbers = new Set<number>([
        ...(program.weekly_plan ?? []).map((w) => w.week_number),
        ...(program.week_progress ?? []).map((w) => w.week_number),
        ...(program.assessments ?? []).map((a) => a.week_number),
      ]);
      for (const weekNumber of weekNumbers) {
        const plan = program.weekly_plan?.find((w) => w.week_number === weekNumber);
        const progress = program.week_progress?.find((w) => w.week_number === weekNumber);
        const assessment = program.assessments?.find((a) => a.week_number === weekNumber);
        weeklyTaskDocs.push({
          _id: `${program.id}:w${weekNumber}`,
          user_id: program.user_id,
          program_id: program.id,
          program_title: program.title,
          target_role: program.target_role,
          week_number: weekNumber,
          title: plan?.title ?? `Week ${weekNumber}`,
          focus: plan?.focus ?? [],
          completed_focus: progress?.completed_focus ?? [],
          study_sessions: progress?.study_sessions ?? [],
          test_score_percent: progress?.test_score_percent ?? null,
          test_passed: progress?.test_passed ?? false,
          assessment_completed_at: assessment?.assessed_at ?? null,
          updated_at: progress?.updated_at ?? program.created_at,
        });
      }
    }

    await Promise.all([
      this.syncCollection(
        'accounts',
        state.users.map((user) => ({ _id: user.id, ...user })),
      ),
      this.syncCollection(
        'accountsessions',
        state.sessions.map((session) => ({
          _id: session.token,
          tokenHash: session.token,
          ...session,
        })),
      ),
      this.syncCollection(
        'roadmaps',
        state.learning_programs.map((program) => ({ _id: program.id, ...program })),
      ),
      this.syncCollection(
        'userassessments',
        state.gap_analyses.map((analysis) => ({ _id: analysis.id, ...analysis })),
      ),
      this.syncCollection('weeklytasks', weeklyTaskDocs),
    ]);
  }

  private async initializeState(): Promise<void> {
    const collection = this.getCollection();
    const existing = await collection.findOne({ _id: STATE_DOCUMENT_ID });
    if (existing) {
      await this.syncUserCollections(normalizeStoreData(existing.state));
      return;
    }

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
    await this.syncUserCollections(legacy.data);
  }
}
