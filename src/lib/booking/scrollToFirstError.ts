// Booking tools: when Next (or Submit) finds something missing, scroll to
// the first field outlined in red, from the top of the page, so nobody has
// to hunt for it. The red outline is the `redBorder` class every booking
// tool puts on a heading with a problem; we wait a moment for it to appear.

/** Room for the fixed site header above the field. */
const HEADER_ROOM = 130;

function findFirst(root: ParentNode): HTMLElement | null {
  return root.querySelector<HTMLElement>(".redBorder");
}

export function scrollToFirstError(root?: ParentNode | null) {
  if (typeof window === "undefined") return;
  const scope = root ?? document;
  let tries = 0;
  const go = () => {
    const el = findFirst(scope);
    if (!el) {
      // The outline may render a beat after the check; look again briefly.
      tries += 1;
      if (tries < 6) window.setTimeout(go, 60);
      return;
    }
    const top = el.getBoundingClientRect().top + window.scrollY - HEADER_ROOM;
    const reduce = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    window.scrollTo({
      top: Math.max(0, top),
      behavior: reduce ? "auto" : "smooth",
    });
  };
  window.requestAnimationFrame(go);
}

/** Scroll to a section by id (for problems that don't outline a field,
 *  like a pickup time that's too soon). */
export function scrollToSection(id: string) {
  if (typeof window === "undefined") return;
  window.requestAnimationFrame(() => {
    const el = document.getElementById(id);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - HEADER_ROOM;
    window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  });
}
