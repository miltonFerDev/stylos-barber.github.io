import { defineConfig } from 'astro/config';

import tailwind from '@astrojs/tailwind';
import react from '@astrojs/react';
import vercel from '@astrojs/vercel';

// Id de build: cambia en cada deploy. Se usa en /finanzas para avisar refrescos.
const BUILD_ID = Date.now().toString(36);

// https://astro.build/config
export default defineConfig({
  integrations: [tailwind(), react()],
  site: 'https://stylosbarber.com.ar',
  adapter: vercel(),
  vite: {
    define: {
      __FINANZAS_BUILD_ID__: JSON.stringify(BUILD_ID)
    }
  }
});


