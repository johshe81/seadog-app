import type { StorybookConfig } from '@storybook/react-vite';

const config: StorybookConfig = {
  stories: ['../src/**/*.stories.@(js|jsx|mjs|ts|tsx)'],
  addons: ['@storybook/addon-docs', '@storybook/addon-mcp'],
  framework: '@storybook/react-vite',
  features: { componentsManifest: true },
  // Storybook inherits vite.config.ts; the app's proxy targets would send its requests back to itself.
  viteFinal: config => ({ ...config, server: { ...config.server, proxy: undefined } }),
};

export default config;
