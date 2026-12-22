import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

// The real shell subscription, store and editor lifecycle run without rendering.
const { outputFiles } = await build({
  stdin: {
    contents: [
      './src/shell/mount-storybook.tsx', './src/shell/infra/storybook-nimi-client.ts',
      './src/storybook/store/editor-session.ts', './src/storybook/store/native-repository.ts',
      './src/storybook/ui/model-recovery.tsx',
    ].map(path => 'export * from "' + path + '";').join('\n'),
    resolveDir: process.cwd(),
  },
  bundle: true, platform: 'node', format: 'esm', write: false, jsx: 'automatic',
  plugins: [{ name: 'no-render', setup(builder) {
    builder.onResolve({ filter: /^(react-dom\/client|@nimiplatform\/kit\/ui|\.\/App\.js|.*\.css|.*\/storybook-experience\.js)$/ },
      args => ({ path: args.path, namespace: 'fixture' }));
    builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
      contents: [
        'export const createRoot = () => ({ render() {}, unmount() {} });',
        'export const NimiThemeProvider = "div", NimiToaster = "div", TooltipProvider = "div", App = "div";',
        'export function resetStorybookExperiences() {}',
      ].join('\n'),
    }));
  } }],
});
globalThis.document = { querySelector: () => ({ ready: false }) };
const api = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));

delete globalThis.document;

test('an unregistered shell element exposes no view before a ready shell is bound', () => {
  assert.equal(api.getStorybookShellView().viewKey, undefined);
});

test('slot changes and retained recovery preserve the editor, while source, identity and view retirement clear it', async t => {
  const calls = [];
  const shell = Object.assign(new EventTarget(), {
    ready: true, bootstrap: { carrier: 'hosted-web' },
    openCenter: target => calls.push(target),
  });
  function project(identity, viewKey, connection) {
    const scope = connection ? { viewKey: connection } : null;
    shell.snapshot = {
      identity: identity ? { status: 'signed-in', viewKey: identity } : { status: 'signed-out' },
      runtime: scope ? { status: 'connected', scope } : { status: 'disconnected' },
      revoked: false,
      view: viewKey ? { viewKey, scope } : null,
    };
    shell.dispatchEvent(new Event('nimi:state-change'));
  }
  project('alice', 'first', 'connection-1');
  globalThis.document = { querySelector: () => shell, getElementById: () => ({}) };
  const unmount = api.mountStorybook(async () => {});
  t.after(() => { unmount(); delete globalThis.document; });
  const openEditor = () => api.sharedEditorSession('story', () => 'empty', async () => {});
  const editor = openEditor();
  await api.initializeStorybookStore({ list: async () => [] });
  const verifyFirstConnection = api.captureStorybookWriteScope();
  await editor.update(() => 'draft');
  assert.equal(api.ModelRecovery({ reason: 'runtime-not-ready' }), null);
  const recovery = api.ModelRecovery({ reason: 'ai-binding-missing' });
  const states = [];
  const unsubscribe = api.watchTextModelChanges(recovery.props.shell, value => states.push(value));
  const change = (slotId, posture) => shell.dispatchEvent(new CustomEvent('nimi:slot-change', {
    detail: { slotId, slot: { slotId, source: posture === 'not-configured' ? 'unset' : 'local', posture } },
  }));
  recovery.props.children.props.onClick();
  change('voice', 'local-configured');
  assert.deepEqual(states, []);
  change('main', 'local-configured');
  assert.deepEqual(states, [true]);
  change('main', 'blocked');
  change('main', 'not-configured');
  assert.deepEqual(states, [true, false, false]);
  recovery.props.children.props.onClick();
  unsubscribe();
  change('main', 'local-configured');
  assert.equal(states.length, 3);
  assert.equal(openEditor().getSnapshot().value, 'draft');
  assert.deepEqual(calls, Array(2).fill({ section: 'models', slotId: 'main' }));
  verifyFirstConnection();
  project('alice', 'first', null);
  assert.throws(verifyFirstConnection);
  await assert.rejects(editor.update(() => 'unsaved'));
  project('alice', 'first', 'connection-2');
  assert.equal(openEditor().getSnapshot().value, 'unsaved');
  project('alice', 'second', 'connection-3');
  assert.equal(openEditor().getSnapshot().value, 'empty');
  await assert.rejects(editor.flush());
  const second = openEditor();
  project('bob', 'second', 'connection-4');
  assert.notEqual(openEditor(), second);
  project('bob', null, null);
  assert.equal(api.getStorybookShellView().viewKey, undefined);
  project(null, null, null);
  assert.equal(api.getStorybookShellView().viewKey, undefined);
});
