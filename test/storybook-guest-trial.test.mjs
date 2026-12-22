import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createFileBackend } from './fixtures/native-file-backend.mjs';

const root = path.resolve(import.meta.dirname, '..');
await mkdir(path.join(root, '.nimi/local'), { recursive: true });
const out = await mkdtemp(path.join(root, '.nimi/local/guest-trial-'));
const bundlePath = path.join(out, 'guest-trial.mjs');

await build({
  stdin: {
    contents: [
      'export * from "./src/shell/mount-storybook.tsx";',
      'export * from "./src/shell/infra/storybook-nimi-client.ts";',
      'export * from "./src/shell/routes/product-area.tsx";',
      'export * from "./src/storybook/store/guest-trial-session.ts";',
      'export * from "./src/storybook/store/native-repository.ts";',
      'export * from "./src/storybook/store/storybook-store.ts";',
      'export * from "./src/storybook/store/editor-session.ts";',
      'export * from "./src/storybook/engine/play-session.ts";',
      'export * from "./src/storybook/ui/play/play-home.tsx";',
      'export * from "./src/storybook/ui/play/play-run.tsx";',
    ].join('\n'),
    resolveDir: root,
    loader: 'tsx',
  },
  outfile: bundlePath,
  bundle: true,
  platform: 'node',
  format: 'esm',
  jsx: 'automatic',
  packages: 'external',
  plugins: [
    {
      name: 'stub-browser-only',
      setup(builder) {
        builder.onResolve(
          { filter: /^(react-dom\/client|@nimiplatform\/kit\/ui|.*\.css)$/ },
          (args) => ({ path: args.path, namespace: 'stub' }),
        );
        builder.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
          contents: [
            'export const createRoot = () => ({ render() {}, unmount() {} });',
            'export const NimiThemeProvider = ({ children }) => children;',
            'export const NimiToaster = () => null;',
            'export const TooltipProvider = ({ children }) => children;',
            'export const AmbientBackground = ({ children }) => children;',
            'export const Surface = ({ children }) => children;',
            'export const Button = "button";',
            'export const StatusBadge = "span";',
            'export const InlineAlert = "div";',
            'export const nimiToast = { success() {}, error() {} };',
          ].join('\n'),
        }));
      },
    },
  ],
  logLevel: 'silent',
});

const api = await import(pathToFileURL(bundlePath).href);
let storeSeq = 0;
const makeFiles = () => createFileBackend(path.join(out, `records-${storeSeq++}`));

test.after(() => rm(out, { recursive: true, force: true }));

test.beforeEach(() => {
  api.bindStorybookShell(null);
  api.resetStorybookStore();
  api.resetStorybookEditors();
  api.resetGuestTrialSession();
});

function createMockShell(carrier = 'hosted-web') {
  const requireCalls = [];
  const openCenterCalls = [];
  const shell = Object.assign(new EventTarget(), {
    ready: true,
    bootstrap: { carrier, accessMode: 'guest-preview' },
    snapshot: {
      identity: { status: 'signed-out' },
      runtime: { status: 'disconnected' },
      busy: 'none',
      issue: null,
      revoked: false,
      view: null,
    },
    get scope() {
      return this.snapshot.view?.scope ?? null;
    },
    openCenter(target) {
      openCenterCalls.push(target);
    },
    requireRuntime(options = {}) {
      requireCalls.push(options);
      const { identity, view, revoked } = this.snapshot;
      if (revoked) {
        return {
          ok: false,
          reason: 'revoked',
          reasonCode: 'NIMI_CONNECTION_REQUIRED',
          prompted: !options.silent,
          ...(options.slotId ? { slotId: options.slotId } : {}),
        };
      }
      if (view?.scope && !view.scope.signal.aborted) {
        return { ok: true, scope: view.scope };
      }
      if (!options.silent) {
        openCenterCalls.push({ section: 'account', prompt: options });
      }
      return {
        ok: false,
        reason: identity.status === 'signed-in' ? 'disconnected' : 'signed-out',
        reasonCode: 'NIMI_CONNECTION_REQUIRED',
        prompted: !options.silent,
        ...(options.slotId ? { slotId: options.slotId } : {}),
      };
    },
    getSlotState() {
      return null;
    },
    async refreshSlot() {},
  });
  return { shell, requireCalls, openCenterCalls };
}

