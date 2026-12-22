import React from 'react';
import { createRoot } from 'react-dom/client';
import {
  getNimiShell,
  waitForNimiShell,
  type NimiShellElement,
} from '@nimiplatform/app-shell';
import { NimiThemeProvider, NimiToaster, TooltipProvider } from '@nimiplatform/kit/ui';
import {
  bindStorybookShell,
  notifyStorybookShellChanged,
  storybookViewKey,
} from './infra/storybook-nimi-client.js';
import { detachStorybookStore, resetStorybookStore } from '../storybook/store/native-repository.js';
import { resetStorybookEditors } from '../storybook/store/editor-session.js';
import { resetGuestTrialSession } from '../storybook/store/guest-trial-session.js';
import { resetStorybookExperiences } from '../storybook/ai/storybook-experience.js';
import { App } from './App.js';
import '../styles.css';
import { bindStorybookFileDelivery, type StorybookFileDelivery } from './infra/storybook-file-delivery.js';

const SHELL_EVENTS = [
  'nimi:state-change',
  'nimi:scope-change',
  'nimi:disconnected',
  'nimi:revoked',
] as const;

// @nimi-authority: rule.storybook.ia.r006
export function mountStorybook(fileDelivery: StorybookFileDelivery) {
  const unbindFileDelivery = bindStorybookFileDelivery(fileDelivery);
  let viewKey: string | undefined;
  let connectionKey: string | undefined;
  let disposed = false;
  let boundShell: NimiShellElement | null = null;
  const controller = new AbortController();

  const project = (shell: NimiShellElement) => {
    const state = shell.snapshot;
    const nextViewKey = storybookViewKey(state);
    const nextConnection = state.view?.scope?.viewKey;
    if (state.revoked || viewKey !== nextViewKey) {
      resetStorybookStore();
      resetStorybookEditors();
      resetStorybookExperiences();
      if (state.revoked || viewKey !== undefined) {
        resetGuestTrialSession();
      }
    } else if (connectionKey !== nextConnection) {
      detachStorybookStore();
    }
    viewKey = nextViewKey;
    connectionKey = nextConnection;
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
    resetGuestTrialSession();
  };
}
