import {
  NIMI_CONNECTION_REQUIRED_REASON_CODE,
  getNimiShell,
  requireNimiRuntime,
  type NimiAppSessionSnapshot,
  type NimiRequireRuntimeResult,
  type NimiShellElement,
  type NimiShellRequireRuntimeOptions,
} from '@nimiplatform/app-shell';
import type { NimiAppRuntimeClient } from '@nimiplatform/sdk';

export type StorybookShellView = Readonly<{
  snapshot: NimiAppSessionSnapshot;
  viewKey: string | undefined;
  revoked: boolean;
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
let revokedLatch = false;
const listeners = new Set<() => void>();

export function storybookViewKey(shell: NimiShellElement): string | undefined {
  const { identity, webView } = shell.snapshot;
  if (revokedLatch || identity.status !== 'signed-in' || shell.snapshot.pendingRevocation) return undefined;
  if (shell.bootstrap.carrier !== 'hosted-web') return identity.viewKey;
  return webView ? JSON.stringify([identity.viewKey, webView.viewKey]) : undefined;
}

function readView(): StorybookShellView {
  const shell = boundShell;
  const snapshot = shell?.snapshot ?? DEFAULT_DISCONNECTED_SNAPSHOT;
  return Object.freeze({
    snapshot,
    viewKey: shell ? storybookViewKey(shell) : undefined,
    revoked: revokedLatch || Boolean(snapshot.pendingRevocation),
  });
}

let cachedView: StorybookShellView = readView();

function emitChange(): void {
  cachedView = readView();
  for (const listener of listeners) listener();
}

export function markStorybookShellRevoked(revoked: boolean): void {
  revokedLatch = revoked;
}

export function bindStorybookShell(shell: NimiShellElement | null): void {
  boundShell = shell;
  if (!shell) revokedLatch = false;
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

export function isStorybookConnected(): boolean {
  const runtime = getStorybookShellSnapshot().runtime;
  return runtime.status === 'connected' && !runtime.scope.signal?.aborted;
}

export async function requestStorybookRuntime(
  options: NimiShellRequireRuntimeOptions = {},
): Promise<NimiRequireRuntimeResult> {
  const shell = boundShell ?? getNimiShell();
  if (shell?.ready) {
    if (typeof shell.requireRuntime === 'function') {
      if (getNimiShell() === shell) {
        return requireNimiRuntime({ ...options, timeoutMs: 1500 });
      }
      return shell.requireRuntime(options);
    }
    const state = shell.snapshot;
    if (
      state.identity.status === 'signed-in'
      && state.runtime.status === 'connected'
      && !state.pendingRevocation
      && !revokedLatch
      && !state.runtime.scope.signal?.aborted
    ) {
      return Object.freeze({ ok: true as const, scope: state.runtime.scope });
    }
    const slotId = options.slotId?.trim() || undefined;
    if (!options.silent && typeof shell.openCenter === 'function') {
      const prompt = {
        ...(options.feature ? { feature: options.feature } : {}),
        ...(options.action ? { action: options.action } : {}),
        ...(slotId ? { slotId } : {}),
      };
      shell.openCenter(
        slotId && state.runtime.status === 'connected'
          ? { section: 'models', slotId, prompt }
          : { section: 'account', prompt },
      );
    }
    return Object.freeze({
      ok: false as const,
      reason: revokedLatch || state.pendingRevocation
        ? 'revoked'
        : state.identity.status === 'signed-in'
          ? 'disconnected'
          : 'signed-out',
      reasonCode: NIMI_CONNECTION_REQUIRED_REASON_CODE,
      prompted: !options.silent,
      ...(slotId ? { slotId } : {}),
    });
  }
  return requireNimiRuntime({ ...options, timeoutMs: 1500 });
}

export function getStorybookNimiClient(): NimiAppRuntimeClient {
  const runtime = getStorybookShellSnapshot().runtime;
  if (runtime.status !== 'connected') throw new Error('请先连接 Nimi，以访问内容库和 AI。');
  runtime.scope.signal.throwIfAborted();
  return runtime.scope.client;
}