test('guest trial reading works unauthenticated with branching, backtracking, and real reader rendering', () => {
  const { shell, requireCalls, openCenterCalls } = createMockShell();
  api.bindStorybookShell(shell);

  // Passive startup never opens Nimi Center and exposes no private viewKey.
  assert.equal(api.getStorybookShellView().viewKey, undefined);
  assert.equal(requireCalls.length, 0);
  assert.equal(openCenterCalls.length, 0);
  assert.equal(api.isStorybookStoreReady(), false);

  // Unauthenticated ProductArea mounts guest trial StorybookApp directly with zero login wall.
  const shelfHtml = renderToStaticMarkup(createElement(api.ProductArea));
  assert.match(shelfHtml, /data-mode="guest"/);
  assert.match(shelfHtml, /公开试读/);
  assert.match(shelfHtml, /翻开试读/);
  assert.match(shelfHtml, /雾港来信/);
  assert.doesNotMatch(shelfHtml, /连接 Nimi 后打开你的故事库/);
  assert.equal(openCenterCalls.length, 0);

  // Start built-in public story, pick a branch, go back to previous node, pick alternate branch.
  const books = api.guestTrialSession.listBooks();
  assert.ok(books.length >= 3);
  const firstBook = books[0];
  const started = api.guestTrialSession.startStory(firstBook.id, '2026-10-01T10:00:00.000Z');
  const chapter = firstBook.package.playableChapters[0];
  const startNode = chapter.nodes.find((node) => node.id === started.run.currentNodeId);
  assert.ok(startNode && startNode.choices.length >= 2);

  // Real PlayRun renders the opening passage in guest mode with honest trial labeling.
  const openingReaderHtml = renderToStaticMarkup(
    createElement(api.PlayRun, {
      mode: 'guest',
      runId: started.run.id,
      onExit: () => {},
      onOpenRun: () => {},
    }),
  );
  assert.match(openingReaderHtml, /data-mode="guest"/);
  assert.match(openingReaderHtml, /公开试读 · 进度仅保留在当前页面/);
  assert.match(openingReaderHtml, /data-testid="play-choices"/);
  assert.doesNotMatch(openingReaderHtml, /进度已自动保存/);

  // Pick branch A.
  const afterChoiceA = api.guestTrialSession.choose(
    started.run.id,
    startNode.choices[0],
    '2026-10-01T10:01:00.000Z',
  );
  assert.equal(afterChoiceA.run.currentNodeId, startNode.choices[0].targetNodeId);
  assert.equal(afterChoiceA.checkpoints.length, 1);

  // Real PlayRun now exposes the 1-click "回到上一幕" backtrack control.
  const branchReaderHtml = renderToStaticMarkup(
    createElement(api.PlayRun, {
      mode: 'guest',
      runId: afterChoiceA.run.id,
      onExit: () => {},
      onOpenRun: () => {},
    }),
  );
  assert.match(branchReaderHtml, /data-testid="play-back-node"/);
  assert.match(branchReaderHtml, /回到上一幕/);

  // Step back to previous node (startNode) and pick branch B instead.
  const backtracked = api.guestTrialSession.goBack(afterChoiceA.run.id, '2026-10-01T10:02:00.000Z');
  assert.notEqual(backtracked.run.id, afterChoiceA.run.id);
  assert.equal(backtracked.run.currentNodeId, startNode.id);
  assert.equal(backtracked.checkpoints.length, 0);

  const afterChoiceB = api.guestTrialSession.choose(
    backtracked.run.id,
    startNode.choices[1],
    '2026-10-01T10:03:00.000Z',
  );
  assert.equal(afterChoiceB.run.currentNodeId, startNode.choices[1].targetNodeId);
  assert.notEqual(afterChoiceB.run.currentNodeId, afterChoiceA.run.currentNodeId);

  // Native private store was never initialized or mutated during guest trial reading.
  assert.equal(api.isStorybookStoreReady(), false);
  assert.equal(openCenterCalls.length, 0);
});

