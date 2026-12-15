// moreganize's offline worker. It keeps the app's own files on the device and answers for them when there is no network.
// It touches only this app's own scope: dynamic endpoints and requests to other paths or origins pass by it untouched.
const VERSION = "2619754efb7d";
const FILES = ["./Moreganize-Mac-Setup.zip","./assets/Assistant-Bold-gm-uSS1B.woff2","./assets/Assistant-Medium-DrcxCXg3.woff2","./assets/Assistant-Regular-DVxZuzxb.woff2","./assets/Assistant-SemiBold-SCI4bEL9.woff2","./assets/__vite-browser-external-CovfGrot.js","./assets/abnfDiagram-VCTEODGH-eQMUiDYC.js","./assets/architecture-7GRP2DOG-BYbdm17O.js","./assets/architectureDiagram-5GKGNRK7-DDX0tbdr.js","./assets/blockDiagram-I7D4REHJ-etMxEinQ.js","./assets/c4Diagram-7LVT6UL2-NUYmQDYt.js","./assets/channel-SEniD2bv.js","./assets/chunk-2Q5K7J3B-D18lBng4.js","./assets/chunk-5VM5RSS4-BTUpvOdj.js","./assets/chunk-EIO257PC-DeLSU5wK.js","./assets/chunk-F27PBJKO-CL6VLzls.js","./assets/chunk-IMKFNOWR-qkeUUwHk.js","./assets/chunk-JWPE2WC7-AFueNQS7.js","./assets/chunk-POPQ4Y6H-BHw1ufW7.js","./assets/chunk-SHT3W25Y-DafRTT0N.js","./assets/chunk-SVP7TREG-C98-fpYo.js","./assets/chunk-TICWLB2K-Csci5Q69.js","./assets/chunk-XXDRQBXY-CP6MfRBQ.js","./assets/classDiagram-ZZMXUADV-Buo9hSUV.js","./assets/classDiagram-v2-VYDZK3BY-Buo9hSUV.js","./assets/cmu-serif-latin-500-normal-DU7t8CrI.woff2","./assets/cmu-serif-latin-500-normal-eMHRZCGx.woff","./assets/cmu-serif-latin-700-normal-CKrIBVMO.woff2","./assets/cmu-serif-latin-700-normal-lZXWPzTi.woff","./assets/core-9PGS5zlq.js","./assets/core-Bx9WQMOG.wasm","./assets/cose-bilkent-JH36ORCC-DrMyfNDy.js","./assets/cynefin-OW5HDTMX-xa1RIpRw.js","./assets/cynefinDiagram-5FMLGOSQ-Bb2w9jl8.js","./assets/cytoscape.esm-CFkBLF6F.js","./assets/d3-scale-okpWUcMn.js","./assets/dagre-BF5Q30dF.js","./assets/dagre-GXQ25YYZ-CSYwxO6U.js","./assets/diagram-S7CK7UJ4-uHDGlNOx.js","./assets/diagram-UQ7AKVKN-BmIe0D7G.js","./assets/diagram-VSXAHHWV-RlxxmJln.js","./assets/diagram-VX7I27RA-DLOvVnFN.js","./assets/diagram-Z3DM3KII-CkJy6n9Y.js","./assets/directory-open-01563666-D4xXyWb_.js","./assets/directory-open-4ed118d0-1i309Asm.js","./assets/dist-Bh5QMLcj.js","./assets/document-DyVcVgKi.js","./assets/ebnfDiagram-PWID7BFC-C8v_NNsu.js","./assets/en-B4ZKOASM-rtKkOO3S.js","./assets/erDiagram-RLTQ6QDP-CC9lWV4A.js","./assets/es-CJaUFqke.js","./assets/eventmodeling-NTZA5JFV-B2QPDVSS.js","./assets/file-open-002ab408-BHUWm0Sh.js","./assets/file-open-7c801643-DZtJT5zp.js","./assets/file-save-3189631c-CO9S4HFW.js","./assets/file-save-745eba88-Bwdfz6OZ.js","./assets/flowDiagram-HODETNUW-Bnp8YfEm.js","./assets/ganttDiagram-EL5Y4UJY-DB1DH9BP.js","./assets/gitGraph-4MIJSDKK-jHW6XhC5.js","./assets/gitGraphDiagram-WWUBYQGX-CzmWnm5f.js","./assets/image-GAAHSSAO-BLcNGU_X.js","./assets/image-blob-reduce.esm-CzMjTl9G.js","./assets/index-BY2btqOJ.css","./assets/index-DhaCcUUH.js","./assets/info-A6RAGUB7-B7GMhP3r.js","./assets/infoDiagram-27XIBGKW-BzIbRcW0.js","./assets/ishikawaDiagram-5VMMS53U-DIYQwt2y.js","./assets/jetbrains-mono-cyrillic-400-normal-BEIGL1Tu.woff2","./assets/jetbrains-mono-cyrillic-400-normal-ugxPyKxw.woff","./assets/jetbrains-mono-cyrillic-500-normal-DJqRU3vO.woff","./assets/jetbrains-mono-cyrillic-500-normal-DmUKJPL_.woff2","./assets/jetbrains-mono-greek-400-normal-B9oWc5Lo.woff","./assets/jetbrains-mono-greek-400-normal-C190GLew.woff2","./assets/jetbrains-mono-greek-500-normal-D7SFKleX.woff","./assets/jetbrains-mono-greek-500-normal-JpySY46c.woff2","./assets/jetbrains-mono-latin-400-normal-6-qcROiO.woff","./assets/jetbrains-mono-latin-400-normal-V6pRDFza.woff2","./assets/jetbrains-mono-latin-500-normal-BWZEU5yA.woff2","./assets/jetbrains-mono-latin-500-normal-CJOVTJB7.woff","./assets/jetbrains-mono-latin-ext-400-normal-Bc8Ftmh3.woff2","./assets/jetbrains-mono-latin-ext-400-normal-fXTG6kC5.woff","./assets/jetbrains-mono-latin-ext-500-normal-Cut-4mMH.woff2","./assets/jetbrains-mono-latin-ext-500-normal-ckzbgY84.woff","./assets/jetbrains-mono-vietnamese-400-normal-CqNFfHCs.woff","./assets/jetbrains-mono-vietnamese-500-normal-DNRqzVM1.woff","./assets/journeyDiagram-3NMN7TZE-CCyKnMTf.js","./assets/kaa-6HZHGXH3-DhL-eog8.js","./assets/kanban-definition-UXKFOSKX-ArjNxU9g.js","./assets/katex-BreMo9lq.js","./assets/learn.worker-DFbgG_3u.js","./assets/mermaid-parser.core-DfYb219b.js","./assets/mindmap-definition-YA3MSWOX-jBWiFvLw.js","./assets/model-CYhpTxoj.onnx","./assets/notebookPDF-D4_FzJFa.js","./assets/ort-wasm-simd-threaded-_SXXjhZY.wasm","./assets/ort-wasm-simd-threaded-xRxoZKkW.mjs","./assets/packet-AYTQ26CC-CayjGfB3.js","./assets/pdf-B6WRkujM.js","./assets/pdf.worker.min-BPK52Uye.js","./assets/pdf.worker.min-CIqJB0yW.mjs","./assets/pegDiagram-XKGWAZYB-z6KQaty6.js","./assets/percentages-BXMCSKIN-CbIsnvo7.js","./assets/pica-DNT6Zswl.js","./assets/pie-WAS4IAKB-Dsk97T4p.js","./assets/pieDiagram-E7YTZNPT-iZxxGlXe.js","./assets/quadrantDiagram-AXDQQJYC-CnTCXyhl.js","./assets/radar-RG4KPBEZ-BrkAV34v.js","./assets/railroad-74A4TZTK-nU2N-8Mb.js","./assets/railroad-abnf-HS5TGJTU-BBnU2iT8.js","./assets/railroad-ebnf-LZEXJU2U-DcS-RQGj.js","./assets/railroad-peg-WCYAUIDC-DWgviZal.js","./assets/railroadDiagram-O6MQD6OU-CFlnTR6U.js","./assets/requirementDiagram-BXWQKSXE-CfvWwCGU.js","./assets/roundRect-D01gJrlt.js","./assets/sankeyDiagram-P5KCCOFB-6-x-gAKj.js","./assets/semantic.worker-CcF7A9kL.js","./assets/sequenceDiagram-WJ2MYXX4-y7CTzeZ8.js","./assets/sizeCapture-INFHLROL-k5AOCF8Z.js","./assets/source-sans-3-cyrillic-400-normal-DjhbW-4D.woff2","./assets/source-sans-3-cyrillic-400-normal-DkNBMcYd.woff","./assets/source-sans-3-cyrillic-600-normal-BnFu5nHC.woff2","./assets/source-sans-3-cyrillic-600-normal-CloKWf-q.woff","./assets/source-sans-3-cyrillic-ext-400-normal-BqOlcezh.woff","./assets/source-sans-3-cyrillic-ext-400-normal-BwJdxs7r.woff2","./assets/source-sans-3-cyrillic-ext-600-normal-6AhwUnSr.woff2","./assets/source-sans-3-cyrillic-ext-600-normal-Cjpx_pje.woff","./assets/source-sans-3-greek-400-normal-DZReXJla.woff2","./assets/source-sans-3-greek-400-normal-DyO2Yfz5.woff","./assets/source-sans-3-greek-600-normal-B42bzTIr.woff","./assets/source-sans-3-greek-600-normal-BSO157bq.woff2","./assets/source-sans-3-greek-ext-400-normal-CN4VBqpr.woff","./assets/source-sans-3-greek-ext-400-normal-CpIwTHMM.woff2","./assets/source-sans-3-greek-ext-600-normal-CnpzyT-3.woff","./assets/source-sans-3-greek-ext-600-normal-DynePNDL.woff2","./assets/source-sans-3-latin-400-normal-DQi5PRDE.woff2","./assets/source-sans-3-latin-400-normal-RR2C27NP.woff","./assets/source-sans-3-latin-600-normal-Ck0n4g8U.woff","./assets/source-sans-3-latin-600-normal-DeckBYAU.woff2","./assets/source-sans-3-latin-ext-400-normal-D5P-Ud2J.woff","./assets/source-sans-3-latin-ext-400-normal-UNsKFIBq.woff2","./assets/source-sans-3-latin-ext-600-normal-AEyhgUpm.woff2","./assets/source-sans-3-latin-ext-600-normal-D2VZAM8_.woff","./assets/source-sans-3-vietnamese-400-normal-CwtaIDr2.woff2","./assets/source-sans-3-vietnamese-400-normal-eMQk7hmk.woff","./assets/source-sans-3-vietnamese-600-normal-B2sTNYey.woff2","./assets/source-sans-3-vietnamese-600-normal-BzH4Q14_.woff","./assets/sql-wasm-browser-Bu87Kycj.wasm","./assets/src-BB7ftHCB.js","./assets/stateDiagram-D77RDMKH-BxuINAZ7.js","./assets/stateDiagram-v2-MP3YSRHH-2v759kea.js","./assets/subset-shared.chunk-B5MQcu08.js","./assets/subset-worker.chunk-8xOyqzyZ.js","./assets/swimlanes-42K2YHIH-NyR1M6oa.js","./assets/swimlanesDiagram-VR7AAH4N-5OWaXuyL.js","./assets/timeline-definition-24CTP7MA-DXvfsFgn.js","./assets/treeView-Q6P3EWNA-BgApFyqm.js","./assets/treemap-WGGIJYW6-BgcVFKsK.js","./assets/vennDiagram-4TSXK5OY-DrnBsvOd.js","./assets/wardley-WFR3VGLG-DGqUBqwc.js","./assets/wardleyDiagram-VM6X3IG4-UnI6Oo5E.js","./assets/xychartDiagram-S5SC5T6Z-BiY7ZLQo.js","./fonts/Assistant/Assistant-Bold.woff2","./fonts/Assistant/Assistant-Medium.woff2","./fonts/Assistant/Assistant-Regular.woff2","./fonts/Assistant/Assistant-SemiBold.woff2","./fonts/Cascadia/CascadiaCode-Regular.woff2","./fonts/ComicShanns/ComicShanns-Regular-279a7b317d12eb88de06167bd672b4b4.woff2","./fonts/ComicShanns/ComicShanns-Regular-6e066e8de2ac57ea9283adb9c24d7f0c.woff2","./fonts/ComicShanns/ComicShanns-Regular-dc6a8806fa96795d7b3be5026f989a17.woff2","./fonts/ComicShanns/ComicShanns-Regular-fcb0fc02dcbee4c9846b3e2508668039.woff2","./fonts/Excalifont/Excalifont-Regular-349fac6ca4700ffec595a7150a0d1e1d.woff2","./fonts/Excalifont/Excalifont-Regular-3f2c5db56cc93c5a6873b1361d730c16.woff2","./fonts/Excalifont/Excalifont-Regular-41b173a47b57366892116a575a43e2b6.woff2","./fonts/Excalifont/Excalifont-Regular-623ccf21b21ef6b3a0d87738f77eb071.woff2","./fonts/Excalifont/Excalifont-Regular-a88b72a24fb54c9f94e3b5fdaa7481c9.woff2","./fonts/Excalifont/Excalifont-Regular-b9dcf9d2e50a1eaf42fc664b50a3fd0d.woff2","./fonts/Excalifont/Excalifont-Regular-be310b9bcd4f1a43f571c46df7809174.woff2","./fonts/Liberation/LiberationSans-Regular.woff2","./fonts/Lilita/Lilita-Regular-i7dPIFZ9Zz-WBtRtedDbYE98RXi4EwSsbg.woff2","./fonts/Lilita/Lilita-Regular-i7dPIFZ9Zz-WBtRtedDbYEF8RXi4EwQ.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTA3j6zbXWjgevT5.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTQ3j6zbXWjgeg.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTk3j6zbXWjgevT5.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTo3j6zbXWjgevT5.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTs3j6zbXWjgevT5.woff2","./fonts/Virgil/Virgil-Regular.woff2","./icon-180.png","./icon-512.png","./icon.svg","./","./manifest.webmanifest","./minilm/LICENSE","./minilm/NOTICE.txt","./minilm/ONNX-LICENSE.txt","./ocr/eng.traineddata.gz","./ocr/tesseract-core-lstm.wasm.js","./ocr/tesseract-core-relaxedsimd-lstm.wasm.js","./ocr/tesseract-core-simd-lstm.wasm.js","./ocr/worker.min.js"];
const LAZY = ["./assets/ar-SA-G6X2FPQ2-YzA5xOMx.js","./assets/az-AZ-76LH7QW2-BTm-he87.js","./assets/bg-BG-XCXSNQG7-DPjrCogJ.js","./assets/bn-BD-2XOGV67Q-BJASw2Z9.js","./assets/ca-ES-6MX7JW3Y-OOvaBXpd.js","./assets/cs-CZ-2BRQDIVT-CoqooBOz.js","./assets/da-DK-5WZEPLOC-C68uw7tB.js","./assets/de-DE-XR44H4JA-Q0SNqJJI.js","./assets/el-GR-BZB4AONW-CtHT5CHI.js","./assets/es-ES-U4NZUMDT-B8xwccG1.js","./assets/eu-ES-A7QVB2H4-DBg6_wIR.js","./assets/fa-IR-HGAKTJCU-BWTmLazn.js","./assets/fi-FI-Z5N7JZ37-Clmx9MDP.js","./assets/fr-FR-RHASNOE6-C6mXsCdt.js","./assets/gl-ES-HMX3MZ6V-CaEO4N3U.js","./assets/he-IL-6SHJWFNN-BwGYtk80.js","./assets/hi-IN-IWLTKZ5I-DeKoEr6-.js","./assets/hu-HU-A5ZG7DT2-CWeSiQsv.js","./assets/id-ID-SAP4L64H-DYHmOcin.js","./assets/it-IT-JPQ66NNP-CtvcH5gQ.js","./assets/ja-JP-DBVTYXUO-Do677Gst.js","./assets/kab-KAB-ZGHBKWFO-CZU3o1CR.js","./assets/kk-KZ-P5N5QNE5-DyaneTF8.js","./assets/km-KH-HSX4SM5Z-DBD43dQk.js","./assets/ko-KR-MTYHY66A-Cyxf1bcG.js","./assets/ku-TR-6OUDTVRD-Dud49OGB.js","./assets/lt-LT-XHIRWOB4-D5OyAD36.js","./assets/lv-LV-5QDEKY6T-DsF_Oi66.js","./assets/mr-IN-CRQNXWMA-Dm0rNm8M.js","./assets/my-MM-5M5IBNSE-DTjko9ju.js","./assets/nb-NO-T6EIAALU-BWBuuhEm.js","./assets/nl-NL-IS3SIHDZ-BawoQTnn.js","./assets/nn-NO-6E72VCQL-CgfwrNGb.js","./assets/oc-FR-POXYY2M6-DR_BzwFP.js","./assets/pa-IN-N4M65BXN-CDDdYSvb.js","./assets/pl-PL-T2D74RX3-C-2QIAQS.js","./assets/pt-BR-5N22H2LF-DxxstZ1t.js","./assets/pt-PT-UZXXM6DQ-Bw31HpJK.js","./assets/ro-RO-JPDTUUEW-BD_NqFXn.js","./assets/ru-RU-B4JR7IUQ-C9qZVyq9.js","./assets/si-LK-N5RQ5JYF-CZ-Wo8IR.js","./assets/sk-SK-C5VTKIMK-Ds2265Ku.js","./assets/sl-SI-NN7IZMDC-CyYZRzVu.js","./assets/sv-SE-XGPEYMSR-BlzbPAVg.js","./assets/ta-IN-2NMHFXQM-BfJi1Cbo.js","./assets/th-TH-HPSO5L25-BQ9v6-8A.js","./assets/tr-TR-DEFEU3FU-CtUqQTbZ.js","./assets/uk-UA-QMV73CPH-CDyQQXaz.js","./assets/vi-VN-M7AON7JQ-D-QcQ2JN.js","./assets/zh-CN-LNUGB5OW-Lfj7HQk9.js","./assets/zh-HK-E62DVLB3-CE18bbaz.js","./assets/zh-TW-RAJ6MFWO-BIfVMvKR.js"];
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
