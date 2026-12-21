import { CURATED_STORIES, buildCuratedPackage } from '../content/library.js';
import {
  appendTranscriptEntry,
  createTranscript,
  mintId,
  startRun,
  validatePreparedPackage,
  type Choice,
  type NarrativeRunEnvelope,
} from '../engine/index.js';
import { advanceStory, forkStory, type RunRecord } from '../engine/play-session.js';
import type { ImportedPackageRecord } from './storybook-store.js';

export type GuestTrialRunAdoptionResult = Readonly<{
  run: RunRecord;
  packageSaved: boolean;
}>;

export type PersonalStoreAdoptionDeps = Readonly<{
  getImportedPackage(id: string): ImportedPackageRecord | null;
  saveImportedPackage(record: ImportedPackageRecord): Promise<void>;
  listRuns(packageId?: string): RunRecord[];
  saveRun(record: RunRecord): Promise<void>;
  getBook(packageId: string): ImportedPackageRecord | null;
  now?: () => string;
}>;

function rebindNarrative(
  narrative: NarrativeRunEnvelope | undefined,
  runId: string,
): NarrativeRunEnvelope | undefined {
  if (!narrative) return undefined;
  return {
    ...structuredClone(narrative),
    runId,
    spine: { ...structuredClone(narrative.spine), runId },
    turnRecords: narrative.turnRecords.map((record) => ({
      ...structuredClone(record),
      request: { ...record.request, runId },
      context: { ...record.context, runId },
    })),
  };
}

function buildPublicTrialBooks(now: string): ImportedPackageRecord[] {
  const books: ImportedPackageRecord[] = [];
  for (const story of CURATED_STORIES) {
    const built = buildCuratedPackage(story, now);
    if (!built.ok) throw new Error(built.message);
    if (!validatePreparedPackage(built.value).valid) {
      throw new Error('内置试读故事未通过完整性检查。');
    }
    books.push({
      id: built.value.manifest.packageId,
      label: story.title,
      source: 'official',
      entryLabel: 'recommended',
      package: built.value,
      importedAt: now,
    });
  }
  return books;
}

export function cloneTrialRunForPersonalStore(
  trialRun: RunRecord,
  existingRunIds: ReadonlySet<string>,
  now = new Date().toISOString(),
): RunRecord {
  let runId = mintId('run');
  while (existingRunIds.has(runId)) {
    runId = mintId('run');
  }
  return {
    packageId: trialRun.packageId,
    run: { ...structuredClone(trialRun.run), id: runId, updatedAt: now },
    transcript: { ...structuredClone(trialRun.transcript), runId },
    narrative: rebindNarrative(trialRun.narrative, runId),
    promotionCandidates: structuredClone(trialRun.promotionCandidates ?? []),
    resolvedCandidateIds: structuredClone(trialRun.resolvedCandidateIds ?? []),
    generationRuns: structuredClone(trialRun.generationRuns ?? []),
    checkpoints: (trialRun.checkpoints ?? []).map((point) => ({
      ...structuredClone(point),
      run: { ...structuredClone(point.run), id: runId },
      transcript: { ...structuredClone(point.transcript), runId },
      narrative: rebindNarrative(point.narrative, runId),
    })),
  };
}

export async function adoptGuestTrialRunIntoPersonalStore(
  trialRun: RunRecord,
  deps: PersonalStoreAdoptionDeps,
): Promise<GuestTrialRunAdoptionResult> {
  let packageSaved = false;
  if (!deps.getImportedPackage(trialRun.packageId)) {
    const book = deps.getBook(trialRun.packageId);
    if (!book) throw new Error('找不到对应的内置试读故事。');
    await deps.saveImportedPackage(structuredClone(book));
    packageSaved = true;
  }
  const existingRunIds = new Set(deps.listRuns().map((record) => record.run.id));
  const personalRun = cloneTrialRunForPersonalStore(
    trialRun,
    existingRunIds,
    (deps.now ?? (() => new Date().toISOString()))(),
  );
  await deps.saveRun(personalRun);
  return { run: personalRun, packageSaved };
}

