import assert from "node:assert/strict";
export default async function (page) {
  page.on("console", (m) => {
    if (m.type() === "warn" || m.type() === "warning") console.log(m.text().slice(0, 500));
  });
  page.on("pageerror", (e) => console.log(e.message));
  const ready = async () => {
    await page.waitForFunction(() => ["ready", "unavailable"].includes(window.moreganize.now().neural), {
      timeout: 20000,
    });
    assert.equal(await page.evaluate(() => window.moreganize.now().neural), "ready");
  };
  const linked = () =>
    page.evaluate(
      () =>
        window.moreganize
          .now()
          .associations.matches.get("a")
          ?.some((m) => m.id === "b" && m.why.includes("similar meaning")) ?? false,
    );
  await page.evaluate(() => {
    const m = window.moreganize;
    m.commit(
      "source",
      ["My laptop battery drains in an hour", "Notebook computer loses its charge quickly"].map((title, i) => ({
        op: "add",
        node: { id: i ? "b" : "a", kind: i ? "note" : "email", title, text: "", meta: {} },
      })),
    );
  });
  await ready();
  assert.ok(await linked());
  await page.evaluate(() => window.moreganize.world.ui("detail", "a"));
  await page.waitForFunction(() => document.querySelector(".panel")?.textContent.includes("similar meaning"));
  assert.deepEqual(await page.evaluate(() => [...window.moreganize.now().state.tags.get("a")]), ["kind/email"]);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.setOfflineMode(true);
  await page.reload({ waitUntil: "networkidle0" });
  await ready();
  assert.ok(await linked());
  await page.evaluate(() => window.moreganize.describe("a", "Tickets for a concert in the park"));
  await ready();
  assert.ok(!(await linked()));
  await page.evaluate(() => window.moreganize.describe("a", "My laptop battery drains in an hour"));
  await ready();
  assert.ok(await linked());
  await page.evaluate(() =>
    window.moreganize.commit("user", [{ op: "set", node: "b", field: "dismiss:a", value: "1" }]),
  );
  await ready();
  assert.ok(!(await linked()));
  await page.evaluate(() => window.moreganize.enableSemantic(false));
  await page.waitForFunction(() => window.moreganize.now().neural === "off" && !!window.moreganize.now().associations);
  // In this isolated browser profile only, simulate an incomplete offline model download.
  await page.evaluate(async () => {
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const key of await cache.keys()) if (key.url.endsWith(".onnx")) await cache.put(key, new Response("missing", {status:503}));
    }
    const m = window.moreganize;
    m.commit("source", [{ op:"add", node:{ id:"c",kind:"note",title:"Chemistry lab notes",text:"",meta:{} } }]);
    m.enableSemantic(true);
  });
  await page.waitForFunction(() => window.moreganize.now().neural === "unavailable", {timeout:10000});
  assert.ok(await page.evaluate(() => window.moreganize.now().state.tags.get("c")?.has("course/chemistry")));
  console.log("PASS: automatic filing with model deliberately missing");
  console.log("PASS: neural suggestion, no extra tag, offline reload + re-embedding, correction, dismissal, opt-out");
}
