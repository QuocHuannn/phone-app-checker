import type { MenuContext } from './context.ts';
import { back, type Nav } from './nav.ts';

export async function trialScreen(_menu: MenuContext): Promise<Nav> {
  return back;
}
