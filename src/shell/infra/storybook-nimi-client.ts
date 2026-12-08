import {
  getNimiShell,
  type NimiAppSessionSnapshot,
  type NimiShellElement,
  type NimiShellSlotState,
} from '@nimiplatform/app-shell';
import type { NimiAppRuntimeClient } from '@nimiplatform/sdk';
import { STORYBOOK_MAIN_AI_SLOT_ID } from '../ai/storybook-ai-requirements.ts';

export type StorybookShellView = Readonly<{
  shell: NimiShellElement | null;
  snapshot: NimiAppSessionSnapshot;
  mainSlot: NimiShellSlotState | null;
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

function readView(): StorybookShellView {
  const shell = boundShell ?? getNimiShell();
  return Object.freeze({
    shell,
    snapshot: shell?.snapshot ?? DEFAULT_DISCONNECTED_SNAPSHOT,
    mainSlot: shell?.getSlotState(STORYBOOK_MAIN_AI_SLOT_ID) ?? null,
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

export function getStorybookShell(): NimiShellElement | null {
  return boundShell ?? getNimiShell();
}

export function getStorybookShellView(): StorybookShellView {
  return cachedView;
}

export function getStorybookShellSnapshot(): NimiAppSessionSnapshot {
  return getStorybookShell()?.snapshot ?? DEFAULT_DISCONNECTED_SNAPSHOT;
}

export function getStorybookSlotState(slotId = STORYBOOK_MAIN_AI_SLOT_ID): NimiShellSlotState | null {
  return getStorybookShell()?.getSlotState(slotId) ?? null;
}

export function openStorybookModelDrawer(slotId = STORYBOOK_MAIN_AI_SLOT_ID): void {
  getStorybookShell()?.openModelDrawer(slotId);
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
