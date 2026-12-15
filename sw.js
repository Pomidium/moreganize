// moreganize's offline worker. It keeps the app's own files on the device and answers for them when there is no network.
// It touches only this app's own scope: dynamic endpoints and requests to other paths or origins pass by it untouched.
const VERSION = "c5593afb6649";
const FILES = ["./Moreganize-Mac-Setup.zip","./assets/Assistant-Bold-gm-uSS1B.woff2","./assets/Assistant-Medium-DrcxCXg3.woff2","./assets/Assistant-Regular-DVxZuzxb.woff2","./assets/Assistant-SemiBold-SCI4bEL9.woff2","./assets/__vite-browser-external-BXlMOxvv.js","./assets/abnfDiagram-VCTEODGH-BrQ0ncpr.js","./assets/architecture-7GRP2DOG-6QmWlKD7.js","./assets/architectureDiagram-5GKGNRK7-VNcTrYsy.js","./assets/blockDiagram-I7D4REHJ-CoPmfX4x.js","./assets/c4Diagram-7LVT6UL2-BO6GT2K_.js","./assets/channel-DvgmU_09.js","./assets/chunk-2Q5K7J3B-BVXnNLhh.js","./assets/chunk-5VM5RSS4-AlHRxtBP.js","./assets/chunk-EIO257PC-BFVb_ARt.js","./assets/chunk-F27PBJKO-Cod35T4F.js","./assets/chunk-IMKFNOWR-DBcM3kb4.js","./assets/chunk-JWPE2WC7-B1dAC-9P.js","./assets/chunk-POPQ4Y6H-C2wif32I.js","./assets/chunk-SHT3W25Y-DJbsSH6v.js","./assets/chunk-SVP7TREG-BRAwl3C8.js","./assets/chunk-TICWLB2K-bMO89ypJ.js","./assets/chunk-XXDRQBXY-CGMOIyDT.js","./assets/classDiagram-ZZMXUADV-CkPni0XE.js","./assets/classDiagram-v2-VYDZK3BY-CkPni0XE.js","./assets/cmu-serif-latin-500-normal-DU7t8CrI.woff2","./assets/cmu-serif-latin-500-normal-eMHRZCGx.woff","./assets/cmu-serif-latin-700-normal-CKrIBVMO.woff2","./assets/cmu-serif-latin-700-normal-lZXWPzTi.woff","./assets/core-Bx9WQMOG.wasm","./assets/core-CWBx0V62.js","./assets/cose-bilkent-JH36ORCC-Cye68RGm.js","./assets/cynefin-OW5HDTMX-lRieO8fV.js","./assets/cynefinDiagram-5FMLGOSQ-CVt4G-cr.js","./assets/cytoscape.esm-CFkBLF6F.js","./assets/d3-scale-okpWUcMn.js","./assets/dagre-Blc6Ja_V.js","./assets/dagre-GXQ25YYZ-Cv4cSJOl.js","./assets/diagram-S7CK7UJ4-cZix0u9W.js","./assets/diagram-UQ7AKVKN-Cgp0o6Xq.js","./assets/diagram-VSXAHHWV-DKOcGEdS.js","./assets/diagram-VX7I27RA-BeoqCNfp.js","./assets/diagram-Z3DM3KII-D5JYUIPu.js","./assets/directory-open-01563666-D4xXyWb_.js","./assets/directory-open-4ed118d0-1i309Asm.js","./assets/dist-CtmnvlMs.js","./assets/document-XAhc4HlC.js","./assets/ebnfDiagram-PWID7BFC-D6uLO8hB.js","./assets/en-B4ZKOASM-BBaBbMVc.js","./assets/erDiagram-RLTQ6QDP-Jy-PW2uD.js","./assets/es-BM9hKPJJ.js","./assets/eventmodeling-NTZA5JFV-D6gN7FE-.js","./assets/file-open-002ab408-BHUWm0Sh.js","./assets/file-open-7c801643-DZtJT5zp.js","./assets/file-save-3189631c-CO9S4HFW.js","./assets/file-save-745eba88-Bwdfz6OZ.js","./assets/flowDiagram-HODETNUW-CtU7i1B8.js","./assets/ganttDiagram-EL5Y4UJY-D2BtnUlT.js","./assets/gitGraph-4MIJSDKK-dM6GIe_6.js","./assets/gitGraphDiagram-WWUBYQGX-12ztbdOI.js","./assets/image-GAAHSSAO-BV7uOJ-l.js","./assets/image-blob-reduce.esm-CzMjTl9G.js","./assets/index-83SLjJiC.js","./assets/index-DbechG8v.css","./assets/info-A6RAGUB7-Du586LDH.js","./assets/infoDiagram-27XIBGKW-CSznGOtG.js","./assets/ishikawaDiagram-5VMMS53U-CeTvckzI.js","./assets/jetbrains-mono-cyrillic-400-normal-BEIGL1Tu.woff2","./assets/jetbrains-mono-cyrillic-400-normal-ugxPyKxw.woff","./assets/jetbrains-mono-cyrillic-500-normal-DJqRU3vO.woff","./assets/jetbrains-mono-cyrillic-500-normal-DmUKJPL_.woff2","./assets/jetbrains-mono-greek-400-normal-B9oWc5Lo.woff","./assets/jetbrains-mono-greek-400-normal-C190GLew.woff2","./assets/jetbrains-mono-greek-500-normal-D7SFKleX.woff","./assets/jetbrains-mono-greek-500-normal-JpySY46c.woff2","./assets/jetbrains-mono-latin-400-normal-6-qcROiO.woff","./assets/jetbrains-mono-latin-400-normal-V6pRDFza.woff2","./assets/jetbrains-mono-latin-500-normal-BWZEU5yA.woff2","./assets/jetbrains-mono-latin-500-normal-CJOVTJB7.woff","./assets/jetbrains-mono-latin-ext-400-normal-Bc8Ftmh3.woff2","./assets/jetbrains-mono-latin-ext-400-normal-fXTG6kC5.woff","./assets/jetbrains-mono-latin-ext-500-normal-Cut-4mMH.woff2","./assets/jetbrains-mono-latin-ext-500-normal-ckzbgY84.woff","./assets/jetbrains-mono-vietnamese-400-normal-CqNFfHCs.woff","./assets/jetbrains-mono-vietnamese-500-normal-DNRqzVM1.woff","./assets/journeyDiagram-3NMN7TZE-DQm7HX3r.js","./assets/kaa-6HZHGXH3-BU3LMkx3.js","./assets/kanban-definition-UXKFOSKX-CKPbPDzG.js","./assets/katex-BreMo9lq.js","./assets/learn.worker-DFbgG_3u.js","./assets/mermaid-parser.core-DO7BdUx0.js","./assets/mindmap-definition-YA3MSWOX-D6BqUvm-.js","./assets/model-CYhpTxoj.onnx","./assets/notebookPDF-DvfQGAHd.js","./assets/ort-wasm-simd-threaded-_SXXjhZY.wasm","./assets/ort-wasm-simd-threaded-xRxoZKkW.mjs","./assets/packet-AYTQ26CC-BCkroquH.js","./assets/pdf-B6WRkujM.js","./assets/pdf.worker.min-BPK52Uye.js","./assets/pdf.worker.min-CIqJB0yW.mjs","./assets/pegDiagram-XKGWAZYB-g80IAQdH.js","./assets/percentages-BXMCSKIN-bvPHL0kp.js","./assets/pica-ZAyoOdfQ.js","./assets/pie-WAS4IAKB-CZXUjXOG.js","./assets/pieDiagram-E7YTZNPT-HB9tvfRb.js","./assets/quadrantDiagram-AXDQQJYC-CIRpQd0q.js","./assets/radar-RG4KPBEZ-NuEl_tfx.js","./assets/railroad-74A4TZTK-bZnKc3Ai.js","./assets/railroad-abnf-HS5TGJTU-DKNWoi3J.js","./assets/railroad-ebnf-LZEXJU2U-rB4oUQEG.js","./assets/railroad-peg-WCYAUIDC-DEfdfJwz.js","./assets/railroadDiagram-O6MQD6OU-DL3VwAYh.js","./assets/requirementDiagram-BXWQKSXE-58F53c-4.js","./assets/roundRect-D01gJrlt.js","./assets/sankeyDiagram-P5KCCOFB-bVaNbCVF.js","./assets/semantic.worker-CcF7A9kL.js","./assets/sequenceDiagram-WJ2MYXX4-x90Agybr.js","./assets/sizeCapture-INFHLROL-MoxSOyWq.js","./assets/source-sans-3-cyrillic-400-normal-DjhbW-4D.woff2","./assets/source-sans-3-cyrillic-400-normal-DkNBMcYd.woff","./assets/source-sans-3-cyrillic-600-normal-BnFu5nHC.woff2","./assets/source-sans-3-cyrillic-600-normal-CloKWf-q.woff","./assets/source-sans-3-cyrillic-ext-400-normal-BqOlcezh.woff","./assets/source-sans-3-cyrillic-ext-400-normal-BwJdxs7r.woff2","./assets/source-sans-3-cyrillic-ext-600-normal-6AhwUnSr.woff2","./assets/source-sans-3-cyrillic-ext-600-normal-Cjpx_pje.woff","./assets/source-sans-3-greek-400-normal-DZReXJla.woff2","./assets/source-sans-3-greek-400-normal-DyO2Yfz5.woff","./assets/source-sans-3-greek-600-normal-B42bzTIr.woff","./assets/source-sans-3-greek-600-normal-BSO157bq.woff2","./assets/source-sans-3-greek-ext-400-normal-CN4VBqpr.woff","./assets/source-sans-3-greek-ext-400-normal-CpIwTHMM.woff2","./assets/source-sans-3-greek-ext-600-normal-CnpzyT-3.woff","./assets/source-sans-3-greek-ext-600-normal-DynePNDL.woff2","./assets/source-sans-3-latin-400-normal-DQi5PRDE.woff2","./assets/source-sans-3-latin-400-normal-RR2C27NP.woff","./assets/source-sans-3-latin-600-normal-Ck0n4g8U.woff","./assets/source-sans-3-latin-600-normal-DeckBYAU.woff2","./assets/source-sans-3-latin-ext-400-normal-D5P-Ud2J.woff","./assets/source-sans-3-latin-ext-400-normal-UNsKFIBq.woff2","./assets/source-sans-3-latin-ext-600-normal-AEyhgUpm.woff2","./assets/source-sans-3-latin-ext-600-normal-D2VZAM8_.woff","./assets/source-sans-3-vietnamese-400-normal-CwtaIDr2.woff2","./assets/source-sans-3-vietnamese-400-normal-eMQk7hmk.woff","./assets/source-sans-3-vietnamese-600-normal-B2sTNYey.woff2","./assets/source-sans-3-vietnamese-600-normal-BzH4Q14_.woff","./assets/sql-wasm-browser-Bu87Kycj.wasm","./assets/src-CIXBeuCx.js","./assets/stateDiagram-D77RDMKH-BZE840ae.js","./assets/stateDiagram-v2-MP3YSRHH-CtviXQXc.js","./assets/subset-shared.chunk-jDRL6ib8.js","./assets/subset-worker.chunk-DhE4ckVy.js","./assets/swimlanes-42K2YHIH-BoGo1yVI.js","./assets/swimlanesDiagram-VR7AAH4N-CyZ_Fx5Y.js","./assets/timeline-definition-24CTP7MA-CMvVdyvX.js","./assets/treeView-Q6P3EWNA-YrfZ4zXK.js","./assets/treemap-WGGIJYW6-DiZo-ZgE.js","./assets/vennDiagram-4TSXK5OY-cHNXxwsp.js","./assets/wardley-WFR3VGLG-CHMfohgO.js","./assets/wardleyDiagram-VM6X3IG4-D_nP8Kf0.js","./assets/xychartDiagram-S5SC5T6Z-lzRd0cMK.js","./fonts/Assistant/Assistant-Bold.woff2","./fonts/Assistant/Assistant-Medium.woff2","./fonts/Assistant/Assistant-Regular.woff2","./fonts/Assistant/Assistant-SemiBold.woff2","./fonts/Cascadia/CascadiaCode-Regular.woff2","./fonts/ComicShanns/ComicShanns-Regular-279a7b317d12eb88de06167bd672b4b4.woff2","./fonts/ComicShanns/ComicShanns-Regular-6e066e8de2ac57ea9283adb9c24d7f0c.woff2","./fonts/ComicShanns/ComicShanns-Regular-dc6a8806fa96795d7b3be5026f989a17.woff2","./fonts/ComicShanns/ComicShanns-Regular-fcb0fc02dcbee4c9846b3e2508668039.woff2","./fonts/Excalifont/Excalifont-Regular-349fac6ca4700ffec595a7150a0d1e1d.woff2","./fonts/Excalifont/Excalifont-Regular-3f2c5db56cc93c5a6873b1361d730c16.woff2","./fonts/Excalifont/Excalifont-Regular-41b173a47b57366892116a575a43e2b6.woff2","./fonts/Excalifont/Excalifont-Regular-623ccf21b21ef6b3a0d87738f77eb071.woff2","./fonts/Excalifont/Excalifont-Regular-a88b72a24fb54c9f94e3b5fdaa7481c9.woff2","./fonts/Excalifont/Excalifont-Regular-b9dcf9d2e50a1eaf42fc664b50a3fd0d.woff2","./fonts/Excalifont/Excalifont-Regular-be310b9bcd4f1a43f571c46df7809174.woff2","./fonts/Liberation/LiberationSans-Regular.woff2","./fonts/Lilita/Lilita-Regular-i7dPIFZ9Zz-WBtRtedDbYE98RXi4EwSsbg.woff2","./fonts/Lilita/Lilita-Regular-i7dPIFZ9Zz-WBtRtedDbYEF8RXi4EwQ.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTA3j6zbXWjgevT5.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTQ3j6zbXWjgeg.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTk3j6zbXWjgevT5.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTo3j6zbXWjgevT5.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTs3j6zbXWjgevT5.woff2","./fonts/Virgil/Virgil-Regular.woff2","./icon-180.png","./icon-512.png","./icon.svg","./","./manifest.webmanifest","./minilm/LICENSE","./minilm/NOTICE.txt","./minilm/ONNX-LICENSE.txt","./ocr/eng.traineddata.gz","./ocr/tesseract-core-lstm.wasm.js","./ocr/tesseract-core-relaxedsimd-lstm.wasm.js","./ocr/tesseract-core-simd-lstm.wasm.js","./ocr/worker.min.js"];
const LAZY = ["./assets/ar-SA-G6X2FPQ2-Bo1M-BuH.js","./assets/az-AZ-76LH7QW2-B97CH5rD.js","./assets/bg-BG-XCXSNQG7-CU_URTqp.js","./assets/bn-BD-2XOGV67Q-BYoXChGT.js","./assets/ca-ES-6MX7JW3Y-_0BV3LRd.js","./assets/cs-CZ-2BRQDIVT-BByW9X77.js","./assets/da-DK-5WZEPLOC-FlDyU_v2.js","./assets/de-DE-XR44H4JA-Dk3zwrv3.js","./assets/el-GR-BZB4AONW-B6WRECJ9.js","./assets/es-ES-U4NZUMDT-B7rN9OAa.js","./assets/eu-ES-A7QVB2H4-CiOH9W93.js","./assets/fa-IR-HGAKTJCU-CmF2xf7s.js","./assets/fi-FI-Z5N7JZ37-ggtrpMsb.js","./assets/fr-FR-RHASNOE6-DAn4_N9t.js","./assets/gl-ES-HMX3MZ6V-De2XG-aV.js","./assets/he-IL-6SHJWFNN-3Pw4-oLh.js","./assets/hi-IN-IWLTKZ5I-DV2jWgAN.js","./assets/hu-HU-A5ZG7DT2-CM0Gg4cm.js","./assets/id-ID-SAP4L64H-DfUE16Au.js","./assets/it-IT-JPQ66NNP-BRHJ3qz-.js","./assets/ja-JP-DBVTYXUO-BHNl5gCo.js","./assets/kab-KAB-ZGHBKWFO-DxgBwJhw.js","./assets/kk-KZ-P5N5QNE5-BdPFWpAB.js","./assets/km-KH-HSX4SM5Z-D1smHs1W.js","./assets/ko-KR-MTYHY66A-BKTJlP-C.js","./assets/ku-TR-6OUDTVRD-BfyRdNxG.js","./assets/lt-LT-XHIRWOB4-tqtxbFOs.js","./assets/lv-LV-5QDEKY6T-FZi-pDyP.js","./assets/mr-IN-CRQNXWMA-I-4YuzTH.js","./assets/my-MM-5M5IBNSE-DQ7EbMRI.js","./assets/nb-NO-T6EIAALU-CyVLnOYj.js","./assets/nl-NL-IS3SIHDZ-6A3VKjTt.js","./assets/nn-NO-6E72VCQL-D-SCreBf.js","./assets/oc-FR-POXYY2M6-BfYJe3bl.js","./assets/pa-IN-N4M65BXN-PHZiWnTa.js","./assets/pl-PL-T2D74RX3-BFfh-92T.js","./assets/pt-BR-5N22H2LF-BPyDuS8w.js","./assets/pt-PT-UZXXM6DQ-CJbt_ZS1.js","./assets/ro-RO-JPDTUUEW-s7PWNhhV.js","./assets/ru-RU-B4JR7IUQ-DfX8ouxJ.js","./assets/si-LK-N5RQ5JYF-USH0jfFc.js","./assets/sk-SK-C5VTKIMK-CV4zN69h.js","./assets/sl-SI-NN7IZMDC-DW1U96sS.js","./assets/sv-SE-XGPEYMSR-QbWMHgW0.js","./assets/ta-IN-2NMHFXQM-D5a-o95I.js","./assets/th-TH-HPSO5L25-BCiLcD3H.js","./assets/tr-TR-DEFEU3FU-B49IkdRb.js","./assets/uk-UA-QMV73CPH-DLbwIwzM.js","./assets/vi-VN-M7AON7JQ-C99wR2sI.js","./assets/zh-CN-LNUGB5OW-TW4kY_nM.js","./assets/zh-HK-E62DVLB3-DT7j3DI7.js","./assets/zh-TW-RAJ6MFWO-DBQTIPUA.js"];
const PREFIX = "moreganize-" + encodeURIComponent(new URL(self.registration.scope).pathname) + "-";
const CACHE = PREFIX + VERSION;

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
          if (!entry) throw new Error("App and offline assets are from different releases");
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
    // Serve known non-HTML static downloads directly (e.g. Moreganize-Mac-Setup.zip) instead of index.html.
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
