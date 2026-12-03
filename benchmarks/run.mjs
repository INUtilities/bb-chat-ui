import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir, cpus } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { build } from "esbuild";
import { chromium } from "playwright";
import { fixture, scenarios } from "./fixture.mjs";

const { values } = parseArgs({ options: {
  ref: { type: "string", multiple: true },
  runs: { type: "string", default: "9" },
  output: { type: "string" },
  demo: { type: "string" },
  chromium: { type: "string" },
  captures: { type: "string" },
} });
const references = values.ref ?? ["working-tree"];
const runs = Number(values.runs);
if (!Number.isInteger(runs) || runs < 1) throw new Error("--runs must be a positive integer");
let browser;
const temporary = await mkdtemp(join(tmpdir(), "bb-chat-ui-bench-"));
try {
  const bundles = await Promise.all(references.map(async reference => {
    let source = process.cwd();
    const archived = reference !== "working-tree";
    const commit = execFileSync("git", ["rev-parse", archived ? reference : "HEAD"], { encoding: "utf8" }).trim();
    if (archived) {
      source = await mkdtemp(join(temporary, "source-"));
      const archive = execFileSync("git", ["archive", commit, "app.tsx", "lib"], { maxBuffer: 32 * 1024 * 1024 });
      execFileSync("tar", ["-x", "-C", source], { input: archive });
    }
    const result = await build({
      entryPoints: [join(import.meta.dirname, "page.mjs")], outdir: temporary, write: false,
      alias: { subject: source }, nodePaths: [resolve("node_modules")],
      bundle: true, minify: true, format: "iife",
    });
    const js = result.outputFiles.find(file => file.path.endsWith(".js")).text;
    const css = result.outputFiles.find(file => file.path.endsWith(".css")).text;
    const version = archived ? commit : `${commit} (작업 트리)`;
    return { commit, reference, version, js, html: fixture + `<style>${css}</style>` };
  }));
  browser = await chromium.launch({ executablePath: values.chromium });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  const samples = bundles.map(({ commit, reference }) => ({ commit, reference, scenarios: {} }));
  const metric = async session => Object.fromEntries((await session.send("Performance.getMetrics")).metrics.map(({ name, value }) => [name, value]));
  const measure = async (bundle, scenario) => {
    const page = await context.newPage();
    try {
      const session = await context.newCDPSession(page);
      await session.send("Performance.enable");
      await page.setContent(bundle.html);
      await page.addScriptTag({ content: bundle.js });
      await page.evaluate(([name, commit]) => window.prepare(name, commit), [scenario, bundle.version]);
      const start = await metric(session);
      await page.evaluate(async name => {
        await window.runScenario(name);
      }, scenario);
      const end = await metric(session);
      await page.evaluate(name => window.checkScenario(name), scenario);
      return Object.fromEntries(["TaskDuration", "ScriptDuration", "LayoutDuration", "RecalcStyleDuration"].map(name => [name, (end[name] - start[name]) * 1000]));
    } finally {
      await page.close();
    }
  };
  for (const [scenario, label] of Object.entries(scenarios)) {
    for (const bundle of bundles) await measure(bundle, scenario);
    for (let run = 0; run < runs; run++) {
      const order = bundles.map((_, index) => index);
      if (run % 2) order.reverse();
      for (const index of order) {
        (samples[index].scenarios[scenario] ??= []).push(await measure(bundles[index], scenario));
      }
    }
    console.error(`측정 완료 · ${label}`);
  }
  const median = values => {
    const sorted = values.toSorted((a, b) => a - b);
    return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
  };
  const results = samples.map(result => {
    const medians = Object.fromEntries(Object.entries(result.scenarios).map(([key, entries]) =>
      [key, Object.fromEntries(Object.keys(entries[0]).map(metric => [metric, median(entries.map(sample => sample[metric]))]))]));
    return { ...result, medians, total: Object.values(medians).reduce((sum, row) => sum + row.TaskDuration, 0) };
  });
  const baseline = results[0];
  const compare = (label, before, after) => ({ label, before, after, reduction: (before - after) / before * 100 });
  const comparisons = results.slice(1).map(candidate => ({
    baseline: baseline.commit,
    candidate: candidate.commit,
    rows: [
      ...Object.entries(scenarios).map(([key, label]) => compare(
        label, baseline.medians[key].TaskDuration, candidate.medians[key].TaskDuration,
      )),
      compare("합계", baseline.total, candidate.total),
    ],
  }));
  const report = JSON.stringify({
    runs, node: process.version, chromium: browser.version(), cpu: cpus()[0].model, labels: scenarios, results, comparisons,
  }, null, 2) + "\n";
  if (values.output) await writeFile(values.output, report);
  else console.log(report);
  if (values.captures) {
    const bundle = bundles.at(-1);
    await mkdir(values.captures, { recursive: true });
    for (const device of ["desktop", "phone"]) {
      const phone = device === "phone";
      const capture = await browser.newContext({
        viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 900 },
        deviceScaleFactor: phone ? 2 : 1,
        hasTouch: phone,
        reducedMotion: "reduce",
      });
      try {
        const page = await capture.newPage();
        await page.setContent(bundle.html);
        await page.addScriptTag({ content: bundle.js });
        await page.evaluate(async ({ phone, commit }) => {
          if (phone) {
            document.documentElement.dataset.bbChatUiRootDevice = "phone";
            document.documentElement.dataset.bbChatUiRootOrientation = "portrait";
            document.documentElement.dataset.bbChatUiRootViewport = "narrow";
            document.documentElement.dataset.bbChatUiRootHitTarget = "large";
          }
          await window.prepare("diffOpen", commit);
          await window.runScenario("diffOpen");
          window.checkScenario("diffOpen");
        }, { phone, commit: bundle.version });
        await page.screenshot({ path: join(values.captures, `chat-ui-${device}.png`) });
        await page.evaluate(async () => {
          await window.runScenario("diffExpand");
          window.checkScenario("diffExpand");
          const rows = document.querySelectorAll("[data-bb-chat-ui-info-diff-file]");
          const last = rows[rows.length - 1];
          last.scrollIntoView({ block: "nearest" });
          await new Promise(resolve => requestAnimationFrame(resolve));
          const card = last.closest("[data-bb-chat-ui-info-menu]").getBoundingClientRect();
          const row = last.getBoundingClientRect();
          if (row.top >= card.bottom || row.bottom <= card.top || !last.textContent.includes("source-file-599.ts")) {
            throw new Error("The last changed file must be reachable by scrolling");
          }
        });
      } finally {
        await capture.close();
      }
    }
  }
  if (values.demo) {
    const bundle = bundles.at(-1);
    const script = bundle.js.replace(/<\/script/gi, "<\\/script");
    const html = bundle.html + `<script>${script}</script><script>
      window.prepare("diffOpen", ${JSON.stringify(bundle.version)}).then(() => window.runScenario("diffOpen")).catch(console.error);
    </script>`;
    await writeFile(values.demo, html);
  }
} finally {
  await browser?.close();
  await rm(temporary, { recursive: true, force: true });
}