test('login/connect preserves guest trial handoff and never silently overwrites existing personal saves', async (t) => {
  const { shell } = createMockShell('hosted-web');
  globalThis.document = { querySelector: () => shell, getElementById: () => ({}) };
  const unmount = api.mountStorybook(async () => {});
  t.after(() => {
    unmount();
    delete globalThis.document;
  });

  // Guest starts and advances a built-in trial story before signing in.
  const book = api.guestTrialSession.listBooks()[0];
  const chapter = book.package.playableChapters[0];
  const trialStart = api.guestTrialSession.startStory(book.id, '2026-10-01T11:00:00.000Z');
  const trialAdvanced = api.guestTrialSession.choose(
    trialStart.run.id,
    chapter.nodes[0].choices[0],
    '2026-10-01T11:01:00.000Z',
  );
  assert.equal(api.guestTrialSession.hasProgress(), true);

  // User signs in and connects: guest trial progress survives the guest -> signed-in transition.
  const controller = new AbortController();
  const scope = { viewKey: 'conn-1', signal: controller.signal, client: {}, features: {} };
  shell.snapshot = {
    identity: { status: 'signed-in', viewKey: 'alice', signal: controller.signal, user: null },
    runtime: {
      status: 'connected',
      scope,
    },
    busy: 'none',
    issue: null,
    revoked: false,
    view: { viewKey: 'view-1', scope },
  };
  shell.dispatchEvent(new Event('nimi:state-change'));

  assert.equal(api.getStorybookShellView().viewKey, JSON.stringify(['alice', 'view-1']));
  assert.equal(api.guestTrialSession.getActiveRun()?.run.id, trialAdvanced.run.id);

  // Personal storage already contains an existing saved run for the same book (on a different branch!).
  const personalStorage = makeFiles();
  await api.initializeStorybookStore(personalStorage);
  await api.saveImportedPackage(book);
  const existingPersonalRun = {
    ...structuredClone(trialStart),
    run: {
      ...structuredClone(trialStart.run),
      id: trialAdvanced.run.id, // Deliberately collide ID to prove adoption mints a fresh non-colliding ID!
      currentNodeId: chapter.nodes[0].choices[1].targetNodeId,
    },
    transcript: {
      ...structuredClone(trialStart.transcript),
      runId: trialAdvanced.run.id,
    },
  };
  await api.saveRun(existingPersonalRun);
  const beforePersonalSnapshot = structuredClone(api.getRun(existingPersonalRun.run.id));

  // Before the user makes a choice, nothing has overwritten personal saves.
  assert.equal(api.listRuns(book.id).length, 1);
  assert.deepEqual(api.getRun(existingPersonalRun.run.id), beforePersonalSnapshot);

  // User chooses "keep trial as a new footprint": a brand-new run ID is saved alongside the existing save.
  const adopted = await api.adoptGuestTrialRunIntoPersonalStore(trialAdvanced, {
    getImportedPackage: api.getImportedPackage,
    saveImportedPackage: api.saveImportedPackage,
    listRuns: api.listRuns,
    saveRun: api.saveRun,
    getBook: (id) => api.guestTrialSession.getBook(id),
    now: () => '2026-10-01T11:05:00.000Z',
  });

  assert.equal(adopted.packageSaved, false);
  assert.notEqual(adopted.run.run.id, existingPersonalRun.run.id);
  assert.equal(adopted.run.run.currentNodeId, trialAdvanced.run.currentNodeId);
  assert.equal(adopted.run.checkpoints?.length, 1);
  assert.equal(adopted.run.transcript.runId, adopted.run.run.id);
  assert.equal(api.listRuns(book.id).length, 2);
  // Existing personal save is 100% untouched.
  assert.deepEqual(api.getRun(existingPersonalRun.run.id), beforePersonalSnapshot);
});

