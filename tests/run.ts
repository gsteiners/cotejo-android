// Some test files at once, each with its own browser: one after the other they would take three times as long, and all of them together wait for each other until they give up.
import { existsSync, readdirSync, statSync } from 'node:fs';
import { cpus } from 'node:os';

const runs = readdirSync(import.meta.dir).filter((f) => f.endsWith('.test.ts')).map((f): [string, string[]] => [f, ['bun', 'test', `./tests/${f}`]]);
// What makes the packages, and takes them to Koofr, runs with the Python of Cotejo, where it is.
const cotejo = `${process.env.COTEJO_DIR ?? `${import.meta.dir}/../../cotejo`}/backend`;
if (existsSync(cotejo)) for (const f of ['pack/test_boards.py', 'pack/test_bundle.py', 'pack/test_captions.py', 'pack/test_koofr.py', 'pack/test_looks.py', 'pack/test_pictures.py', 'pack/test_send.py']) runs.push([f, ['uv', 'run', '--frozen', '--project', cotejo, 'python', f]]);
else console.log('Without Cotejo here, the test of the packages was left out.');
// The longest first, as they are about as long as their files, or the end would wait for one of them alone. More than six leave no room for other work in the same computer, and then some give up waiting.
const lengthOf = ([f]: [string, string[]]) => statSync(`${import.meta.dir}/../${f.endsWith('.py') ? f : `tests/${f}`}`).size;
runs.sort((a, b) => lengthOf(b) - lengthOf(a));
// `SHARD=2/3` runs the second of three parts, for as many computers to share the work, as in the CI. Each part has some of the long ones.
if (process.env.SHARD) {
  const [part, of] = process.env.SHARD.split('/').map(Number);
  if (!(part >= 1 && part <= of)) throw new Error(`SHARD is a part and how many there are, as 2/3, and not ${process.env.SHARD}`);
  runs.splice(0, Infinity, ...runs.filter((_, i) => (i / of & 1 ? of - 1 - i % of : i % of) === part - 1)); // there and back, or the first part would have the longest of each turn
  console.log(`Part ${part} of ${of}: ${runs.length} files.`);
}
const AT_ONCE = Number(process.env.AT_ONCE) || Math.min(6, Math.max(4, cpus().length >> 1));
const failed: string[] = [];
async function run([f, command]: [string, string[]]) {
  const child = Bun.spawn(command, { cwd: `${import.meta.dir}/..`, stdout: 'pipe', stderr: 'pipe' });
  const [out, err, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  console.log(`${f}\n${err}${out}`);
  if (code) failed.push(f);
}
await Promise.all(Array.from({ length: AT_ONCE }, async () => { for (let next = runs.shift(); next; next = runs.shift()) await run(next); }));
for (const f of failed) console.log(`Failed: ${f}`); // `scripts/check.sh` reads it
process.exit(failed.length ? 1 : 0);
