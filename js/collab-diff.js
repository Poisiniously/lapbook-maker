// Pure diff helper that turns two project snapshots into minimal real-time sync operations.

// Make failed element writes show up again in the next diff.
// A retried id is dropped from the base, so it counts as added (or updated) if it still exists,
// or gets a stub so it counts as removed if it no longer does.
export function rebaseForRetries(base, next, retryIds) {
  if (!base || !retryIds || retryIds.size === 0) return base;
  const nextIds = new Set((next && Array.isArray(next.elements) ? next.elements : []).map((el) => el.id));
  const baseList = Array.isArray(base.elements) ? base.elements : [];
  const kept = baseList.filter((el) => !retryIds.has(el.id));
  const stubs = Array.from(retryIds).filter((id) => !nextIds.has(id)).map((id) => ({ id }));
  return Object.assign({}, base, { elements: kept.concat(stubs) });
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Remote fields, overridden by the ones changed locally since "base".
function mergeFields(base, local, remote) {
  const out = Object.assign({}, remote);
  for (const key of new Set([...Object.keys(base), ...Object.keys(local)])) {
    if (!same(base[key], local[key])) out[key] = local[key];
  }
  return out;
}

// Applies the local edits that are not sent yet on top of a remote project.
export function mergePending(base, local, remote) {
  if (!base) return remote;
  const byId = (list) => new Map(list.map((el) => [el.id, el]));
  const baseById = byId(base.elements);
  const localById = byId(local.elements);
  const remoteById = byId(remote.elements);
  const merged = new Map();
  for (const el of remote.elements) {
    const before = baseById.get(el.id);
    const mine = localById.get(el.id);
    if (before && !mine) continue; // deleted here
    merged.set(el.id, before ? mergeFields(before, mine, el) : el);
  }
  for (const el of local.elements) {
    // Added here, or edited here while someone else deleted it (the deletion wins).
    if (!baseById.has(el.id) && !remoteById.has(el.id)) merged.set(el.id, el);
  }

  // Keep the local layer order only if it was changed here.
  const common = (list, other) => list.filter((el) => other.has(el.id)).map((el) => el.id);
  const reordered = !same(common(base.elements, localById), common(local.elements, baseById));
  const first = reordered ? local.elements : remote.elements;
  const second = reordered ? remote.elements : local.elements;
  const ids = first.map((el) => el.id).filter((id) => merged.has(id));
  second.forEach((el, index) => {
    if (merged.has(el.id) && !ids.includes(el.id)) ids.splice(index, 0, el.id);
  });

  const cover = mergeFields(base.cover || {}, local.cover || {}, remote.cover || {});
  // Title, paper and guides; cover and elements are merged above.
  const meta = (project) => ({ title: project.title, paper: project.paper, guides: project.guides });
  return Object.assign(mergeFields(meta(base), meta(local), meta(remote)), { cover, elements: ids.map((id) => merged.get(id)) });
}

export function diffProjectChanges(prev, next) {
  if (!next || typeof next !== "object") return [];
  if (!prev || typeof prev !== "object") {
    return [{ type: "project:replace", project: next }];
  }

  const actions = [];
  const prevTitle = String(prev.title ?? "");
  const nextTitle = String(next.title ?? "");
  const prevPaper = String(prev.paper ?? "");
  const nextPaper = String(next.paper ?? "");
  const prevGuides = prev.guides !== false;
  const nextGuides = next.guides !== false;

  if (prevTitle !== nextTitle || prevPaper !== nextPaper || prevGuides !== nextGuides) {
    actions.push({
      type: "project:meta",
      title: nextTitle,
      paper: nextPaper,
      guides: nextGuides
    });
  }

  if (JSON.stringify(prev.cover || null) !== JSON.stringify(next.cover || null)) {
    actions.push({
      type: "cover:update",
      cover: next.cover || null
    });
  }

  const prevList = Array.isArray(prev.elements) ? prev.elements : [];
  const nextList = Array.isArray(next.elements) ? next.elements : [];
  const prevById = new Map(prevList.map((el) => [el.id, el]));
  const nextById = new Map(nextList.map((el) => [el.id, el]));

  const removedIds = [];
  for (const el of prevList) {
    if (!nextById.has(el.id)) removedIds.push(el.id);
  }

  const addedEntries = [];
  const updatedElements = [];
  for (let i = 0; i < nextList.length; i += 1) {
    const el = nextList[i];
    const oldEl = prevById.get(el.id);
    if (!oldEl) {
      addedEntries.push({ element: el, index: i });
    } else if (JSON.stringify(oldEl) !== JSON.stringify(el)) {
      updatedElements.push(el);
    }
  }

  const totalMutations = removedIds.length + addedEntries.length + updatedElements.length;
  if (totalMutations > 8) {
    return [{ type: "project:replace", project: next }];
  }

  // Simulate order after deletes and indexed inserts to detect whether an explicit reorder is needed.
  const simulatedIds = prevList.map((el) => el.id).filter((id) => nextById.has(id));
  for (const id of removedIds) {
    actions.push({ type: "element:delete", id });
  }
  for (const entry of addedEntries) {
    actions.push({ type: "element:upsert", element: entry.element, index: entry.index });
    const clampedIdx = Math.max(0, Math.min(entry.index, simulatedIds.length));
    simulatedIds.splice(clampedIdx, 0, entry.element.id);
  }
  for (const el of updatedElements) {
    actions.push({ type: "element:upsert", element: el });
  }

  const targetIds = nextList.map((el) => el.id);
  const orderChanged = simulatedIds.length !== targetIds.length ||
    simulatedIds.some((id, idx) => id !== targetIds[idx]);
  if (orderChanged) {
    actions.push({ type: "element:reorder", order: targetIds });
  }

  return actions;
}