// Ephemeral in-memory guest trial session for built-in public branching stories.
// Never writes to browser persistence or Nimi private storage.
// @nimi-authority: rule.storybook.ia.r006
export function createGuestTrialSession(nowFn: () => string = () => new Date().toISOString()) {
  let cachedBooks: ImportedPackageRecord[] | null = null;
  const runs = new Map<string, RunRecord>();
  let activeRunId: string | null = null;
  const listeners = new Set<() => void>();

  function emit() {
    for (const listener of listeners) listener();
  }

  function ensureBooks(): ImportedPackageRecord[] {
    if (!cachedBooks) {
      cachedBooks = buildPublicTrialBooks(nowFn());
    }
    return cachedBooks;
  }

  return {
    listBooks(): ImportedPackageRecord[] {
      return [...ensureBooks()];
    },
    getBook(packageId: string): ImportedPackageRecord | null {
      return ensureBooks().find((book) => book.id === packageId) ?? null;
    },
    listRuns(packageId?: string): RunRecord[] {
      return [...runs.values()]
        .filter((record) => !packageId || record.packageId === packageId)
        .sort((a, b) => b.run.updatedAt.localeCompare(a.run.updatedAt));
    },
    getRun(runId: string): RunRecord | null {
      return runs.get(runId) ?? null;
    },
    getActiveRun(): RunRecord | null {
      return activeRunId ? runs.get(activeRunId) ?? null : null;
    },
    hasProgress(): boolean {
      return activeRunId !== null && runs.has(activeRunId);
    },
    startStory(packageId: string, now = nowFn()): RunRecord {
      const book = ensureBooks().find((item) => item.id === packageId);
      if (!book) throw new Error('找不到这本内置试读故事。');
      const prepared = book.package;
      if (!validatePreparedPackage(prepared).valid) {
        throw new Error('这本故事暂时无法打开。');
      }
      const chapter = prepared.playableChapters.find(
        (candidate) => candidate.id === prepared.startSemantics.chapterId,
      );
      if (!chapter) throw new Error('找不到故事的开场。');
      const run = startRun({
        projectId: book.id,
        packageId: book.id,
        chapter,
        variables: prepared.stateMatrix.variables,
        flags: prepared.stateMatrix.flags,
        now,
      });
      const transcript = appendTranscriptEntry(createTranscript(run.id), {
        at: now,
        kind: 'enter-node',
        detail: chapter.nodes.find((node) => node.id === run.currentNodeId)?.title || chapter.title,
        nodeId: run.currentNodeId,
      });
      const record: RunRecord = {
        packageId: book.id,
        run,
        transcript,
        checkpoints: [],
      };
      runs.set(run.id, record);
      activeRunId = run.id;
      emit();
      return record;
    },
    choose(runId: string, choice: Choice, now = nowFn()): RunRecord {
      const current = runs.get(runId);
      if (!current) throw new Error('找不到这段试读进度。');
      const book = ensureBooks().find((item) => item.id === current.packageId);
      const chapter = book?.package.playableChapters.find(
        (candidate) => candidate.id === current.run.chapterId,
      );
      if (!chapter) throw new Error('找不到故事章节。');
      const next = advanceStory(current, chapter, choice, now);
      runs.set(runId, next);
      activeRunId = runId;
      emit();
      return next;
    },
    forkFromCheckpoint(runId: string, checkpointId: string, now = nowFn()): RunRecord {
      const current = runs.get(runId);
      if (!current) throw new Error('找不到这段试读进度。');
      const fork = forkStory(current, checkpointId, now);
      runs.set(fork.run.id, fork);
      activeRunId = fork.run.id;
      emit();
      return fork;
    },
    goBack(runId: string, now = nowFn()): RunRecord {
      const current = runs.get(runId);
      if (!current) throw new Error('找不到这段试读进度。');
      const previous = current.checkpoints?.at(-1);
      if (!previous) throw new Error('已经在故事开场，没有更早的节点。');
      const fork = forkStory(current, previous.id, now);
      runs.set(fork.run.id, fork);
      activeRunId = fork.run.id;
      emit();
      return fork;
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    clear(): void {
      if (runs.size === 0 && activeRunId === null) return;
      runs.clear();
      activeRunId = null;
      emit();
    },
  };
}

export type GuestTrialSession = ReturnType<typeof createGuestTrialSession>;

export const guestTrialSession = createGuestTrialSession();

export function resetGuestTrialSession(): void {
  guestTrialSession.clear();
}
