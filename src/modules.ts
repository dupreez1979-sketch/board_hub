// The Initiative Hub is one sign-in with separate modules. Each module has a name and its own colour,
// used for the sidebar, the module label beside page titles and the browser tab. Colour tells people
// where they are, never what to do: the pink action colour and status colours are the same everywhere.
// A later module is added here with a colour from the brand palette not used for status.
export type ModuleId = 'governance' | 'fund'
export const HUB_NAME = 'The Initiative Hub'
export const MODULES: Record<ModuleId, { name: string; full: string; colour: string; accent: string; home: string }> = {
  governance: { name: 'Governance', full: 'Governance module', colour: '#073b4c', accent: '#118ab2', home: '/' },
  fund: { name: 'Fund', full: 'Fund module', colour: '#3f2366', accent: '#9b5de5', home: '/fund' },
}
export const moduleForPath = (path: string): ModuleId => (path.startsWith('/fund') ? 'fund' : 'governance')
