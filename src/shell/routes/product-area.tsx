import { useStorybookShell } from '../app-shell/use-storybook-shell.js';
import { StorybookApp } from '../../storybook/ui/storybook-app.js';

export function ProductArea() {
  const { snapshot } = useStorybookShell();
  return snapshot.identity.status === 'signed-in'
    ? <StorybookApp key={snapshot.identity.viewKey} />
    : null;
}
