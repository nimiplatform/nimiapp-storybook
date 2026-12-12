import { useStorybookShell } from '../app-shell/use-storybook-shell.js';
import { StorybookApp } from '../../storybook/ui/storybook-app.js';

export function ProductArea() {
  const { viewKey } = useStorybookShell();
  return viewKey ? <StorybookApp key={viewKey} /> : null;
}
