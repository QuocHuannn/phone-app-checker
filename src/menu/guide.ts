import type { MessageKey } from '../i18n/index.ts';
import { askVisible } from '../prompt.ts';
import { box, wrap } from '../ui.ts';
import { t, type MenuContext } from './context.ts';
import { back, type Nav } from './nav.ts';
import { BACK_CHAR, pauseForMenu } from './prompts.ts';

const GUIDE = [
  'guideTitle',
  'guideConsent',
  'guideNotFound',
  'guideLine',
  'guideZalo',
  'guideBan',
  'guideEvidence',
  'guideDetails',
] as const satisfies readonly MessageKey[];

/**
 * The guide as paged boxes on a rich terminal — a page never exceeds the window — or as plain lines.
 * `b` stops early; the last page waits for Enter so nothing scrolls away unread.
 */
export async function guideScreen(menu: MenuContext): Promise<Nav> {
  const { ui, say } = menu;
  const [title, ...lines] = GUIDE;
  if (!ui.rich) {
    for (const key of GUIDE) say(t(menu, key));
    await pauseForMenu(menu);
    return back;
  }
  const inner = Math.max(12, Math.min(ui.columns - 4, 70));
  const pageRows = Math.max(3, ui.rows - 8);
  const pages: string[][] = [];
  let used = 0;
  for (const key of lines) {
    const item = t(menu, key);
    const height = wrap(item, inner).length;
    if (used > 0 && used + height > pageRows) {
      used = 0;
      pages.push([]);
    }
    if (pages.length === 0) pages.push([]);
    (pages[pages.length - 1] as string[]).push(item);
    used += height;
  }
  for (let n = 0; n < pages.length; n += 1) {
    const pageTitle = pages.length === 1 ? t(menu, title) : t(menu, 'guidePage', { n: n + 1, m: pages.length });
    for (const line of box(ui, pageTitle, pages[n] as string[])) say(line);
    if (n + 1 < pages.length) {
      const answer = (await askVisible(t(menu, 'guideNext'), menu.host.io)).trim();
      if (BACK_CHAR.test(answer)) return back;
    }
  }
  await pauseForMenu(menu);
  return back;
}
