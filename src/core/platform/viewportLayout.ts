export type VisibleViewport = { left: number; top: number; width: number; height: number };
type AnchorRect = { right: number; top: number; bottom: number };

export function getAnchoredMenuLayout(anchor: AnchorRect, view: VisibleViewport, preferredWidth = 208) {
  const gap = 8;
  const width = Math.max(0, Math.min(preferredWidth, view.width - gap * 2));
  const left = Math.max(view.left + gap, Math.min(anchor.right - width, view.left + view.width - width - gap));
  // Never anchor outside a shrunken visual viewport (e.g. while IME pans it).
  const topEdge = view.top + gap;
  const bottomEdge = Math.max(topEdge, view.top + view.height - gap);
  const clampY = (y: number) => Math.min(bottomEdge, Math.max(topEdge, y));
  const below = clampY(anchor.bottom + gap);
  const above = clampY(anchor.top - gap);
  const openAbove = bottomEdge - below < Math.min(220, above - topEdge);
  return openAbove
    ? { left, width, top: above, maxHeight: above - topEdge, transform: "translateY(-100%)" }
    : { left, width, top: below, maxHeight: bottomEdge - below };
}

export type ViewportOrientation = "portrait" | "landscape";

// Separate baselines prevent an unobstructed landscape height being mistaken for a portrait IME.
export function createKeyboardViewportTracker() {
  const baseline: Partial<Record<ViewportOrientation, number>> = {};
  let pendingHeight: number | undefined;
  let previousDirection: ViewportOrientation | undefined;
  let open = false;
  return (direction: ViewportOrientation, height: number, focused: boolean, native: boolean | null = null): boolean => {
    if (direction !== previousDirection) {
      pendingHeight = undefined;
      previousDirection = direction;
    }
    if (!focused || native === false) {
      baseline[direction] = height;
      pendingHeight = undefined;
    }
    if (native !== null || !focused) return (open = native ?? false);
    const known = baseline[direction];
    if (known !== undefined) {
      if (height > known) baseline[direction] = height;
      const shrink = known - height;
      if (shrink > 140) open = true;
      else if (shrink < 70) open = false;
    } else if (pendingHeight === undefined) {
      // A first visit while focused may already be keyboard-sized; do not learn it as clear.
      pendingHeight = height;
    } else if (pendingHeight - height > 140) {
      baseline[direction] = pendingHeight;
      open = true;
    } else if (height - pendingHeight > 70) {
      baseline[direction] = height;
      open = false;
    }
    return open;
  };
}
