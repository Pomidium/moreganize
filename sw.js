// moreganize's offline worker. It keeps the app's own files on the device and answers for them when there is no network.
// It touches only this app's own scope: dynamic endpoints and requests to other paths or origins pass by it untouched.
const VERSION = "f6fc617475ab";
const FILES = ["./assets/Assistant-Bold-gm-uSS1B.woff2","./assets/Assistant-Medium-DrcxCXg3.woff2","./assets/Assistant-Regular-DVxZuzxb.woff2","./assets/Assistant-SemiBold-SCI4bEL9.woff2","./assets/__vite-browser-external-B_4QXOXx.js","./assets/abnfDiagram-VCTEODGH-M_uz819w.js","./assets/architecture-7GRP2DOG-ePJbsWSW.js","./assets/architectureDiagram-5GKGNRK7-CPJYZe07.js","./assets/blockDiagram-I7D4REHJ-BCsh5P_c.js","./assets/c4Diagram-7LVT6UL2-B9ToM36P.js","./assets/channel-B08rymgi.js","./assets/chunk-2Q5K7J3B-DBpfy2LA.js","./assets/chunk-5VM5RSS4-BDvZbcsU.js","./assets/chunk-EIO257PC-CbKLHEHp.js","./assets/chunk-F27PBJKO-CGArpwfn.js","./assets/chunk-IMKFNOWR-CyhFz2Bv.js","./assets/chunk-JWPE2WC7-7zZUigmV.js","./assets/chunk-POPQ4Y6H-nTeejFod.js","./assets/chunk-SHT3W25Y-3Mf6-8Oq.js","./assets/chunk-SVP7TREG-CGge0VV2.js","./assets/chunk-TICWLB2K-BkWHOjwG.js","./assets/chunk-XXDRQBXY-BVGHA-XI.js","./assets/classDiagram-ZZMXUADV-t8PMN8uZ.js","./assets/classDiagram-v2-VYDZK3BY-t8PMN8uZ.js","./assets/cmu-serif-latin-500-normal-DU7t8CrI.woff2","./assets/cmu-serif-latin-500-normal-eMHRZCGx.woff","./assets/cmu-serif-latin-700-normal-CKrIBVMO.woff2","./assets/cmu-serif-latin-700-normal-lZXWPzTi.woff","./assets/core-Bx9WQMOG.wasm","./assets/core-D8taNQoL.js","./assets/cose-bilkent-JH36ORCC-Cin3nmum.js","./assets/cynefin-OW5HDTMX-BsneYAUr.js","./assets/cynefinDiagram-5FMLGOSQ-Dwro025n.js","./assets/cytoscape.esm-CFkBLF6F.js","./assets/d3-scale-okpWUcMn.js","./assets/dagre-DcJmJtqq.js","./assets/dagre-GXQ25YYZ-LnOD9zlZ.js","./assets/diagram-S7CK7UJ4-CzcfuJpj.js","./assets/diagram-UQ7AKVKN-DqnlEJ1M.js","./assets/diagram-VSXAHHWV-DcHFwgwu.js","./assets/diagram-VX7I27RA-DRIfOZS3.js","./assets/diagram-Z3DM3KII-CUzHPtJ4.js","./assets/directory-open-01563666-D4xXyWb_.js","./assets/directory-open-4ed118d0-1i309Asm.js","./assets/dist-DDHqwlfM.js","./assets/document-C-o1sesb.js","./assets/ebnfDiagram-PWID7BFC-Dm8tPj_I.js","./assets/en-B4ZKOASM-19u7-14v.js","./assets/erDiagram-RLTQ6QDP-1ABYiEYf.js","./assets/es-B5p6s9uu.js","./assets/eventmodeling-NTZA5JFV-C8EwC6zX.js","./assets/file-open-002ab408-BHUWm0Sh.js","./assets/file-open-7c801643-DZtJT5zp.js","./assets/file-save-3189631c-CO9S4HFW.js","./assets/file-save-745eba88-Bwdfz6OZ.js","./assets/flowDiagram-HODETNUW-RYiQgNNk.js","./assets/ganttDiagram-EL5Y4UJY-3JWc68r3.js","./assets/gitGraph-4MIJSDKK-CckRBv20.js","./assets/gitGraphDiagram-WWUBYQGX-DwU5gjcS.js","./assets/image-GAAHSSAO-BmQxU0sn.js","./assets/image-blob-reduce.esm-CzMjTl9G.js","./assets/index-B51qM7wI.js","./assets/index-BY2btqOJ.css","./assets/info-A6RAGUB7-CGmGUkHW.js","./assets/infoDiagram-27XIBGKW-DxJmS0ie.js","./assets/ishikawaDiagram-5VMMS53U-DEcc4SEQ.js","./assets/jetbrains-mono-cyrillic-400-normal-BEIGL1Tu.woff2","./assets/jetbrains-mono-cyrillic-400-normal-ugxPyKxw.woff","./assets/jetbrains-mono-cyrillic-500-normal-DJqRU3vO.woff","./assets/jetbrains-mono-cyrillic-500-normal-DmUKJPL_.woff2","./assets/jetbrains-mono-greek-400-normal-B9oWc5Lo.woff","./assets/jetbrains-mono-greek-400-normal-C190GLew.woff2","./assets/jetbrains-mono-greek-500-normal-D7SFKleX.woff","./assets/jetbrains-mono-greek-500-normal-JpySY46c.woff2","./assets/jetbrains-mono-latin-400-normal-6-qcROiO.woff","./assets/jetbrains-mono-latin-400-normal-V6pRDFza.woff2","./assets/jetbrains-mono-latin-500-normal-BWZEU5yA.woff2","./assets/jetbrains-mono-latin-500-normal-CJOVTJB7.woff","./assets/jetbrains-mono-latin-ext-400-normal-Bc8Ftmh3.woff2","./assets/jetbrains-mono-latin-ext-400-normal-fXTG6kC5.woff","./assets/jetbrains-mono-latin-ext-500-normal-Cut-4mMH.woff2","./assets/jetbrains-mono-latin-ext-500-normal-ckzbgY84.woff","./assets/jetbrains-mono-vietnamese-400-normal-CqNFfHCs.woff","./assets/jetbrains-mono-vietnamese-500-normal-DNRqzVM1.woff","./assets/journeyDiagram-3NMN7TZE-T1-v-EHm.js","./assets/kaa-6HZHGXH3-BLqU-7yd.js","./assets/kanban-definition-UXKFOSKX-Beurn0ji.js","./assets/katex-BreMo9lq.js","./assets/learn.worker-DFbgG_3u.js","./assets/mermaid-parser.core-CJ2vLu6u.js","./assets/mindmap-definition-YA3MSWOX-6YMZ2San.js","./assets/model-CYhpTxoj.onnx","./assets/notebookPDF-DGfED8ga.js","./assets/ort-wasm-simd-threaded-_SXXjhZY.wasm","./assets/ort-wasm-simd-threaded-xRxoZKkW.mjs","./assets/packet-AYTQ26CC-COVzZ06M.js","./assets/pdf-B6WRkujM.js","./assets/pdf.worker.min-BPK52Uye.js","./assets/pdf.worker.min-CIqJB0yW.mjs","./assets/pegDiagram-XKGWAZYB-BQxF3NPh.js","./assets/percentages-BXMCSKIN-C4ORhc2D.js","./assets/pica-BotnTuHA.js","./assets/pie-WAS4IAKB-Dxf6HX4c.js","./assets/pieDiagram-E7YTZNPT-C6wH0KkA.js","./assets/quadrantDiagram-AXDQQJYC-D3Za5JHP.js","./assets/radar-RG4KPBEZ-DV7gzoqX.js","./assets/railroad-74A4TZTK-BUUingCy.js","./assets/railroad-abnf-HS5TGJTU-DxA03qEE.js","./assets/railroad-ebnf-LZEXJU2U-Bdkl2dMU.js","./assets/railroad-peg-WCYAUIDC-BZoe3J58.js","./assets/railroadDiagram-O6MQD6OU-BVkRZHZ1.js","./assets/requirementDiagram-BXWQKSXE-UJO2G4eO.js","./assets/roundRect-D01gJrlt.js","./assets/sankeyDiagram-P5KCCOFB-C3014RWV.js","./assets/semantic.worker-CcF7A9kL.js","./assets/sequenceDiagram-WJ2MYXX4-_1exo9Gh.js","./assets/sizeCapture-INFHLROL-CQ3CG0ZP.js","./assets/source-sans-3-cyrillic-400-normal-DjhbW-4D.woff2","./assets/source-sans-3-cyrillic-400-normal-DkNBMcYd.woff","./assets/source-sans-3-cyrillic-600-normal-BnFu5nHC.woff2","./assets/source-sans-3-cyrillic-600-normal-CloKWf-q.woff","./assets/source-sans-3-cyrillic-ext-400-normal-BqOlcezh.woff","./assets/source-sans-3-cyrillic-ext-400-normal-BwJdxs7r.woff2","./assets/source-sans-3-cyrillic-ext-600-normal-6AhwUnSr.woff2","./assets/source-sans-3-cyrillic-ext-600-normal-Cjpx_pje.woff","./assets/source-sans-3-greek-400-normal-DZReXJla.woff2","./assets/source-sans-3-greek-400-normal-DyO2Yfz5.woff","./assets/source-sans-3-greek-600-normal-B42bzTIr.woff","./assets/source-sans-3-greek-600-normal-BSO157bq.woff2","./assets/source-sans-3-greek-ext-400-normal-CN4VBqpr.woff","./assets/source-sans-3-greek-ext-400-normal-CpIwTHMM.woff2","./assets/source-sans-3-greek-ext-600-normal-CnpzyT-3.woff","./assets/source-sans-3-greek-ext-600-normal-DynePNDL.woff2","./assets/source-sans-3-latin-400-normal-DQi5PRDE.woff2","./assets/source-sans-3-latin-400-normal-RR2C27NP.woff","./assets/source-sans-3-latin-600-normal-Ck0n4g8U.woff","./assets/source-sans-3-latin-600-normal-DeckBYAU.woff2","./assets/source-sans-3-latin-ext-400-normal-D5P-Ud2J.woff","./assets/source-sans-3-latin-ext-400-normal-UNsKFIBq.woff2","./assets/source-sans-3-latin-ext-600-normal-AEyhgUpm.woff2","./assets/source-sans-3-latin-ext-600-normal-D2VZAM8_.woff","./assets/source-sans-3-vietnamese-400-normal-CwtaIDr2.woff2","./assets/source-sans-3-vietnamese-400-normal-eMQk7hmk.woff","./assets/source-sans-3-vietnamese-600-normal-B2sTNYey.woff2","./assets/source-sans-3-vietnamese-600-normal-BzH4Q14_.woff","./assets/sql-wasm-browser-Bu87Kycj.wasm","./assets/src-CmqO87hu.js","./assets/stateDiagram-D77RDMKH-ChqxlRlA.js","./assets/stateDiagram-v2-MP3YSRHH-DYvbzU6_.js","./assets/subset-shared.chunk-COazI6PT.js","./assets/subset-worker.chunk-BF_W-5Nb.js","./assets/swimlanes-42K2YHIH-phzPkeM4.js","./assets/swimlanesDiagram-VR7AAH4N-DPsDhVGe.js","./assets/timeline-definition-24CTP7MA-B2w94dFB.js","./assets/treeView-Q6P3EWNA-DYf4S5-b.js","./assets/treemap-WGGIJYW6-DCC3e6RS.js","./assets/vennDiagram-4TSXK5OY-B51ES-AD.js","./assets/wardley-WFR3VGLG-BjEAmADK.js","./assets/wardleyDiagram-VM6X3IG4-dhj2UvQ7.js","./assets/xychartDiagram-S5SC5T6Z-DLGQC5SQ.js","./fonts/Assistant/Assistant-Bold.woff2","./fonts/Assistant/Assistant-Medium.woff2","./fonts/Assistant/Assistant-Regular.woff2","./fonts/Assistant/Assistant-SemiBold.woff2","./fonts/Cascadia/CascadiaCode-Regular.woff2","./fonts/ComicShanns/ComicShanns-Regular-279a7b317d12eb88de06167bd672b4b4.woff2","./fonts/ComicShanns/ComicShanns-Regular-6e066e8de2ac57ea9283adb9c24d7f0c.woff2","./fonts/ComicShanns/ComicShanns-Regular-dc6a8806fa96795d7b3be5026f989a17.woff2","./fonts/ComicShanns/ComicShanns-Regular-fcb0fc02dcbee4c9846b3e2508668039.woff2","./fonts/Excalifont/Excalifont-Regular-349fac6ca4700ffec595a7150a0d1e1d.woff2","./fonts/Excalifont/Excalifont-Regular-3f2c5db56cc93c5a6873b1361d730c16.woff2","./fonts/Excalifont/Excalifont-Regular-41b173a47b57366892116a575a43e2b6.woff2","./fonts/Excalifont/Excalifont-Regular-623ccf21b21ef6b3a0d87738f77eb071.woff2","./fonts/Excalifont/Excalifont-Regular-a88b72a24fb54c9f94e3b5fdaa7481c9.woff2","./fonts/Excalifont/Excalifont-Regular-b9dcf9d2e50a1eaf42fc664b50a3fd0d.woff2","./fonts/Excalifont/Excalifont-Regular-be310b9bcd4f1a43f571c46df7809174.woff2","./fonts/Liberation/LiberationSans-Regular.woff2","./fonts/Lilita/Lilita-Regular-i7dPIFZ9Zz-WBtRtedDbYE98RXi4EwSsbg.woff2","./fonts/Lilita/Lilita-Regular-i7dPIFZ9Zz-WBtRtedDbYEF8RXi4EwQ.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTA3j6zbXWjgevT5.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTQ3j6zbXWjgeg.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTk3j6zbXWjgevT5.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTo3j6zbXWjgevT5.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTs3j6zbXWjgevT5.woff2","./fonts/Virgil/Virgil-Regular.woff2","./icon-180.png","./icon-512.png","./icon.svg","./","./manifest.webmanifest","./minilm/LICENSE","./minilm/NOTICE.txt","./minilm/ONNX-LICENSE.txt","./ocr/eng.traineddata.gz","./ocr/tesseract-core-lstm.wasm.js","./ocr/tesseract-core-relaxedsimd-lstm.wasm.js","./ocr/tesseract-core-simd-lstm.wasm.js","./ocr/worker.min.js"];
const LAZY = ["./assets/ar-SA-G6X2FPQ2-Dao4os97.js","./assets/az-AZ-76LH7QW2-DPE_JuSq.js","./assets/bg-BG-XCXSNQG7-DPn15hiZ.js","./assets/bn-BD-2XOGV67Q-CfvZy8aC.js","./assets/ca-ES-6MX7JW3Y-BCkEojzS.js","./assets/cs-CZ-2BRQDIVT-CFcSMEUl.js","./assets/da-DK-5WZEPLOC-CUxjaCEf.js","./assets/de-DE-XR44H4JA-R-PRg-FE.js","./assets/el-GR-BZB4AONW-BDHxMuas.js","./assets/es-ES-U4NZUMDT-aCixcj0w.js","./assets/eu-ES-A7QVB2H4-C4cYqDHt.js","./assets/fa-IR-HGAKTJCU-CuKHFshE.js","./assets/fi-FI-Z5N7JZ37-C8NlHe42.js","./assets/fr-FR-RHASNOE6-DHeqykRX.js","./assets/gl-ES-HMX3MZ6V-M1OJOxnP.js","./assets/he-IL-6SHJWFNN-BAPYrRvo.js","./assets/hi-IN-IWLTKZ5I-Clqi01ji.js","./assets/hu-HU-A5ZG7DT2-B6s8XE4k.js","./assets/id-ID-SAP4L64H-CDAnn9W9.js","./assets/it-IT-JPQ66NNP-BB9BEnoU.js","./assets/ja-JP-DBVTYXUO-aJyvSINj.js","./assets/kab-KAB-ZGHBKWFO-_bD7O2Du.js","./assets/kk-KZ-P5N5QNE5-CrHHM8_O.js","./assets/km-KH-HSX4SM5Z-DO1a9dKg.js","./assets/ko-KR-MTYHY66A-CRRRK-U7.js","./assets/ku-TR-6OUDTVRD-CCu3LBg3.js","./assets/lt-LT-XHIRWOB4-xHHrF9PE.js","./assets/lv-LV-5QDEKY6T-DI0nWa7M.js","./assets/mr-IN-CRQNXWMA-DEuYZaVt.js","./assets/my-MM-5M5IBNSE-DDjzAYT4.js","./assets/nb-NO-T6EIAALU-BTsUN3ju.js","./assets/nl-NL-IS3SIHDZ-DBpdtMN2.js","./assets/nn-NO-6E72VCQL-LSYpa5Hn.js","./assets/oc-FR-POXYY2M6-BnQ6-Z_K.js","./assets/pa-IN-N4M65BXN-vrzOEQvv.js","./assets/pl-PL-T2D74RX3-pT8dny3k.js","./assets/pt-BR-5N22H2LF-DonyZMQT.js","./assets/pt-PT-UZXXM6DQ-D-xReE19.js","./assets/ro-RO-JPDTUUEW-D8nCVepN.js","./assets/ru-RU-B4JR7IUQ-DEa-X50h.js","./assets/si-LK-N5RQ5JYF-BfXqE-K9.js","./assets/sk-SK-C5VTKIMK-BVWu2mQs.js","./assets/sl-SI-NN7IZMDC-BPTSeR5l.js","./assets/sv-SE-XGPEYMSR-ObwROSmR.js","./assets/ta-IN-2NMHFXQM-B39tjxPO.js","./assets/th-TH-HPSO5L25-DbzOoYMz.js","./assets/tr-TR-DEFEU3FU-C0eQYzbp.js","./assets/uk-UA-QMV73CPH-CMVayz35.js","./assets/vi-VN-M7AON7JQ-gorT0EVg.js","./assets/zh-CN-LNUGB5OW-B97hxyjD.js","./assets/zh-HK-E62DVLB3-InuWjeoD.js","./assets/zh-TW-RAJ6MFWO-Ll3h7KKW.js"];
const PREFIX = "moreganize-" + encodeURIComponent(new URL(self.registration.scope).pathname) + "-";
const CACHE = PREFIX + VERSION;
self.addEventListener('message', event => {
  if (event.data === 'moreganize-release') event.ports[0]?.postMessage(VERSION);
});

