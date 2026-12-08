import { mountStorybook } from './shell/mount-storybook.js';
import { downloadStorybookFile } from './shell/infra/storybook-file-delivery.js';

const dispose = mountStorybook(downloadStorybookFile);
if (import.meta.hot) import.meta.hot.dispose(dispose);
