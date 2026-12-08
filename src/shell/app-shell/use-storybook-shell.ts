import { useSyncExternalStore } from 'react';
import {
  getStorybookShellView,
  subscribeStorybookShell,
  type StorybookShellView,
} from '../infra/storybook-nimi-client.js';

export function useStorybookShell(): StorybookShellView {
  return useSyncExternalStore(
    subscribeStorybookShell,
    getStorybookShellView,
    getStorybookShellView,
  );
}
