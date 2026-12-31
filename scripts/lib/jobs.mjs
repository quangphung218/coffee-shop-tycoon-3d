// Runs the parts of a check script at most `limit` at a time and hands their
// results back in the order the jobs are listed, whatever order they end in.
// A job that throws or measures nothing becomes a FAIL row with its name, so
// no part can go missing from a green run (check-layout.mjs, #192).

/** LAYOUT_JOBS as a whole number from 1; `fallback` when unset or empty. Throws on anything else. */
export function jobLimit(value, fallback = 1) {
  if (value === undefined || value === '') return fallback;
  if (!/^[1-9]\d*$/.test(value)) throw new Error(`LAYOUT_JOBS must be a whole number from 1, not ${value}`);
  return Number(value);
}

/** The part a job belongs to: 'menu' for the jobs 'menu:main' and 'menu:load'. */
export const partOf = (name) => name.split(':')[0];

/** The jobs named in `only`, by part ('menu') or by job ('menu:load'); all when undefined. Throws on a name no job has: a typo would run nothing and pass. */
export function pickJobs(jobs, only) {
  if (!only) return jobs;
  const parts = [...new Set(jobs.map((j) => partOf(j.name)))];
  const unknown = only.filter((p) => !parts.includes(p) && !jobs.some((j) => j.name === p));
  if (unknown.length > 0) throw new Error(`LAYOUT_ONLY: no part "${unknown.join('", "')}". Parts: ${parts.join(', ')}`);
  return jobs.filter((j) => only.includes(partOf(j.name)) || only.includes(j.name));
}

/**
 * Runs `jobs` ({ name, run }), at most `limit` at a time, started in list
 * order. `run` gets `ctx` plus its own `overflow` and `shift` row lists and
 * `out` ({ log, error }): with one job at a time a line prints at once, else
 * the lines of a job print as one block when it ends. Resolves
 * `{ overflow, shift }`, the rows of every job in list order.
 */
export async function runJobs(jobs, { limit = 1, ctx = {}, print = console } = {}) {
  const done = jobs.map(() => null);
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const i = next++;
      const { name, run } = jobs[i];
      const rows = { overflow: [], shift: [] };
      const lines = [];
      const say = (kind) => (line) => (limit === 1 ? print[kind](line) : lines.push([kind, line]));
      const out = { log: say('log'), error: say('error') };
      const fail = (detail, why) => rows.overflow.push({ viewport: '—', screen: `Phần ${name}`, pass: false, detail, fails: [why] });
      const t0 = performance.now();
      try {
        await run({ ...ctx, ...rows, out });
        if (rows.overflow.length + rows.shift.length === 0) fail('không đo gì', `part ${name} ended without a single check`);
      } catch (err) {
        out.error(`${name}: ${err?.stack ?? err}`);
        fail('dừng giữa chừng', String(err?.message ?? err).split('\n')[0]);
      }
      out.log(`${name}: ${rows.overflow.length + rows.shift.length} checks in ${Math.round((performance.now() - t0) / 1000)} s`);
      for (const [kind, line] of lines) print[kind](line);
      done[i] = rows;
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, jobs.length) }, worker));
  return { overflow: done.flatMap((r) => r.overflow), shift: done.flatMap((r) => r.shift) };
}
