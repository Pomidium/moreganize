// moreganize's offline worker. It keeps the app's own files on the device and answers for them when there is no network.
// It touches only this app's own scope: dynamic endpoints and requests to other paths or origins pass by it untouched.
const VERSION = "4a27005d8c37";
const FILES = ["./Moreganize-Mac-Setup.zip","./assets/Assistant-Bold-gm-uSS1B.woff2","./assets/Assistant-Medium-DrcxCXg3.woff2","./assets/Assistant-Regular-DVxZuzxb.woff2","./assets/Assistant-SemiBold-SCI4bEL9.woff2","./assets/__vite-browser-external-CmHUWG3g.js","./assets/abnfDiagram-VCTEODGH-BlQ9fO_7.js","./assets/architecture-7GRP2DOG-CRPxvQve.js","./assets/architectureDiagram-5GKGNRK7-DWOMRB-C.js","./assets/blockDiagram-I7D4REHJ-CZP6B3gy.js","./assets/c4Diagram-7LVT6UL2-Fuvt6XWq.js","./assets/channel-DobOZvDr.js","./assets/chunk-2Q5K7J3B-BYK880Gv.js","./assets/chunk-5VM5RSS4-BZkUffOY.js","./assets/chunk-EIO257PC-7hc8Ee3j.js","./assets/chunk-F27PBJKO-C0N-tnf6.js","./assets/chunk-IMKFNOWR-BxgCVa72.js","./assets/chunk-JWPE2WC7-nCcnVLRz.js","./assets/chunk-POPQ4Y6H-Dzfa49hR.js","./assets/chunk-SHT3W25Y-CPFuB32W.js","./assets/chunk-SVP7TREG-I_myiNjV.js","./assets/chunk-TICWLB2K-JBF9wal8.js","./assets/chunk-XXDRQBXY-1SFx1a1J.js","./assets/classDiagram-ZZMXUADV-DxBM-u1O.js","./assets/classDiagram-v2-VYDZK3BY-DxBM-u1O.js","./assets/cmu-serif-latin-500-normal-DU7t8CrI.woff2","./assets/cmu-serif-latin-500-normal-eMHRZCGx.woff","./assets/cmu-serif-latin-700-normal-CKrIBVMO.woff2","./assets/cmu-serif-latin-700-normal-lZXWPzTi.woff","./assets/core-Bx9WQMOG.wasm","./assets/core-CS8bAp5o.js","./assets/cose-bilkent-JH36ORCC-Dkj8Mo-v.js","./assets/cynefin-OW5HDTMX-Dtm9QfNw.js","./assets/cynefinDiagram-5FMLGOSQ-DHjdpNmw.js","./assets/cytoscape.esm-CFkBLF6F.js","./assets/d3-scale-okpWUcMn.js","./assets/dagre-Bm5PmzjD.js","./assets/dagre-GXQ25YYZ-BRFmlJek.js","./assets/diagram-S7CK7UJ4-DlWXFzOm.js","./assets/diagram-UQ7AKVKN-D6xvWJfl.js","./assets/diagram-VSXAHHWV-_AnX7ePx.js","./assets/diagram-VX7I27RA-CMEDeH3x.js","./assets/diagram-Z3DM3KII-CpNSQKEH.js","./assets/directory-open-01563666-D4xXyWb_.js","./assets/directory-open-4ed118d0-1i309Asm.js","./assets/dist-DhY_wDgn.js","./assets/document-C-j7cr95.js","./assets/ebnfDiagram-PWID7BFC-CcJR8K7u.js","./assets/en-B4ZKOASM-BCkt-c0S.js","./assets/erDiagram-RLTQ6QDP-COw9VtiX.js","./assets/es-CPQ0b931.js","./assets/eventmodeling-NTZA5JFV--7ZjKJj6.js","./assets/file-open-002ab408-BHUWm0Sh.js","./assets/file-open-7c801643-DZtJT5zp.js","./assets/file-save-3189631c-CO9S4HFW.js","./assets/file-save-745eba88-Bwdfz6OZ.js","./assets/flowDiagram-HODETNUW-CPmgnql1.js","./assets/ganttDiagram-EL5Y4UJY-CIXqQZxA.js","./assets/gitGraph-4MIJSDKK-B2cAHDfE.js","./assets/gitGraphDiagram-WWUBYQGX-By-xbah4.js","./assets/image-GAAHSSAO-CoJMkAqQ.js","./assets/image-blob-reduce.esm-CzMjTl9G.js","./assets/index-CTbiJJV1.css","./assets/index-OyJYf8xj.js","./assets/info-A6RAGUB7-DMeWzves.js","./assets/infoDiagram-27XIBGKW-Cl0X-Dp7.js","./assets/ishikawaDiagram-5VMMS53U-CaUmEQnx.js","./assets/jetbrains-mono-cyrillic-400-normal-BEIGL1Tu.woff2","./assets/jetbrains-mono-cyrillic-400-normal-ugxPyKxw.woff","./assets/jetbrains-mono-cyrillic-500-normal-DJqRU3vO.woff","./assets/jetbrains-mono-cyrillic-500-normal-DmUKJPL_.woff2","./assets/jetbrains-mono-greek-400-normal-B9oWc5Lo.woff","./assets/jetbrains-mono-greek-400-normal-C190GLew.woff2","./assets/jetbrains-mono-greek-500-normal-D7SFKleX.woff","./assets/jetbrains-mono-greek-500-normal-JpySY46c.woff2","./assets/jetbrains-mono-latin-400-normal-6-qcROiO.woff","./assets/jetbrains-mono-latin-400-normal-V6pRDFza.woff2","./assets/jetbrains-mono-latin-500-normal-BWZEU5yA.woff2","./assets/jetbrains-mono-latin-500-normal-CJOVTJB7.woff","./assets/jetbrains-mono-latin-ext-400-normal-Bc8Ftmh3.woff2","./assets/jetbrains-mono-latin-ext-400-normal-fXTG6kC5.woff","./assets/jetbrains-mono-latin-ext-500-normal-Cut-4mMH.woff2","./assets/jetbrains-mono-latin-ext-500-normal-ckzbgY84.woff","./assets/jetbrains-mono-vietnamese-400-normal-CqNFfHCs.woff","./assets/jetbrains-mono-vietnamese-500-normal-DNRqzVM1.woff","./assets/journeyDiagram-3NMN7TZE-46tvi2QS.js","./assets/kaa-6HZHGXH3-ChI22Pw3.js","./assets/kanban-definition-UXKFOSKX-C8tfWzfa.js","./assets/katex-BreMo9lq.js","./assets/learn.worker-DFbgG_3u.js","./assets/mermaid-parser.core-d9fVKckS.js","./assets/mindmap-definition-YA3MSWOX-DdhVM7pR.js","./assets/model-CYhpTxoj.onnx","./assets/notebookPDF-P6Y3VjTB.js","./assets/ort-wasm-simd-threaded-_SXXjhZY.wasm","./assets/ort-wasm-simd-threaded-xRxoZKkW.mjs","./assets/packet-AYTQ26CC-DL58CRci.js","./assets/pdf-B6WRkujM.js","./assets/pdf.worker.min-BPK52Uye.js","./assets/pdf.worker.min-CIqJB0yW.mjs","./assets/pegDiagram-XKGWAZYB-27PWuhJU.js","./assets/percentages-BXMCSKIN-B-vblvGs.js","./assets/pica-BoKeFFyd.js","./assets/pie-WAS4IAKB-DAI2fCNQ.js","./assets/pieDiagram-E7YTZNPT-CDyZ641R.js","./assets/quadrantDiagram-AXDQQJYC-CCrXfVfk.js","./assets/radar-RG4KPBEZ-CtkXCj4E.js","./assets/railroad-74A4TZTK-Ce4OlbbD.js","./assets/railroad-abnf-HS5TGJTU-CgJZ572E.js","./assets/railroad-ebnf-LZEXJU2U-BkajyTSr.js","./assets/railroad-peg-WCYAUIDC-C3_neSnH.js","./assets/railroadDiagram-O6MQD6OU-D87CnQLm.js","./assets/requirementDiagram-BXWQKSXE-BUegKPrM.js","./assets/roundRect-D01gJrlt.js","./assets/sankeyDiagram-P5KCCOFB-DtYd4rFN.js","./assets/semantic.worker-CcF7A9kL.js","./assets/sequenceDiagram-WJ2MYXX4-DKTdm62t.js","./assets/sizeCapture-INFHLROL-DDm2Qmnq.js","./assets/source-sans-3-cyrillic-400-normal-DjhbW-4D.woff2","./assets/source-sans-3-cyrillic-400-normal-DkNBMcYd.woff","./assets/source-sans-3-cyrillic-600-normal-BnFu5nHC.woff2","./assets/source-sans-3-cyrillic-600-normal-CloKWf-q.woff","./assets/source-sans-3-cyrillic-ext-400-normal-BqOlcezh.woff","./assets/source-sans-3-cyrillic-ext-400-normal-BwJdxs7r.woff2","./assets/source-sans-3-cyrillic-ext-600-normal-6AhwUnSr.woff2","./assets/source-sans-3-cyrillic-ext-600-normal-Cjpx_pje.woff","./assets/source-sans-3-greek-400-normal-DZReXJla.woff2","./assets/source-sans-3-greek-400-normal-DyO2Yfz5.woff","./assets/source-sans-3-greek-600-normal-B42bzTIr.woff","./assets/source-sans-3-greek-600-normal-BSO157bq.woff2","./assets/source-sans-3-greek-ext-400-normal-CN4VBqpr.woff","./assets/source-sans-3-greek-ext-400-normal-CpIwTHMM.woff2","./assets/source-sans-3-greek-ext-600-normal-CnpzyT-3.woff","./assets/source-sans-3-greek-ext-600-normal-DynePNDL.woff2","./assets/source-sans-3-latin-400-normal-DQi5PRDE.woff2","./assets/source-sans-3-latin-400-normal-RR2C27NP.woff","./assets/source-sans-3-latin-600-normal-Ck0n4g8U.woff","./assets/source-sans-3-latin-600-normal-DeckBYAU.woff2","./assets/source-sans-3-latin-ext-400-normal-D5P-Ud2J.woff","./assets/source-sans-3-latin-ext-400-normal-UNsKFIBq.woff2","./assets/source-sans-3-latin-ext-600-normal-AEyhgUpm.woff2","./assets/source-sans-3-latin-ext-600-normal-D2VZAM8_.woff","./assets/source-sans-3-vietnamese-400-normal-CwtaIDr2.woff2","./assets/source-sans-3-vietnamese-400-normal-eMQk7hmk.woff","./assets/source-sans-3-vietnamese-600-normal-B2sTNYey.woff2","./assets/source-sans-3-vietnamese-600-normal-BzH4Q14_.woff","./assets/sql-wasm-browser-Bu87Kycj.wasm","./assets/src-D3-I8zZ8.js","./assets/stateDiagram-D77RDMKH-BkH6_L0l.js","./assets/stateDiagram-v2-MP3YSRHH-CixhUrUb.js","./assets/subset-shared.chunk-CB1iNyQO.js","./assets/subset-worker.chunk-C0-w8Bw7.js","./assets/swimlanes-42K2YHIH-GBsDS8pT.js","./assets/swimlanesDiagram-VR7AAH4N-BfdBDwvV.js","./assets/timeline-definition-24CTP7MA-_5BoOiil.js","./assets/treeView-Q6P3EWNA-DmbWSkQg.js","./assets/treemap-WGGIJYW6-Ccmc6O4v.js","./assets/vennDiagram-4TSXK5OY-BYiANnTO.js","./assets/wardley-WFR3VGLG-DfAMzdk9.js","./assets/wardleyDiagram-VM6X3IG4-BFkshX3C.js","./assets/xychartDiagram-S5SC5T6Z-DOr6cNSx.js","./fonts/Assistant/Assistant-Bold.woff2","./fonts/Assistant/Assistant-Medium.woff2","./fonts/Assistant/Assistant-Regular.woff2","./fonts/Assistant/Assistant-SemiBold.woff2","./fonts/Cascadia/CascadiaCode-Regular.woff2","./fonts/ComicShanns/ComicShanns-Regular-279a7b317d12eb88de06167bd672b4b4.woff2","./fonts/ComicShanns/ComicShanns-Regular-6e066e8de2ac57ea9283adb9c24d7f0c.woff2","./fonts/ComicShanns/ComicShanns-Regular-dc6a8806fa96795d7b3be5026f989a17.woff2","./fonts/ComicShanns/ComicShanns-Regular-fcb0fc02dcbee4c9846b3e2508668039.woff2","./fonts/Excalifont/Excalifont-Regular-349fac6ca4700ffec595a7150a0d1e1d.woff2","./fonts/Excalifont/Excalifont-Regular-3f2c5db56cc93c5a6873b1361d730c16.woff2","./fonts/Excalifont/Excalifont-Regular-41b173a47b57366892116a575a43e2b6.woff2","./fonts/Excalifont/Excalifont-Regular-623ccf21b21ef6b3a0d87738f77eb071.woff2","./fonts/Excalifont/Excalifont-Regular-a88b72a24fb54c9f94e3b5fdaa7481c9.woff2","./fonts/Excalifont/Excalifont-Regular-b9dcf9d2e50a1eaf42fc664b50a3fd0d.woff2","./fonts/Excalifont/Excalifont-Regular-be310b9bcd4f1a43f571c46df7809174.woff2","./fonts/Liberation/LiberationSans-Regular.woff2","./fonts/Lilita/Lilita-Regular-i7dPIFZ9Zz-WBtRtedDbYE98RXi4EwSsbg.woff2","./fonts/Lilita/Lilita-Regular-i7dPIFZ9Zz-WBtRtedDbYEF8RXi4EwQ.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTA3j6zbXWjgevT5.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTQ3j6zbXWjgeg.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTk3j6zbXWjgevT5.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTo3j6zbXWjgevT5.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTs3j6zbXWjgevT5.woff2","./fonts/Virgil/Virgil-Regular.woff2","./icon-180.png","./icon-512.png","./icon.svg","./","./manifest.webmanifest","./minilm/LICENSE","./minilm/NOTICE.txt","./minilm/ONNX-LICENSE.txt","./ocr/eng.traineddata.gz","./ocr/tesseract-core-lstm.wasm.js","./ocr/tesseract-core-relaxedsimd-lstm.wasm.js","./ocr/tesseract-core-simd-lstm.wasm.js","./ocr/worker.min.js"];
const LAZY = ["./assets/ar-SA-G6X2FPQ2-NDr0cuHG.js","./assets/az-AZ-76LH7QW2-BuIVzWRW.js","./assets/bg-BG-XCXSNQG7-_gJ5GdTT.js","./assets/bn-BD-2XOGV67Q-D6tIG13i.js","./assets/ca-ES-6MX7JW3Y-BLlb4o2E.js","./assets/cs-CZ-2BRQDIVT-uVDZ5UAi.js","./assets/da-DK-5WZEPLOC-DpAHYxAo.js","./assets/de-DE-XR44H4JA-D93wBmNl.js","./assets/el-GR-BZB4AONW-YwiTGsi5.js","./assets/es-ES-U4NZUMDT-DWuv8S7t.js","./assets/eu-ES-A7QVB2H4-BSpfOeF9.js","./assets/fa-IR-HGAKTJCU-1F2WJdZ-.js","./assets/fi-FI-Z5N7JZ37-BLA1I65N.js","./assets/fr-FR-RHASNOE6-Dz11Ddid.js","./assets/gl-ES-HMX3MZ6V-qq2Sk3Gq.js","./assets/he-IL-6SHJWFNN-DLZrweWT.js","./assets/hi-IN-IWLTKZ5I-F03PwPAm.js","./assets/hu-HU-A5ZG7DT2-4WF5YklQ.js","./assets/id-ID-SAP4L64H-CCtG1aB4.js","./assets/it-IT-JPQ66NNP-CWQQbgcC.js","./assets/ja-JP-DBVTYXUO-ClSZS8vB.js","./assets/kab-KAB-ZGHBKWFO-CSG3cvLg.js","./assets/kk-KZ-P5N5QNE5-D1PkU51B.js","./assets/km-KH-HSX4SM5Z-BulceaF_.js","./assets/ko-KR-MTYHY66A-4b6JqRWM.js","./assets/ku-TR-6OUDTVRD-B-ACoYy4.js","./assets/lt-LT-XHIRWOB4-CifZ42cX.js","./assets/lv-LV-5QDEKY6T-DU2yE0VN.js","./assets/mr-IN-CRQNXWMA-Dy3XfaaR.js","./assets/my-MM-5M5IBNSE-CwuEqJm8.js","./assets/nb-NO-T6EIAALU-FThnAU-7.js","./assets/nl-NL-IS3SIHDZ-q1kMPfYj.js","./assets/nn-NO-6E72VCQL-Do3ZIRmQ.js","./assets/oc-FR-POXYY2M6-Cs-tfB1v.js","./assets/pa-IN-N4M65BXN-BxQvuw7j.js","./assets/pl-PL-T2D74RX3-Ta1j4P61.js","./assets/pt-BR-5N22H2LF-Ch5gS4iq.js","./assets/pt-PT-UZXXM6DQ-jKzJYNpK.js","./assets/ro-RO-JPDTUUEW-CEL0juPd.js","./assets/ru-RU-B4JR7IUQ-CeWUV8Un.js","./assets/si-LK-N5RQ5JYF-CmJwvV9H.js","./assets/sk-SK-C5VTKIMK-D3o0vJcc.js","./assets/sl-SI-NN7IZMDC-4uSEFUvA.js","./assets/sv-SE-XGPEYMSR-C1vqox14.js","./assets/ta-IN-2NMHFXQM-DSSnk8Dt.js","./assets/th-TH-HPSO5L25-D2hrmNWh.js","./assets/tr-TR-DEFEU3FU-CTMkNint.js","./assets/uk-UA-QMV73CPH-Dm4JoePI.js","./assets/vi-VN-M7AON7JQ-9qkiDArX.js","./assets/zh-CN-LNUGB5OW-CNA_76Qo.js","./assets/zh-HK-E62DVLB3-HmKkS6m8.js","./assets/zh-TW-RAJ6MFWO-BWRqBIDM.js"];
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
