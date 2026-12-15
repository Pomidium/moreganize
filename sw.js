// moreganize's offline worker. It keeps the app's own files on the device and answers for them when there is no network.
// It touches only this app's own scope: dynamic endpoints and requests to other paths or origins pass by it untouched.
const VERSION = "3a7cba2bf2fc";
const FILES = ["./assets/Assistant-Bold-gm-uSS1B.woff2","./assets/Assistant-Medium-DrcxCXg3.woff2","./assets/Assistant-Regular-DVxZuzxb.woff2","./assets/Assistant-SemiBold-SCI4bEL9.woff2","./assets/__vite-browser-external-COPSD-wd.js","./assets/abnfDiagram-VCTEODGH-G_AwIbbl.js","./assets/architecture-7GRP2DOG-DuG_qxyN.js","./assets/architectureDiagram-5GKGNRK7-i9MgXf51.js","./assets/blockDiagram-I7D4REHJ-CMOPcLHP.js","./assets/c4Diagram-7LVT6UL2-kziRwwDZ.js","./assets/channel-CzpJIrw7.js","./assets/chunk-2Q5K7J3B-DFZxSGRe.js","./assets/chunk-5VM5RSS4-Bvg63fVt.js","./assets/chunk-EIO257PC-s9j7e9j4.js","./assets/chunk-F27PBJKO-CQs1AEF3.js","./assets/chunk-IMKFNOWR-HDM0_OCR.js","./assets/chunk-JWPE2WC7-CZPiElRD.js","./assets/chunk-POPQ4Y6H-ClvUemTh.js","./assets/chunk-SHT3W25Y-BEdtZoDh.js","./assets/chunk-SVP7TREG--EsjS50L.js","./assets/chunk-TICWLB2K-D_AAdUGP.js","./assets/chunk-XXDRQBXY-CvVqfmM0.js","./assets/classDiagram-ZZMXUADV-D0FWeC0J.js","./assets/classDiagram-v2-VYDZK3BY-D0FWeC0J.js","./assets/cmu-serif-latin-500-normal-DU7t8CrI.woff2","./assets/cmu-serif-latin-500-normal-eMHRZCGx.woff","./assets/cmu-serif-latin-700-normal-CKrIBVMO.woff2","./assets/cmu-serif-latin-700-normal-lZXWPzTi.woff","./assets/core-BkeViKVS.js","./assets/core-Bx9WQMOG.wasm","./assets/cose-bilkent-JH36ORCC-DywObbEl.js","./assets/cynefin-OW5HDTMX-DgHvhmC_.js","./assets/cynefinDiagram-5FMLGOSQ-vvffRY19.js","./assets/cytoscape.esm-CFkBLF6F.js","./assets/d3-scale-okpWUcMn.js","./assets/dagre-GXQ25YYZ-Dre7cOzT.js","./assets/dagre-XYCS6LUk.js","./assets/diagram-S7CK7UJ4-Bpy37Qx9.js","./assets/diagram-UQ7AKVKN-DRZBV0GD.js","./assets/diagram-VSXAHHWV-DPEvaXnj.js","./assets/diagram-VX7I27RA-Cm5AKVPa.js","./assets/diagram-Z3DM3KII-DCJvA1wY.js","./assets/directory-open-01563666-D4xXyWb_.js","./assets/directory-open-4ed118d0-1i309Asm.js","./assets/dist-YySU3Fa1.js","./assets/document-4TBU8p-z.js","./assets/ebnfDiagram-PWID7BFC-DxexVs9B.js","./assets/en-B4ZKOASM-BlEz25Op.js","./assets/erDiagram-RLTQ6QDP-BoEnVTI-.js","./assets/es-wno9XMVR.js","./assets/eventmodeling-NTZA5JFV-DaxAwDQp.js","./assets/file-open-002ab408-BHUWm0Sh.js","./assets/file-open-7c801643-DZtJT5zp.js","./assets/file-save-3189631c-CO9S4HFW.js","./assets/file-save-745eba88-Bwdfz6OZ.js","./assets/flowDiagram-HODETNUW-B98wfY7C.js","./assets/ganttDiagram-EL5Y4UJY-SQb_OgXp.js","./assets/gitGraph-4MIJSDKK-Cv2JFhz5.js","./assets/gitGraphDiagram-WWUBYQGX-CaEGcPhr.js","./assets/image-GAAHSSAO-CPTgQA8S.js","./assets/image-blob-reduce.esm-CzMjTl9G.js","./assets/index-BY2btqOJ.css","./assets/index-C4V0d5Aj.js","./assets/info-A6RAGUB7-DhBVu3js.js","./assets/infoDiagram-27XIBGKW-B9K5QCs1.js","./assets/ishikawaDiagram-5VMMS53U-BAee5_YM.js","./assets/jetbrains-mono-cyrillic-400-normal-BEIGL1Tu.woff2","./assets/jetbrains-mono-cyrillic-400-normal-ugxPyKxw.woff","./assets/jetbrains-mono-cyrillic-500-normal-DJqRU3vO.woff","./assets/jetbrains-mono-cyrillic-500-normal-DmUKJPL_.woff2","./assets/jetbrains-mono-greek-400-normal-B9oWc5Lo.woff","./assets/jetbrains-mono-greek-400-normal-C190GLew.woff2","./assets/jetbrains-mono-greek-500-normal-D7SFKleX.woff","./assets/jetbrains-mono-greek-500-normal-JpySY46c.woff2","./assets/jetbrains-mono-latin-400-normal-6-qcROiO.woff","./assets/jetbrains-mono-latin-400-normal-V6pRDFza.woff2","./assets/jetbrains-mono-latin-500-normal-BWZEU5yA.woff2","./assets/jetbrains-mono-latin-500-normal-CJOVTJB7.woff","./assets/jetbrains-mono-latin-ext-400-normal-Bc8Ftmh3.woff2","./assets/jetbrains-mono-latin-ext-400-normal-fXTG6kC5.woff","./assets/jetbrains-mono-latin-ext-500-normal-Cut-4mMH.woff2","./assets/jetbrains-mono-latin-ext-500-normal-ckzbgY84.woff","./assets/jetbrains-mono-vietnamese-400-normal-CqNFfHCs.woff","./assets/jetbrains-mono-vietnamese-500-normal-DNRqzVM1.woff","./assets/journeyDiagram-3NMN7TZE-CTQFhHEW.js","./assets/kaa-6HZHGXH3-EWTj5nlO.js","./assets/kanban-definition-UXKFOSKX-DGaiVArs.js","./assets/katex-BreMo9lq.js","./assets/learn.worker-DFbgG_3u.js","./assets/mermaid-parser.core-l1EfTj21.js","./assets/mindmap-definition-YA3MSWOX-BMtebI_Q.js","./assets/model-CYhpTxoj.onnx","./assets/notebookPDF-CJqgu7_B.js","./assets/ort-wasm-simd-threaded-_SXXjhZY.wasm","./assets/ort-wasm-simd-threaded-xRxoZKkW.mjs","./assets/packet-AYTQ26CC-BWIvEjaO.js","./assets/pdf-B6WRkujM.js","./assets/pdf.worker.min-BPK52Uye.js","./assets/pdf.worker.min-CIqJB0yW.mjs","./assets/pegDiagram-XKGWAZYB-CuQyNEZU.js","./assets/percentages-BXMCSKIN-DKb9-GbQ.js","./assets/pica-BgD93jJw.js","./assets/pie-WAS4IAKB-BsHpqMbj.js","./assets/pieDiagram-E7YTZNPT-B18VkQ8K.js","./assets/quadrantDiagram-AXDQQJYC-CfdmwlkD.js","./assets/radar-RG4KPBEZ-B2j-p4Tw.js","./assets/railroad-74A4TZTK-DGYmorrf.js","./assets/railroad-abnf-HS5TGJTU-DXyMfM66.js","./assets/railroad-ebnf-LZEXJU2U-BNpf2BFl.js","./assets/railroad-peg-WCYAUIDC-DNwlHFaT.js","./assets/railroadDiagram-O6MQD6OU-BVWPaNBr.js","./assets/requirementDiagram-BXWQKSXE-DHr8e8cL.js","./assets/roundRect-D01gJrlt.js","./assets/sankeyDiagram-P5KCCOFB-Cwdqc_7W.js","./assets/semantic.worker-CcF7A9kL.js","./assets/sequenceDiagram-WJ2MYXX4-BNg6nmxR.js","./assets/sizeCapture-INFHLROL-BPXNQDP3.js","./assets/source-sans-3-cyrillic-400-normal-DjhbW-4D.woff2","./assets/source-sans-3-cyrillic-400-normal-DkNBMcYd.woff","./assets/source-sans-3-cyrillic-600-normal-BnFu5nHC.woff2","./assets/source-sans-3-cyrillic-600-normal-CloKWf-q.woff","./assets/source-sans-3-cyrillic-ext-400-normal-BqOlcezh.woff","./assets/source-sans-3-cyrillic-ext-400-normal-BwJdxs7r.woff2","./assets/source-sans-3-cyrillic-ext-600-normal-6AhwUnSr.woff2","./assets/source-sans-3-cyrillic-ext-600-normal-Cjpx_pje.woff","./assets/source-sans-3-greek-400-normal-DZReXJla.woff2","./assets/source-sans-3-greek-400-normal-DyO2Yfz5.woff","./assets/source-sans-3-greek-600-normal-B42bzTIr.woff","./assets/source-sans-3-greek-600-normal-BSO157bq.woff2","./assets/source-sans-3-greek-ext-400-normal-CN4VBqpr.woff","./assets/source-sans-3-greek-ext-400-normal-CpIwTHMM.woff2","./assets/source-sans-3-greek-ext-600-normal-CnpzyT-3.woff","./assets/source-sans-3-greek-ext-600-normal-DynePNDL.woff2","./assets/source-sans-3-latin-400-normal-DQi5PRDE.woff2","./assets/source-sans-3-latin-400-normal-RR2C27NP.woff","./assets/source-sans-3-latin-600-normal-Ck0n4g8U.woff","./assets/source-sans-3-latin-600-normal-DeckBYAU.woff2","./assets/source-sans-3-latin-ext-400-normal-D5P-Ud2J.woff","./assets/source-sans-3-latin-ext-400-normal-UNsKFIBq.woff2","./assets/source-sans-3-latin-ext-600-normal-AEyhgUpm.woff2","./assets/source-sans-3-latin-ext-600-normal-D2VZAM8_.woff","./assets/source-sans-3-vietnamese-400-normal-CwtaIDr2.woff2","./assets/source-sans-3-vietnamese-400-normal-eMQk7hmk.woff","./assets/source-sans-3-vietnamese-600-normal-B2sTNYey.woff2","./assets/source-sans-3-vietnamese-600-normal-BzH4Q14_.woff","./assets/sql-wasm-browser-Bu87Kycj.wasm","./assets/src-HjuFD-V1.js","./assets/stateDiagram-D77RDMKH-D26WKMmA.js","./assets/stateDiagram-v2-MP3YSRHH-TiFbNyPZ.js","./assets/subset-shared.chunk-e_QhdIuS.js","./assets/subset-worker.chunk-BGDMsMgh.js","./assets/swimlanes-42K2YHIH-C7v_RVZj.js","./assets/swimlanesDiagram-VR7AAH4N-CLPvsOYQ.js","./assets/timeline-definition-24CTP7MA-BZosjL5k.js","./assets/treeView-Q6P3EWNA-DBcZ61nA.js","./assets/treemap-WGGIJYW6-DwOLfTZ6.js","./assets/vennDiagram-4TSXK5OY-CD4bnkU6.js","./assets/wardley-WFR3VGLG-CaXTHzq_.js","./assets/wardleyDiagram-VM6X3IG4-BQSaMbtF.js","./assets/xychartDiagram-S5SC5T6Z-BrPCONAP.js","./fonts/Assistant/Assistant-Bold.woff2","./fonts/Assistant/Assistant-Medium.woff2","./fonts/Assistant/Assistant-Regular.woff2","./fonts/Assistant/Assistant-SemiBold.woff2","./fonts/Cascadia/CascadiaCode-Regular.woff2","./fonts/ComicShanns/ComicShanns-Regular-279a7b317d12eb88de06167bd672b4b4.woff2","./fonts/ComicShanns/ComicShanns-Regular-6e066e8de2ac57ea9283adb9c24d7f0c.woff2","./fonts/ComicShanns/ComicShanns-Regular-dc6a8806fa96795d7b3be5026f989a17.woff2","./fonts/ComicShanns/ComicShanns-Regular-fcb0fc02dcbee4c9846b3e2508668039.woff2","./fonts/Excalifont/Excalifont-Regular-349fac6ca4700ffec595a7150a0d1e1d.woff2","./fonts/Excalifont/Excalifont-Regular-3f2c5db56cc93c5a6873b1361d730c16.woff2","./fonts/Excalifont/Excalifont-Regular-41b173a47b57366892116a575a43e2b6.woff2","./fonts/Excalifont/Excalifont-Regular-623ccf21b21ef6b3a0d87738f77eb071.woff2","./fonts/Excalifont/Excalifont-Regular-a88b72a24fb54c9f94e3b5fdaa7481c9.woff2","./fonts/Excalifont/Excalifont-Regular-b9dcf9d2e50a1eaf42fc664b50a3fd0d.woff2","./fonts/Excalifont/Excalifont-Regular-be310b9bcd4f1a43f571c46df7809174.woff2","./fonts/Liberation/LiberationSans-Regular.woff2","./fonts/Lilita/Lilita-Regular-i7dPIFZ9Zz-WBtRtedDbYE98RXi4EwSsbg.woff2","./fonts/Lilita/Lilita-Regular-i7dPIFZ9Zz-WBtRtedDbYEF8RXi4EwQ.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTA3j6zbXWjgevT5.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTQ3j6zbXWjgeg.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTk3j6zbXWjgevT5.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTo3j6zbXWjgevT5.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTs3j6zbXWjgevT5.woff2","./fonts/Virgil/Virgil-Regular.woff2","./icon-180.png","./icon-512.png","./icon.svg","./","./manifest.webmanifest","./minilm/LICENSE","./minilm/NOTICE.txt","./minilm/ONNX-LICENSE.txt","./ocr/eng.traineddata.gz","./ocr/tesseract-core-lstm.wasm.js","./ocr/tesseract-core-relaxedsimd-lstm.wasm.js","./ocr/tesseract-core-simd-lstm.wasm.js","./ocr/worker.min.js"];
const LAZY = ["./assets/ar-SA-G6X2FPQ2-DAvlbvJ6.js","./assets/az-AZ-76LH7QW2-DiEVkr0l.js","./assets/bg-BG-XCXSNQG7-BuinJZ3y.js","./assets/bn-BD-2XOGV67Q-iRLG5WvN.js","./assets/ca-ES-6MX7JW3Y-DsHjI6oE.js","./assets/cs-CZ-2BRQDIVT-9mett0NS.js","./assets/da-DK-5WZEPLOC-Cuy315xm.js","./assets/de-DE-XR44H4JA-Cn5KXRcC.js","./assets/el-GR-BZB4AONW-Cost7vAG.js","./assets/es-ES-U4NZUMDT-CzKtlY72.js","./assets/eu-ES-A7QVB2H4-BQRspps2.js","./assets/fa-IR-HGAKTJCU-D12gvoMk.js","./assets/fi-FI-Z5N7JZ37-63IT9ymQ.js","./assets/fr-FR-RHASNOE6-D9oLkxA7.js","./assets/gl-ES-HMX3MZ6V-BJKNEEwC.js","./assets/he-IL-6SHJWFNN-Ck_-eBf5.js","./assets/hi-IN-IWLTKZ5I-BHOOUSGK.js","./assets/hu-HU-A5ZG7DT2-L1JJwN-F.js","./assets/id-ID-SAP4L64H-B_YbKbNc.js","./assets/it-IT-JPQ66NNP-CZ5eRS1C.js","./assets/ja-JP-DBVTYXUO-yDVKcygb.js","./assets/kab-KAB-ZGHBKWFO-Cjpvzu4q.js","./assets/kk-KZ-P5N5QNE5-vdEElmV4.js","./assets/km-KH-HSX4SM5Z-C9T-r5fs.js","./assets/ko-KR-MTYHY66A-BI3d2jys.js","./assets/ku-TR-6OUDTVRD-CHqpBm_A.js","./assets/lt-LT-XHIRWOB4-CkE_DqqS.js","./assets/lv-LV-5QDEKY6T-DlFjvxBN.js","./assets/mr-IN-CRQNXWMA-0ebZpPI7.js","./assets/my-MM-5M5IBNSE-BX-K4knf.js","./assets/nb-NO-T6EIAALU-CR8ybeG-.js","./assets/nl-NL-IS3SIHDZ-zWfalBhO.js","./assets/nn-NO-6E72VCQL-mkXYD2yC.js","./assets/oc-FR-POXYY2M6-C_Upq0pe.js","./assets/pa-IN-N4M65BXN-D50vraYe.js","./assets/pl-PL-T2D74RX3-CjdibmWq.js","./assets/pt-BR-5N22H2LF-ClFOx5ck.js","./assets/pt-PT-UZXXM6DQ-NUlgoRI1.js","./assets/ro-RO-JPDTUUEW-DhPMZIa7.js","./assets/ru-RU-B4JR7IUQ-Fseyu5Zj.js","./assets/si-LK-N5RQ5JYF-SVrNIDkv.js","./assets/sk-SK-C5VTKIMK-CQWwb8HF.js","./assets/sl-SI-NN7IZMDC-CNI3DK7w.js","./assets/sv-SE-XGPEYMSR-hKo3FgCl.js","./assets/ta-IN-2NMHFXQM-k3D1xLAv.js","./assets/th-TH-HPSO5L25-Dk5DpKoM.js","./assets/tr-TR-DEFEU3FU-Bdi24ntx.js","./assets/uk-UA-QMV73CPH-fCHI94U_.js","./assets/vi-VN-M7AON7JQ-ud8ih6tL.js","./assets/zh-CN-LNUGB5OW-g2sjoQ8Q.js","./assets/zh-HK-E62DVLB3-hyUVrAok.js","./assets/zh-TW-RAJ6MFWO-CjdiKiZX.js"];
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