test('on-demand runtime cancel and transient disconnect (retained: true) do not double-advance or wipe Studio edits', async (t) => {
  const { shell, requireCalls, openCenterCalls } = createMockShell('hosted-web');
  globalThis.document = { querySelector: () => shell, getElementById: () => ({}) };
  const unmount = api.mountStorybook(async () => {});
  t.after(() => {
    unmount();
    delete globalThis.document;
  });

  // 1) Guest demands AI improvisation -> requireNimiRuntime prompts Nimi Center; cancelling does not advance story.
  const book = api.guestTrialSession.listBooks()[0];
  const trialRun = api.guestTrialSession.startStory(book.id, '2026-10-01T12:00:00.000Z');
  const gateGuest = await api.requestStorybookRuntime({
    feature: 'AI 即兴对话',
    action: 'ai',
    slotId: 'main',
  });
  assert.equal(gateGuest.ok, false);
  assert.equal(gateGuest.prompted, true);
  assert.equal(requireCalls.length, 1);
  assert.equal(openCenterCalls.length, 1);
  assert.equal(api.guestTrialSession.getRun(trialRun.run.id)?.run.currentNodeId, trialRun.run.currentNodeId);
  assert.equal(api.guestTrialSession.getRun(trialRun.run.id)?.checkpoints?.length, 0);

  // 2) Signed-in user starts a run and edits a Studio draft, then experiences a transient disconnect (retained: true).
  const controller1 = new AbortController();
  const scope1 = { viewKey: 'conn-1', signal: controller1.signal, client: {}, features: {} };
  shell.snapshot = {
    identity: { status: 'signed-in', viewKey: 'alice', signal: controller1.signal, user: null },
    runtime: { status: 'connected', scope: scope1 },
    busy: 'none',
    issue: null,
    revoked: false,
    view: { viewKey: 'view-1', scope: scope1 },
  };
  shell.dispatchEvent(
    new CustomEvent('nimi:scope-change', {
      detail: { scope: scope1, viewKey: 'view-1', retained: false, reason: 'connected' },
    }),
  );

  const storage = makeFiles();
  await api.initializeStorybookStore(storage);
  await api.saveImportedPackage(book);
  const personalRun = structuredClone(trialRun);
  await api.saveRun(personalRun);

  const studioEditor = api.sharedEditorSession(
    'work:doc-1',
    () => '{"title":"Initial"}',
    (text) => api.saveWorkDraft('doc-1', text),
  );
  await studioEditor.update(() => '{"title":"Saved Before Drop"}');

  // Simulate transient disconnect with retained: true (view stays 'view-1').
  controller1.abort();
  shell.snapshot = {
    identity: { status: 'signed-in', viewKey: 'alice', signal: new AbortController().signal, user: null },
    runtime: { status: 'disconnected' },
    busy: 'none',
    issue: null,
    revoked: false,
    view: { viewKey: 'view-1', scope: null },
  };
  shell.dispatchEvent(
    new CustomEvent('nimi:scope-change', {
      detail: { scope: null, viewKey: 'view-1', retained: true, reason: 'transient-disconnect' },
    }),
  );
  shell.dispatchEvent(
    new CustomEvent('nimi:disconnected', { detail: { manual: false, retained: true } }),
  );

  // Private viewKey and Studio editor survive transient disconnect; unsaved edit is retained in buffer.
  assert.equal(api.getStorybookShellView().viewKey, JSON.stringify(['alice', 'view-1']));
  await assert.rejects(studioEditor.update(() => '{"title":"Unsaved During Drop"}'));
  assert.equal(studioEditor.getSnapshot().value, '{"title":"Unsaved During Drop"}');

  // Attempting a branch choice while disconnected is gated without advancing the story.
  const gateDisconnected = await api.requestStorybookRuntime({
    feature: '保存故事进度',
    action: 'storage',
  });
  assert.equal(gateDisconnected.ok, false);
  assert.equal(gateDisconnected.reason, 'disconnected');
  assert.equal(api.getRun(personalRun.run.id)?.run.currentNodeId, personalRun.run.currentNodeId);
  assert.equal(api.getRun(personalRun.run.id)?.checkpoints?.length, 0);

  // Reconnect on the same retained view: Studio unsaved edit is still intact, and one advance advances once.
  const controller2 = new AbortController();
  const scope2 = { viewKey: 'conn-2', signal: controller2.signal, client: {}, features: {} };
  shell.snapshot = {
    identity: { status: 'signed-in', viewKey: 'alice', signal: controller2.signal, user: null },
    runtime: { status: 'connected', scope: scope2 },
    busy: 'none',
    issue: null,
    revoked: false,
    view: { viewKey: 'view-1', scope: scope2 },
  };
  shell.dispatchEvent(
    new CustomEvent('nimi:scope-change', {
      detail: { scope: scope2, viewKey: 'view-1', retained: true, reason: 'connected' },
    }),
  );
  await api.initializeStorybookStore(storage);
  assert.equal(
    api.sharedEditorSession('work:doc-1', () => 'fallback', async () => {}).getSnapshot().value,
    '{"title":"Unsaved During Drop"}',
  );
  await studioEditor.flush();
  assert.equal(api.getWorkDraft('doc-1')?.text, '{"title":"Unsaved During Drop"}');

  const chapter = book.package.playableChapters[0];
  const advancedOnce = api.advanceStory(
    api.getRun(personalRun.run.id),
    chapter,
    chapter.nodes[0].choices[0],
    '2026-10-01T12:05:00.000Z',
  );
  await api.saveRun(advancedOnce);
  assert.equal(api.getRun(personalRun.run.id)?.checkpoints?.length, 1);
  assert.equal(api.getRun(personalRun.run.id)?.run.currentNodeId, chapter.nodes[0].choices[0].targetNodeId);
});

