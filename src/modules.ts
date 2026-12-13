// The Initiative Hub is one sign-in with separate modules. Each module has a name and its own colour,
// used for the sidebar, the module switcher, the module label beside page titles and the browser tab.
// Colour tells people where they are, never what to do: the pink action colour and status colours are
// the same everywhere.
//
// To add a module (for example a Social Theatre Advisory Group): add its id below, give it an entry in
// MODULE_LIST with a colour from the brand palette not used for status, give it a shell under its home
// path, and add its access key to the people records. The switcher, the page labels, the browser tab
// and the landing page all read from this list, so nothing else needs to change.
export type ModuleId = 'governance' | 'fund'
/** The access key held on a person's record (kept as stored data names). */
export type ModuleAccess = 'board' | 'fund'
export const HUB_NAME = 'The Initiative Hub'

export interface ModuleDef {
  id: ModuleId
  /** Short name, shown in the sidebar and the switcher. */
  name: string
  /** "Fund module", shown above each page title. */
  full: string
  /** One line saying what the module is for, shown in the switcher. */
  desc: string
  colour: string
  accent: string
  /** Where the module starts. Every page of the module sits under this path. */
  home: string
  access: ModuleAccess
}

/** In the order shown in the switcher. */
export const MODULE_LIST: ModuleDef[] = [
  { id: 'governance', name: 'Governance', full: 'Governance module', desc: 'The Board: meetings, papers, decisions and registers', colour: '#073b4c', accent: '#118ab2', home: '/', access: 'board' },
  { id: 'fund', name: 'Fund', full: 'Fund module', desc: "Children's Theatre Investment Fund and the Advisory Council", colour: '#3f2366', accent: '#9b5de5', home: '/fund', access: 'fund' },
]
export const MODULES = Object.fromEntries(MODULE_LIST.map(m => [m.id, m])) as Record<ModuleId, ModuleDef>

/** The module a path belongs to: the one with the longest matching home path. */
export const moduleForPath = (path: string): ModuleId =>
  [...MODULE_LIST].sort((a, b) => b.home.length - a.home.length).find(m => m.home === '/' || path === m.home || path.startsWith(m.home + '/'))!.id