const toURL = (f) => new URL(f, self.registration.scope).href;
let allowed;
const getAllowed = () => (allowed ??= new Set([...FILES, ...LAZY].map(toURL)));
const isHTML = (r) => (r.headers.get("content-type") || "").toLowerCase().includes("text/html");
const isNoStore = (r) => /(?:^|,)\s*(?:no-store|private)\b/i.test(r.headers.get("cache-control") || "");
const validAsset = (r, expectHTML) =>
  r.status === 200 &&
  r.type === "basic" &&
  !r.redirected &&
  (expectHTML ? isHTML(r) : !isHTML(r));

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // A missing optional model or a nearly full device must not prevent the base app installing.
    const optional = (f) => /\/(model-|ort-wasm-|semantic\.worker-)/.test(f);
    const files = FILES.filter((f) => !optional(f));
    const opts = { cache: "reload", credentials: "omit", mode: "same-origin", redirect: "error" };
    for (let i = 0; i < files.length; i += 8) {
      await Promise.all(files.slice(i, i + 8).map(async (f) => {
        const r = await fetch(f, opts);
        if (!validAsset(r, f === "./")) throw new Error("could not keep " + f);
        if (f === "./") {
          const html = await r.clone().text();
          const entry = FILES.find((name) => /^\.\/assets\/index-[\w-]+\.js$/.test(name) && html.includes('src="' + name + '"'));
          if (!entry || !html.includes('data-release="' + VERSION + '"')) throw new Error("App and offline assets are from different releases");
        }
        await cache.put(toURL(f), r);
      }));
    }
    await Promise.allSettled(FILES.filter(optional).map(async (f) => {
      const r = await fetch(f, opts);
      if (validAsset(r, false)) await cache.put(toURL(f), r);
    }));
    // Switch future navigations only after the new shell is complete. Never
    // reload a live drawing or signup form to force it onto another release.
    await self.skipWaiting();
  })().catch(async (error) => { await caches.delete(CACHE); throw error; }));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    // A pinned tab may still need its old lazy imports. Keep one previous
    // release while tabs are open; retire older copies on the next install.
    const old = [];
    for (const name of await caches.keys()) {
      if (name === CACHE) continue;
      const legacy = /^moreganize-[a-f0-9]{12}$/.test(name);
      if (name.startsWith(PREFIX) || (legacy && await (await caches.open(name)).match(self.registration.scope))) old.push(name);
    }
    const tabs = await self.clients.matchAll({type:'window',includeUncontrolled:true});
    if (tabs.some(tab=>tab.url.startsWith(self.registration.scope))) old.pop();
    for (const name of old) await caches.delete(name);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request, url = new URL(req.url);
  const scope = self.registration.scope;
  if (req.method !== "GET" || url.origin !== self.location.origin || !url.href.startsWith(scope)) return;
  const rel = url.href.slice(scope.length).split(/[?#]/)[0];
  if (rel === "sw.js" || rel.startsWith("__moreganize/")) return;

  const clean = url.origin + url.pathname;
  const known = getAllowed();

  if (req.mode === "navigate") {
    // Serve known non-HTML static downloads directly instead of index.html.
    if (clean !== scope && clean !== scope + "index.html" && known.has(clean)) {
      event.respondWith((async () => (await (await caches.open(CACHE)).match(clean)) ?? fetch(req))());
      return;
    }
    // Never splice a newer HTML shell into an older offline cache.
    event.respondWith((async () => (await (await caches.open(CACHE)).match(scope)) ?? fetch(req))());
    return;
  }

  // Only intercept known static app files; never cache unrelated dynamic same-origin responses.
  if (!known.has(clean)) {
    // Only fall back for versioned static assets, never a document or user data.
    if (/^assets\/[^/]+-[\w-]{8}\.(js|css|wasm|onnx)$/.test(rel)) {
      event.respondWith((async()=>{
        for (const name of await caches.keys()) {
          if (name === CACHE || !(name.startsWith(PREFIX) || /^moreganize-[a-f0-9]{12}$/.test(name))) continue;
          const hit = await (await caches.open(name)).match(clean);
          if (hit) return hit;
        }
        return fetch(req);
      })());
    }
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const kept = await cache.match(clean);
    if (kept) return kept;
    const r = await fetch(req);
    if (validAsset(r, clean === scope) && !isNoStore(r)) await cache.put(clean, r.clone()).catch(()=>{});
    return r;
  })());
});
