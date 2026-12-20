const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export function analyzeGraph(nodes) {
  const graph = new Map();
  for (const { id, dependencies } of nodes) {
    if (graph.has(id)) throw new Error(`Duplicate source ID: ${id}`);
    graph.set(id, [...new Set(dependencies)].sort(compare));
  }
  const ids = [...graph.keys()].sort(compare);
  const missing = [];
  for (const id of ids) {
    for (const dependency of graph.get(id)) {
      if (!graph.has(dependency)) missing.push({ id, dependency });
    }
  }

  // Tarjan's algorithm identifies strongly connected components.
  let nextIndex = 0;
  const indices = new Map();
  const low = new Map();
  const stack = [];
  const onStack = new Set();
  const cycles = [];
  function visit(id) {
    indices.set(id, nextIndex);
    low.set(id, nextIndex++);
    stack.push(id);
    onStack.add(id);
    for (const dependency of graph.get(id)) {
      if (!graph.has(dependency)) continue;
      if (!indices.has(dependency)) {
        visit(dependency);
        low.set(id, Math.min(low.get(id), low.get(dependency)));
      } else if (onStack.has(dependency)) {
        low.set(id, Math.min(low.get(id), indices.get(dependency)));
      }
    }
    if (low.get(id) === indices.get(id)) {
      const component = [];
      let member;
      do {
        member = stack.pop();
        onStack.delete(member);
        component.push(member);
      } while (member !== id);
      if (component.length > 1 || graph.get(id).includes(id)) {
        cycles.push(component.sort(compare));
      }
    }
  }
  for (const id of ids) {
    if (!indices.has(id)) visit(id);
  }
  cycles.sort((a, b) => compare(a[0], b[0]));

  // Only dependencies completed in earlier waves can unlock a node.
  const completed = new Set();
  const waves = [];
  while (true) {
    const wave = ids.filter(
      (id) => !completed.has(id) && graph.get(id).every((dependency) => completed.has(dependency)),
    );
    if (wave.length === 0) break;
    waves.push(wave);
    for (const id of wave) completed.add(id);
  }
  return { waves, cycles, missing, blocked: ids.filter((id) => !completed.has(id)) };
}
