/**
 * Bridge to the feature modules under src/modules/ (view3d, offline, watch, install). They are discovered with
 * import.meta.glob so the shell builds and runs whether a module exists yet or not, and so three.js stays in a
 * lazy chunk. Catalogue fragments are merged into the global catalogue at start.
 */
import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { DialDocument } from '@adlucem/document';
import type { BuildInstallInfo } from '@adlucem/exporters';
import { registerCatalog, type CatalogFragment, type TFunction } from '../i18n/index.ts';

export interface ModuleViewProps {
  doc: DialDocument;
  instantMs: number;
  t: TFunction;
  /** Layers hidden in the 2D view; the 3D view follows them. */
  hiddenLayers?: readonly string[];
}

type Mod = Record<string, unknown>;

const eagerWatch = import.meta.glob<Mod>('../modules/watch/index.ts', { eager: true });
const eagerInstall = import.meta.glob<Mod>('../modules/install/index.ts', { eager: true });
const lazyView3d = import.meta.glob<Mod>('../modules/view3d/index.ts');
const lazyOffline = import.meta.glob<Mod>('../modules/offline/index.ts');

const first = <T,>(o: Record<string, T>): T | undefined => Object.values(o)[0];

const watchMod = first(eagerWatch);
const installMod = first(eagerInstall);

function fragmentsOf(mod: Mod | undefined): CatalogFragment[] {
  if (!mod) return [];
  const out: CatalogFragment[] = [];
  for (const name of ['catalog', 'watchCatalog', 'installCatalog', 'view3dCatalog', 'offlineCatalog']) {
    const f = mod[name] as CatalogFragment | undefined;
    if (f && typeof f === 'object' && 'en' in f) out.push(f);
  }
  return out;
}

/** Merge the catalogue fragments of the eagerly loaded modules. Fragments of lazy modules are merged when they load. */
export function registerModuleCatalogs(): void {
  for (const m of [watchMod, installMod]) for (const f of fragmentsOf(m)) registerCatalog(f);
}

export const WatchPanel = (watchMod?.['WatchPanel'] as ComponentType<ModuleViewProps> | undefined) ?? null;

export type InstallBuilder = (doc: DialDocument, opts: { language: DialDocument['layout']['language']; instantMs: number }) => BuildInstallInfo;
export const buildInstallInfo = (installMod?.['buildInstallInfo'] as InstallBuilder | undefined) ?? null;

const view3dLoader = first(lazyView3d);
export const hasView3d = view3dLoader !== undefined;

/** Lazy 3D view; the dynamic import also merges the module's catalogue fragment. */
export const View3D: LazyExoticComponent<ComponentType<ModuleViewProps>> | null = view3dLoader
  ? lazy(async () => {
      const m = await view3dLoader();
      for (const f of fragmentsOf(m)) registerCatalog(f);
      const comp = (m['View3D'] ?? m['default']) as ComponentType<ModuleViewProps>;
      return { default: comp };
    })
  : null;

/** Register the service worker (production build only). */
export async function registerOfflineIfAvailable(): Promise<'registered' | 'unsupported' | 'failed' | 'absent'> {
  const loader = first(lazyOffline);
  if (!loader) return 'absent';
  try {
    const m = await loader();
    for (const f of fragmentsOf(m)) registerCatalog(f);
    const fn = m['registerOffline'] as (() => Promise<'registered' | 'unsupported' | 'failed'>) | undefined;
    return fn ? await fn() : 'absent';
  } catch {
    return 'failed';
  }
}