test('sign-out, revoke, and account switch (retained: false) cleanly clear private views and caches', async (t) => {
  const { shell } = createMockShell('hosted-web');
  globalThis.document = { querySelector: () => shell, getElementById: () => ({}) };
  const unmount = api.mountStorybook(async () => {});
  t.after(() => {
    unmount();
    delete globalThis.document;
  });

  const connectAccount = async (account, viewKey, connKey) => {
    const controller = new AbortController();
    const scope = { viewKey: connKey, signal: controller.signal, client: {}, features: {} };
    shell.snapshot = {
      identity: { status: 'signed-in', viewKey: account, signal: controller.signal, user: null },
      runtime: { status: 'connected', scope },
      busy: 'none',
      issue: null,
      revoked: false,
      view: { viewKey, scope },
    };
    shell.dispatchEvent(
      new CustomEvent('nimi:scope-change', {
        detail: { scope, viewKey, retained: false, reason: 'connected' },
      }),
    );
    await api.initializeStorybookStore(makeFiles());
  };

  // Populate Alice's private store and Studio editor.
  await connectAccount('alice', 'view-a', 'conn-a');
  await api.saveWorkDraft('secret-doc', '{"title":"Alice Secret Draft"}');
  const aliceEditor = api.sharedEditorSession('work:secret-doc', () => 'alice', async () => {});
  await aliceEditor.update(() => 'alice private edit');
  assert.equal(api.isStorybookStoreReady(), true);
  assert.equal(api.getWorkDraft('secret-doc')?.text, '{"title":"Alice Secret Draft"}');

  // 1) Sign-out (retained: false) clears private records, editors, and viewKey; ProductArea falls back to clean guest shelf.
  shell.snapshot = {
    identity: { status: 'signed-out' },
    runtime: { status: 'disconnected', reason: 'signed-out' },
    busy: 'none',
    issue: null,
    revoked: false,
    view: null,
  };
  shell.dispatchEvent(
    new CustomEvent('nimi:scope-change', {
      detail: { scope: null, viewKey: null, retained: false, reason: 'signed-out' },
    }),
  );
  assert.equal(api.getStorybookShellView().viewKey, undefined);
  assert.equal(api.isStorybookStoreReady(), false);
  assert.throws(() => api.getWorkDraft('secret-doc'), /内容库尚未打开/);
  assert.notEqual(
    api.sharedEditorSession('work:secret-doc', () => 'clean', async () => {}),
    aliceEditor,
  );
  const guestHtmlAfterSignOut = renderToStaticMarkup(createElement(api.ProductArea));
  assert.match(guestHtmlAfterSignOut, /data-mode="guest"/);
  assert.doesNotMatch(guestHtmlAfterSignOut, /Alice Secret Draft/);

  // 2) Reconnect as Alice, then revoke -> private views and caches clear and ProductArea renders empty.
  await connectAccount('alice', 'view-a2', 'conn-a2');
  await api.saveWorkDraft('revoked-doc', '{"title":"Revoked Draft"}');
  shell.snapshot = {
    identity: { status: 'signed-in', viewKey: 'alice', signal: new AbortController().signal, user: null },
    runtime: { status: 'disconnected' },
    busy: 'none',
    issue: { area: 'runtime', message: 'Revoked', reasonCode: 'SESSION_REVOKED' },
    revoked: true,
    view: null,
  };
  shell.dispatchEvent(new CustomEvent('nimi:revoked', { detail: { reasonCode: 'SESSION_REVOKED' } }));
  assert.equal(api.getStorybookShellView().viewKey, undefined);
  assert.equal(api.getStorybookShellView().snapshot.revoked, true);
  assert.equal(api.isStorybookStoreReady(), false);
  assert.equal(renderToStaticMarkup(createElement(api.ProductArea)), '');

  // 3) Connect as Alice then switch to Bob -> Alice's private caches are wiped cleanly.
  await connectAccount('alice', 'view-a3', 'conn-a3');
  await api.saveWorkDraft('alice-only', '{"title":"Only Alice"}');
  await connectAccount('bob', 'view-b1', 'conn-b1');
  assert.equal(api.getStorybookShellView().viewKey, JSON.stringify(['bob', 'view-b1']));
  assert.equal(api.getWorkDraft('alice-only'), null);
});

test('a pre-existing revocation hides the guest shelf on first mount, until the shell clears it', t => {
  const { shell } = createMockShell('managed-web');
  shell.snapshot = { ...shell.snapshot, revoked: true };
  globalThis.document = { querySelector: () => shell, getElementById: () => ({}) };
  const unmount = api.mountStorybook(async () => {});
  t.after(() => { unmount(); delete globalThis.document; });
  assert.equal(renderToStaticMarkup(createElement(api.ProductArea)), '');
  shell.snapshot = { ...shell.snapshot, revoked: false };
  shell.dispatchEvent(new Event('nimi:state-change'));
  assert.match(renderToStaticMarkup(createElement(api.ProductArea)), /data-mode="guest"/);
});
