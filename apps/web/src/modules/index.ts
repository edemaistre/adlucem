/** Entry point of the independent feature modules. The shell reaches view3d and offline lazily through src/state/modules.ts. */
export { explainWatchDifference, equationOfTimeTable, WatchPanel, watchCatalog } from './watch/index.ts';
export type { WatchExplanation, WatchPart, EquationOfTimeRow } from './watch/index.ts';
export { buildInstallInfo, installCatalog, styleAngleDeg, localApparentNoon } from './install/index.ts';
export type { InstallSheetInfo, InstallInfoOptions } from './install/index.ts';
export { default as View3D, sceneDescription, view3dCatalog } from './view3d/index.ts';
export type { SceneDescription } from './view3d/index.ts';
export { registerOffline, offlineCatalog } from './offline/index.ts';
export type { OfflineResult } from './offline/index.ts';
export type { TFunction } from './types.ts';

import { watchCatalog } from './watch/index.ts';
import { installCatalog } from './install/index.ts';
import { view3dCatalog } from './view3d/index.ts';
import { offlineCatalog } from './offline/index.ts';
import type { CatalogFragment } from './types.ts';

/** All catalogue fragments of the modules merged into one { en, fr, es, de, it }. */
export const catalogs: CatalogFragment = {
  en: { ...watchCatalog.en, ...installCatalog.en, ...view3dCatalog.en, ...offlineCatalog.en },
  fr: { ...watchCatalog.fr, ...installCatalog.fr, ...view3dCatalog.fr, ...offlineCatalog.fr },
  es: { ...watchCatalog.es, ...installCatalog.es, ...view3dCatalog.es, ...offlineCatalog.es },
  de: { ...watchCatalog.de, ...installCatalog.de, ...view3dCatalog.de, ...offlineCatalog.de },
  it: { ...watchCatalog.it, ...installCatalog.it, ...view3dCatalog.it, ...offlineCatalog.it },
};
