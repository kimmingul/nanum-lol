function nearestFreeBounds(desired, area, occupied, gap) {
  const { width, height } = desired;
  const limitX = area.x + area.width - width;
  const limitY = area.y + area.height - height;
  const clamp = (value, low, high) => Math.max(low, Math.min(value, high));
  const x = clamp(desired.x, area.x, limitX);
  const y = clamp(desired.y, area.y, limitY);
  const isFree = (x, y) => occupied.every(other =>
    x + width + gap <= other.x || other.x + other.width + gap <= x ||
    y + height + gap <= other.y || other.y + other.height + gap <= y);
  if (isFree(x, y)) return { x, y, width, height };

  // The nearest free point uses the requested coordinate or an obstacle edge on each axis.
  const xs = [x, area.x, limitX];
  const ys = [y, area.y, limitY];
  for (const other of occupied) {
    xs.push(other.x - width - gap, other.x + other.width + gap);
    ys.push(other.y - height - gap, other.y + other.height + gap);
  }
  let best;
  let distance = Infinity;
  for (const cx of xs) {
    if (cx < area.x || cx > limitX) continue;
    for (const cy of ys) {
      if (cy < area.y || cy > limitY) continue;
      const next = (cx - x) ** 2 + (cy - y) ** 2;
      if (next >= distance || !isFree(cx, cy)) continue;
      distance = next;
      best = { x: cx, y: cy, width, height };
    }
  }
  return best;
}

module.exports = { nearestFreeBounds };
