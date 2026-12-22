import { useStorybookShell } from '../app-shell/use-storybook-shell.js';
import { StorybookApp } from '../../storybook/ui/storybook-app.js';

export function ProductArea() {
  const { viewKey, snapshot } = useStorybookShell();
  if (snapshot.revoked) return null;
  if (!viewKey) return <StorybookApp key="guest-trial" mode="guest" />;
  return <StorybookApp key={viewKey} mode="personal" />;
}
