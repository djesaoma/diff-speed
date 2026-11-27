// Independent implementation of the makefun-diff/1 specification.
function lines(text) {
  const result = [];
  let start = 0;
  for (;;) {
    const end = text.indexOf('\n', start);
    if (end < 0) break;
    result.push(text.slice(start, end + 1));
    start = end + 1;
  }
  if (start < text.length) result.push(text.slice(start));
  return result;
}

function search(a, b, start, n, m) {
  const symbols = new Map();
  let next = 1;
  const old = new Int32Array(n);
  const fresh = new Int32Array(m);
  for (let i = 0; i < n; i++) {
    const line = a[start + i];
    let id = symbols.get(line);
    if (id === undefined) symbols.set(line, id = next++);
    old[i] = id;
  }
  for (let i = 0; i < m; i++) {
    const line = b[start + i];
    let id = symbols.get(line);
    if (id === undefined) symbols.set(line, id = next++);
    fresh[i] = id;
  }
  let x = 0;
  while (x < n && x < m && old[x] === fresh[x]) x++;
  const trace = [new Int32Array([x])];
  let distance = 0;
  let reached = x === n && x === m;
  if (!reached) {
    outer: for (let d = 1; d <= n + m; d++) {
      const prev = trace[d - 1];
      const row = new Int32Array(d + 1);
      row.fill(-1);
      trace.push(row);
      for (let j = 0, k = -d; j <= d; j++, k += 2) {
        const left = j > 0 ? prev[j - 1] : -1;
        const right = j < d ? prev[j] : -1;
        const del = left >= 0 && left < n && left + 1 - k <= m ? left + 1 : -1;
        const ins = right >= 0 && right <= n && right - k <= m ? right : -1;
        if (del < 0 && ins < 0) continue;
        let x = del >= ins ? del : ins;
        let y = x - k;
        while (x < n && y < m && old[x] === fresh[y]) { x++; y++; }
        row[j] = x;
        if (x === n && y === m) { distance = d; reached = true; break outer; }
      }
    }
  }
  if (!reached) throw new Error('makefun-diff: search failed to reach both ends');
  const backwards = [];
  x = n;
  let y = m;
  for (let d = distance; d > 0; d--) {
    const k = x - y;
    const j = (k + d) / 2;
    const prev = trace[d - 1];
    const left = j > 0 ? prev[j - 1] : -1;
    const right = j < d ? prev[j] : -1;
    const del = left >= 0 && left < n && left + 1 - k <= m ? left + 1 : -1;
    const ins = right >= 0 && right <= n && right - k <= m ? right : -1;
    const deletion = del >= ins;
    const edge = deletion ? del : ins;
    while (x > edge) { backwards.push(0); x--; y--; }
    if (deletion) { backwards.push(-1); x--; }
    else { backwards.push(1); y--; }
  }
  while (x > 0 && y > 0) { backwards.push(0); x--; y--; }
  return backwards;
}

function emit(out, op, line) {
  out.push(op, line);
  if (line.charCodeAt(line.length - 1) !== 10) out.push('\n%\n');
}

export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const a = lines(input.old), b = lines(input.new);
  const n = a.length, m = b.length;
  let prefix = 0, suffix = 0;
  while (prefix < n && prefix < m && a[prefix] === b[prefix]) prefix++;
  while (suffix < n - prefix && suffix < m - prefix && a[n - suffix - 1] === b[m - suffix - 1]) suffix++;
  const edits = search(a, b, prefix, n - prefix - suffix, m - prefix - suffix);
  const changes = [];
  let o = prefix, p = prefix, deleted = 0, inserted = 0;
  let current;
  for (let i = edits.length - 1; i >= 0; i--) {
    const op = edits[i];
    if (op === 0) { o++; p++; current = undefined; continue; }
    if (current === undefined) { current = { o, p, d: 0, i: 0 }; changes.push(current); }
    if (op < 0) { current.d++; o++; deleted++; }
    else { current.i++; p++; inserted++; }
  }
  const out = [''];
  let hunks = 0;
  for (let first = 0; first < changes.length;) {
    let last = first;
    while (last + 1 < changes.length && changes[last + 1].o - changes[last].o - changes[last].d <= 6) last++;
    const begin = changes[first], end = changes[last];
    const before = Math.min(3, begin.o);
    const after = Math.min(3, n - end.o - end.d);
    const os = begin.o - before, ns = begin.p - before;
    const oe = end.o + end.d + after, ne = end.p + end.i + after;
    out.push(`@ ${os + 1} ${oe - os} ${ns + 1} ${ne - ns}\n`);
    let cursor = os;
    for (let c = first; c <= last; c++) {
      const change = changes[c];
      while (cursor < change.o) emit(out, '=', a[cursor++]);
      for (let i = 0; i < change.d; i++) emit(out, '-', a[cursor++]);
      for (let i = 0; i < change.i; i++) emit(out, '+', b[change.p + i]);
    }
    while (cursor < oe) emit(out, '=', a[cursor++]);
    hunks++;
    first = last + 1;
  }
  out[0] = `makefun-diff/1 old=${n} new=${m} hunks=${hunks} deleted=${deleted} inserted=${inserted}\n`;
  return out.join('');
}
