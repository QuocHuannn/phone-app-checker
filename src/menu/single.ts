import type { MenuContext } from './context.ts';
import { back, type Nav } from './nav.ts';

export async function singleScreen(_menu: MenuContext): Promise<Nav> {
  return back;
}
