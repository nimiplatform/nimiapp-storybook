import React from 'react';
import { createRoot } from 'react-dom/client';
import { getNimiShell, waitForNimiShell, type NimiShellElement } from '@nimiplatform/app-shell';
import { NimiThemeProvider, NimiToaster, TooltipProvider } from '@nimiplatform/kit/ui';
import { bindStorybookShell, notifyStorybookShellChanged } from './infra/storybook-nimi-client.js';
import { useAppStore } from './app-shell/app-store.js';
import { detachStorybookStore, resetStorybookStore } from '../storybook/store/native-repository.js';
import { resetStorybookEditors } from '../storybook/store/editor-session.js';
import { resetStorybookExperiences } from '../storybook/ai/storybook-experience.js';
import { App } from './App.js';
import '../styles.css';
import { bindStorybookFileDelivery, type StorybookFileDelivery } from './infra/storybook-file-delivery.js';

const SHELL_EVENTS = [
  'nimi:state-change',
  'nimi:scope-change',
  'nimi:slot-change',
  'nimi:disconnected',
  'nimi:revoked',
] as const;

// @nimi-authority: rule.storybook.ia.r006
export function mountStorybook(fileDelivery: StorybookFileDelivery) {
  const unbindFileDelivery = bindStorybookFileDelivery(fileDelivery);
  let identityKey: string | undefined;
  let connectionKey: string | undefined;
  let disposed = false;
  let boundShell: NimiShellElement | null = null;
  const controller = new AbortController();

  const project = (shell: NimiShellElement) => {
    const state = shell.snapshot;
    const nextIdentity = state.identity.status === 'signed-in' ? state.identity.viewKey : undefined;
    const nextConnection = state.runtime.status === 'connected' ? state.runtime.scope.viewKey : undefined;
    if (identityKey !== nextIdentity) {
      resetStorybookStore();
      resetStorybookEditors();
      resetStorybookExperiences();
    } else if (connectionKey !== nextConnection) {
      detachStorybookStore();
    }
    identityKey = nextIdentity;
    connectionKey = nextConnection;
    const store = useAppStore.getState();
    if (nextConnection) store.setAuthSession();
    else store.clearAuthSession(state.issue?.reasonCode ?? 'runtime-disconnected', 'connect_runtime');
    store.setBootstrapReady(state.identity.status !== 'checking');
    store.setBootstrapError(state.issue?.message ?? null);
    notifyStorybookShellChanged();
  };

  const handleShellEvent = () => {
    if (!disposed && boundShell) project(boundShell);
  };

  const attachShell = (shell: NimiShellElement) => {
    if (disposed || boundShell === shell) return;
    boundShell = shell;
    bindStorybookShell(shell);
    for (const eventName of SHELL_EVENTS) {
      shell.addEventListener(eventName, handleShellEvent);
    }
    project(shell);
  };

  const existing = getNimiShell();
  if (existing?.ready) {
    attachShell(existing);
  } else {
    void waitForNimiShell({ signal: controller.signal }).then(attachShell, () => undefined);
  }

  const root = createRoot(document.getElementById('root')!);
  root.render(
    <React.StrictMode>
      <NimiThemeProvider>
        <TooltipProvider>
          <App />
          <NimiToaster />
        </TooltipProvider>
      </NimiThemeProvider>
    </React.StrictMode>,
  );

  return () => {
    disposed = true;
    controller.abort();
    if (boundShell) {
      for (const eventName of SHELL_EVENTS) {
        boundShell.removeEventListener(eventName, handleShellEvent);
      }
      boundShell = null;
    }
    bindStorybookShell(null);
    root.unmount();
    unbindFileDelivery();
    resetStorybookStore();
    resetStorybookEditors();
    resetStorybookExperiences();
  };
}
