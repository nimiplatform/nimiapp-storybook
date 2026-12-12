import {
  type NimiAppSessionSnapshot,
  type NimiShellElement,
} from '@nimiplatform/app-shell';
import type { NimiAppRuntimeClient } from '@nimiplatform/sdk';

export type StorybookShellView = Readonly<{
  snapshot: NimiAppSessionSnapshot;
  viewKey: string | undefined;
}>;

const DEFAULT_DISCONNECTED_SNAPSHOT: NimiAppSessionSnapshot = Object.freeze({
  identity: { status: 'signed-out' as const },
  runtime: { status: 'disconnected' as const },
  busy: 'none' as const,
  issue: null,
  pendingRevocation: false,
  webView: null,
});

let boundShell: NimiShellElement | null = null;
const listeners = new Set<() => void>();

export function storybookViewKey(shell: NimiShellElement): string | undefined {
  const { identity, webView } = shell.snapshot;
  if (identity.status !== 'signed-in' || shell.snapshot.pendingRevocation) return undefined;
  if (shell.bootstrap.carrier !== 'hosted-web') return identity.viewKey;
  return webView ? JSON.stringify([identity.viewKey, webView.viewKey]) : undefined;
}

function readView(): StorybookShellView {
  const shell = boundShell;
  return Object.freeze({
    snapshot: shell?.snapshot ?? DEFAULT_DISCONNECTED_SNAPSHOT,
    viewKey: shell ? storybookViewKey(shell) : undefined,
  });
}

let cachedView: StorybookShellView = readView();

function emitChange(): void {
  cachedView = readView();
  for (const listener of listeners) listener();
}

export function bindStorybookShell(shell: NimiShellElement | null): void {
  boundShell = shell;
  emitChange();
}

export function notifyStorybookShellChanged(): void {
  emitChange();
}

export function getStorybookShellView(): StorybookShellView {
  return cachedView;
}

export function getStorybookShellSnapshot(): NimiAppSessionSnapshot {
  return boundShell?.snapshot ?? DEFAULT_DISCONNECTED_SNAPSHOT;
}

export function subscribeStorybookShell(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getStorybookNimiClient(): NimiAppRuntimeClient {
  const runtime = getStorybookShellSnapshot().runtime;
  if (runtime.status !== 'connected') throw new Error('请先连接 Nimi，以访问内容库和 AI。');
  runtime.scope.signal.throwIfAborted();
  return runtime.scope.client;
}
