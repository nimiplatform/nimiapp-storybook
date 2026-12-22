import {
  requireNimiRuntime,
  type NimiAppSessionSnapshot,
  type NimiRequireRuntimeResult,
  type NimiShellElement,
  type NimiShellRequireRuntimeOptions,
} from '@nimiplatform/app-shell';
import type { NimiAppRuntimeClient } from '@nimiplatform/sdk';

type StorybookSnapshot = Pick<NimiAppSessionSnapshot, 'identity' | 'issue' | 'view' | 'revoked'>;

export type StorybookShellView = Readonly<{
  snapshot: StorybookSnapshot;
  viewKey: string | undefined;
}>;

const DEFAULT_DISCONNECTED_SNAPSHOT: StorybookSnapshot = Object.freeze({
  identity: { status: 'signed-out' as const },
  issue: null,
  revoked: false,
  view: null,
});

let boundShell: NimiShellElement | null = null;
const listeners = new Set<() => void>();

export function storybookViewKey({ identity, view, revoked }: StorybookSnapshot): string | undefined {
  if (revoked || identity.status !== 'signed-in' || !view) return undefined;
  return JSON.stringify([identity.viewKey, view.viewKey]);
}

function readView(): StorybookShellView {
  const shell = boundShell;
  const snapshot = shell?.snapshot ?? DEFAULT_DISCONNECTED_SNAPSHOT;
  return Object.freeze({
    snapshot,
    viewKey: storybookViewKey(snapshot),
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

export function getStorybookShellSnapshot(): StorybookSnapshot {
  return boundShell?.snapshot ?? DEFAULT_DISCONNECTED_SNAPSHOT;
}

export function subscribeStorybookShell(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isStorybookConnected(): boolean {
  const scope = getStorybookShellSnapshot().view?.scope;
  return !!scope && !scope.signal.aborted;
}

export async function requestStorybookRuntime(
  options: NimiShellRequireRuntimeOptions = {},
): Promise<NimiRequireRuntimeResult> {
  return requireNimiRuntime({ ...options, timeoutMs: 1500 });
}

export function getStorybookNimiClient(): NimiAppRuntimeClient {
  const scope = getStorybookShellSnapshot().view?.scope;
  if (!scope) throw new Error('请先连接 Nimi，以访问内容库和 AI。');
  scope.signal.throwIfAborted();
  return scope.client;
}
