export type Child = Node | string | null | undefined | false;
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
/** Builds an element. Text always goes in as text, never as HTML. */
export function h(tag: string, props: Record<string, unknown> = {}, ...children: Child[]) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener);
    else if (v === true) e.setAttribute(k, ''); else if (v !== false && v != null) e.setAttribute(k, String(v));
  }
  e.append(...children.filter((c): c is Node | string => !!c)); return e;
}
/** The same for SVG. */
export function svg(tag: string, props: Record<string, string | number> = {}, ...children: (Node | string)[]) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(props)) e.setAttribute(k, String(v));
  e.append(...children); return e;
}
