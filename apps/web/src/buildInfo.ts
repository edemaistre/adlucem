declare const __ADLUCEM_BUILD__: string;

/** Version and commit of this build ("0.1.1+abc1234"), or "dev" outside a release build. Set by ADLUCEM_BUILD at build time (vite.config.ts). */
export const BUILD: string = typeof __ADLUCEM_BUILD__ === 'string' ? __ADLUCEM_BUILD__ : 'dev';
