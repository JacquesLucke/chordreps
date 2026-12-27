// These are small typed helpers. Text always goes in as text, never as markup.
type Child = Node | string | null;
type Attrs = Readonly<Record<string, string | number | boolean>>;

function fill<E extends Element>(el: E, attrs: Attrs, children: readonly Child[]): E {
  for (const [k, v] of Object.entries(attrs)) {
    // A value such as aria-pressed="false" must be written out.
    if (k.startsWith('aria-') || typeof v !== 'boolean') el.setAttribute(k, String(v));
    else el.toggleAttribute(k, v);
  }
  el.append(...children.filter((c): c is Node | string => c !== null));
  return el;
}
export const h = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] => fill(document.createElement(tag), attrs, children);
export const svg = <K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: Child[]
): SVGElementTagNameMap[K] =>
  fill(document.createElementNS('http://www.w3.org/2000/svg', tag), attrs, children);

export function button(label: string, attrs: Attrs, onClick: () => void): HTMLButtonElement {
  const b = h('button', { type: 'button', ...attrs }, label);
  b.addEventListener('click', onClick);
  return b;
}

// Finds an element that index.html must contain, and checks its type.
export function byId<T extends HTMLElement>(id: string, type: abstract new () => T): T {
  const el = document.getElementById(id);
  if (!(el instanceof type)) throw new Error(`index.html is missing #${id}`);
  return el;
}
