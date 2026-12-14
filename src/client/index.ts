/** Browser half: the model dashboard of the plugin. */

import type { Context } from '@deepseek-ai/cordis'
import { Dashboard } from './Dashboard.tsx'
import { PanelIcon } from './PanelIcon.tsx'

/** Services this half needs. */
export const inject = ['slots']

/** The panel id of this plugin. */
export const PANEL_ID = 'lingxi-tabbit-models'

/**
 * Register the sidebar entry and the dashboard page.
 * @param ctx - the browser plugin context.
 */
export function apply(ctx: Context): void {
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: PANEL_ID,
    order: 100,
    label: '灵犀 / Tabbit 模型',
  }, PanelIcon))
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: PANEL_ID,
  }, Dashboard))
}
