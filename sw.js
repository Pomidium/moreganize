// moreganize's offline worker. It keeps the app's own files on the device and answers for them when there is no network.
// It touches only this app's own scope: dynamic endpoints and requests to other paths or origins pass by it untouched.
const VERSION = "164ac689e516";
const FILES = ["./Moreganize-Mac-Setup.zip","./assets/Assistant-Bold-gm-uSS1B.woff2","./assets/Assistant-Medium-DrcxCXg3.woff2","./assets/Assistant-Regular-DVxZuzxb.woff2","./assets/Assistant-SemiBold-SCI4bEL9.woff2","./assets/__vite-browser-external-BaZRjtMO.js","./assets/abnfDiagram-VCTEODGH-CJh_FAkN.js","./assets/architecture-7GRP2DOG-SY2McTMG.js","./assets/architectureDiagram-5GKGNRK7-BtJZPm0m.js","./assets/blockDiagram-I7D4REHJ-DPlup5Ir.js","./assets/c4Diagram-7LVT6UL2-CCWWJvTj.js","./assets/channel-VTyuWGit.js","./assets/chunk-2Q5K7J3B-_-LEqbaG.js","./assets/chunk-5VM5RSS4-DnpAMuOU.js","./assets/chunk-EIO257PC-BTUk1ZlC.js","./assets/chunk-F27PBJKO-DYkr7qvH.js","./assets/chunk-IMKFNOWR-BTkEPAqh.js","./assets/chunk-JWPE2WC7-rXW183Zh.js","./assets/chunk-POPQ4Y6H-eeEVg3iX.js","./assets/chunk-SHT3W25Y-C7eOK5LM.js","./assets/chunk-SVP7TREG-DCICLYPf.js","./assets/chunk-TICWLB2K-BYAl0MdO.js","./assets/chunk-XXDRQBXY-CBEpNEof.js","./assets/classDiagram-ZZMXUADV-B2LErje1.js","./assets/classDiagram-v2-VYDZK3BY-B2LErje1.js","./assets/cmu-serif-latin-500-normal-DU7t8CrI.woff2","./assets/cmu-serif-latin-500-normal-eMHRZCGx.woff","./assets/cmu-serif-latin-700-normal-CKrIBVMO.woff2","./assets/cmu-serif-latin-700-normal-lZXWPzTi.woff","./assets/core-Bx9WQMOG.wasm","./assets/core-CgVTXobC.js","./assets/cose-bilkent-JH36ORCC-BwByMgQc.js","./assets/cynefin-OW5HDTMX-Bi7b3DJ1.js","./assets/cynefinDiagram-5FMLGOSQ-g_51VRce.js","./assets/cytoscape.esm-CFkBLF6F.js","./assets/d3-scale-okpWUcMn.js","./assets/dagre-C9W08zLz.js","./assets/dagre-GXQ25YYZ-DjOtFe1B.js","./assets/diagram-S7CK7UJ4-CZ5emmQJ.js","./assets/diagram-UQ7AKVKN-CrzdvNDm.js","./assets/diagram-VSXAHHWV-CGIP5rN4.js","./assets/diagram-VX7I27RA-CkxMGPVx.js","./assets/diagram-Z3DM3KII-DP2zapbL.js","./assets/directory-open-01563666-D4xXyWb_.js","./assets/directory-open-4ed118d0-1i309Asm.js","./assets/dist-C7FPZKKj.js","./assets/document-BIeH2s3V.js","./assets/ebnfDiagram-PWID7BFC-BeXn2vWZ.js","./assets/en-B4ZKOASM-Bd1UuL8U.js","./assets/erDiagram-RLTQ6QDP-j0ROjzu6.js","./assets/es-BDohFU6D.js","./assets/eventmodeling-NTZA5JFV-DfkA21l9.js","./assets/file-open-002ab408-BHUWm0Sh.js","./assets/file-open-7c801643-DZtJT5zp.js","./assets/file-save-3189631c-CO9S4HFW.js","./assets/file-save-745eba88-Bwdfz6OZ.js","./assets/flowDiagram-HODETNUW-BRoivt4P.js","./assets/ganttDiagram-EL5Y4UJY-68DbV1U6.js","./assets/gitGraph-4MIJSDKK-BS5pztl_.js","./assets/gitGraphDiagram-WWUBYQGX-DSadtDad.js","./assets/image-GAAHSSAO-B3hz7VqS.js","./assets/image-blob-reduce.esm-CzMjTl9G.js","./assets/index-BUSB4tKO.css","./assets/index-DKSCGY9s.js","./assets/info-A6RAGUB7-D9LSe13O.js","./assets/infoDiagram-27XIBGKW-CqVtSUw6.js","./assets/ishikawaDiagram-5VMMS53U-Bzqkurnz.js","./assets/jetbrains-mono-cyrillic-400-normal-BEIGL1Tu.woff2","./assets/jetbrains-mono-cyrillic-400-normal-ugxPyKxw.woff","./assets/jetbrains-mono-cyrillic-500-normal-DJqRU3vO.woff","./assets/jetbrains-mono-cyrillic-500-normal-DmUKJPL_.woff2","./assets/jetbrains-mono-greek-400-normal-B9oWc5Lo.woff","./assets/jetbrains-mono-greek-400-normal-C190GLew.woff2","./assets/jetbrains-mono-greek-500-normal-D7SFKleX.woff","./assets/jetbrains-mono-greek-500-normal-JpySY46c.woff2","./assets/jetbrains-mono-latin-400-normal-6-qcROiO.woff","./assets/jetbrains-mono-latin-400-normal-V6pRDFza.woff2","./assets/jetbrains-mono-latin-500-normal-BWZEU5yA.woff2","./assets/jetbrains-mono-latin-500-normal-CJOVTJB7.woff","./assets/jetbrains-mono-latin-ext-400-normal-Bc8Ftmh3.woff2","./assets/jetbrains-mono-latin-ext-400-normal-fXTG6kC5.woff","./assets/jetbrains-mono-latin-ext-500-normal-Cut-4mMH.woff2","./assets/jetbrains-mono-latin-ext-500-normal-ckzbgY84.woff","./assets/jetbrains-mono-vietnamese-400-normal-CqNFfHCs.woff","./assets/jetbrains-mono-vietnamese-500-normal-DNRqzVM1.woff","./assets/journeyDiagram-3NMN7TZE-CVJ_By29.js","./assets/kaa-6HZHGXH3-CxQ6D0Gs.js","./assets/kanban-definition-UXKFOSKX-DaDzrBZH.js","./assets/katex-BreMo9lq.js","./assets/learn.worker-DFbgG_3u.js","./assets/mermaid-parser.core-BYRJAG4v.js","./assets/mindmap-definition-YA3MSWOX-BlF6AKTH.js","./assets/model-CYhpTxoj.onnx","./assets/notebookPDF-BvhrAzCG.js","./assets/ort-wasm-simd-threaded-_SXXjhZY.wasm","./assets/ort-wasm-simd-threaded-xRxoZKkW.mjs","./assets/packet-AYTQ26CC-G78WMYkj.js","./assets/pdf-B6WRkujM.js","./assets/pdf.worker.min-BPK52Uye.js","./assets/pdf.worker.min-CIqJB0yW.mjs","./assets/pegDiagram-XKGWAZYB-BbwOXMLu.js","./assets/percentages-BXMCSKIN-Co9iItRQ.js","./assets/pica-CGvfV4I3.js","./assets/pie-WAS4IAKB-vJdgTg1B.js","./assets/pieDiagram-E7YTZNPT-CuriagKW.js","./assets/quadrantDiagram-AXDQQJYC-CRf-GZ00.js","./assets/radar-RG4KPBEZ-BCq0NA4B.js","./assets/railroad-74A4TZTK-B5rXZjzB.js","./assets/railroad-abnf-HS5TGJTU-DdlSItub.js","./assets/railroad-ebnf-LZEXJU2U-1II04Cld.js","./assets/railroad-peg-WCYAUIDC-CIU_derp.js","./assets/railroadDiagram-O6MQD6OU-BHDgLfK9.js","./assets/requirementDiagram-BXWQKSXE-DDESq1e0.js","./assets/roundRect-D01gJrlt.js","./assets/sankeyDiagram-P5KCCOFB-CVSBotlG.js","./assets/semantic.worker-CcF7A9kL.js","./assets/sequenceDiagram-WJ2MYXX4-CWClwgpB.js","./assets/sizeCapture-INFHLROL-CaTf-qHy.js","./assets/source-sans-3-cyrillic-400-normal-DjhbW-4D.woff2","./assets/source-sans-3-cyrillic-400-normal-DkNBMcYd.woff","./assets/source-sans-3-cyrillic-600-normal-BnFu5nHC.woff2","./assets/source-sans-3-cyrillic-600-normal-CloKWf-q.woff","./assets/source-sans-3-cyrillic-ext-400-normal-BqOlcezh.woff","./assets/source-sans-3-cyrillic-ext-400-normal-BwJdxs7r.woff2","./assets/source-sans-3-cyrillic-ext-600-normal-6AhwUnSr.woff2","./assets/source-sans-3-cyrillic-ext-600-normal-Cjpx_pje.woff","./assets/source-sans-3-greek-400-normal-DZReXJla.woff2","./assets/source-sans-3-greek-400-normal-DyO2Yfz5.woff","./assets/source-sans-3-greek-600-normal-B42bzTIr.woff","./assets/source-sans-3-greek-600-normal-BSO157bq.woff2","./assets/source-sans-3-greek-ext-400-normal-CN4VBqpr.woff","./assets/source-sans-3-greek-ext-400-normal-CpIwTHMM.woff2","./assets/source-sans-3-greek-ext-600-normal-CnpzyT-3.woff","./assets/source-sans-3-greek-ext-600-normal-DynePNDL.woff2","./assets/source-sans-3-latin-400-normal-DQi5PRDE.woff2","./assets/source-sans-3-latin-400-normal-RR2C27NP.woff","./assets/source-sans-3-latin-600-normal-Ck0n4g8U.woff","./assets/source-sans-3-latin-600-normal-DeckBYAU.woff2","./assets/source-sans-3-latin-ext-400-normal-D5P-Ud2J.woff","./assets/source-sans-3-latin-ext-400-normal-UNsKFIBq.woff2","./assets/source-sans-3-latin-ext-600-normal-AEyhgUpm.woff2","./assets/source-sans-3-latin-ext-600-normal-D2VZAM8_.woff","./assets/source-sans-3-vietnamese-400-normal-CwtaIDr2.woff2","./assets/source-sans-3-vietnamese-400-normal-eMQk7hmk.woff","./assets/source-sans-3-vietnamese-600-normal-B2sTNYey.woff2","./assets/source-sans-3-vietnamese-600-normal-BzH4Q14_.woff","./assets/sql-wasm-browser-Bu87Kycj.wasm","./assets/src-DxG6Svf9.js","./assets/stateDiagram-D77RDMKH-Bfd2pExS.js","./assets/stateDiagram-v2-MP3YSRHH-CSaU7-9P.js","./assets/subset-shared.chunk-BAQF9R0m.js","./assets/subset-worker.chunk-CsugXmO0.js","./assets/swimlanes-42K2YHIH-GwDzATuE.js","./assets/swimlanesDiagram-VR7AAH4N-bI9RpR7X.js","./assets/timeline-definition-24CTP7MA-DirEi1Gr.js","./assets/treeView-Q6P3EWNA-pHxr4M7R.js","./assets/treemap-WGGIJYW6-jiAM6-JA.js","./assets/vennDiagram-4TSXK5OY-CyE_BT65.js","./assets/wardley-WFR3VGLG-DrcrpyVD.js","./assets/wardleyDiagram-VM6X3IG4-BPvR-g4L.js","./assets/xychartDiagram-S5SC5T6Z-VruM-AqI.js","./fonts/Assistant/Assistant-Bold.woff2","./fonts/Assistant/Assistant-Medium.woff2","./fonts/Assistant/Assistant-Regular.woff2","./fonts/Assistant/Assistant-SemiBold.woff2","./fonts/Cascadia/CascadiaCode-Regular.woff2","./fonts/ComicShanns/ComicShanns-Regular-279a7b317d12eb88de06167bd672b4b4.woff2","./fonts/ComicShanns/ComicShanns-Regular-6e066e8de2ac57ea9283adb9c24d7f0c.woff2","./fonts/ComicShanns/ComicShanns-Regular-dc6a8806fa96795d7b3be5026f989a17.woff2","./fonts/ComicShanns/ComicShanns-Regular-fcb0fc02dcbee4c9846b3e2508668039.woff2","./fonts/Excalifont/Excalifont-Regular-349fac6ca4700ffec595a7150a0d1e1d.woff2","./fonts/Excalifont/Excalifont-Regular-3f2c5db56cc93c5a6873b1361d730c16.woff2","./fonts/Excalifont/Excalifont-Regular-41b173a47b57366892116a575a43e2b6.woff2","./fonts/Excalifont/Excalifont-Regular-623ccf21b21ef6b3a0d87738f77eb071.woff2","./fonts/Excalifont/Excalifont-Regular-a88b72a24fb54c9f94e3b5fdaa7481c9.woff2","./fonts/Excalifont/Excalifont-Regular-b9dcf9d2e50a1eaf42fc664b50a3fd0d.woff2","./fonts/Excalifont/Excalifont-Regular-be310b9bcd4f1a43f571c46df7809174.woff2","./fonts/Liberation/LiberationSans-Regular.woff2","./fonts/Lilita/Lilita-Regular-i7dPIFZ9Zz-WBtRtedDbYE98RXi4EwSsbg.woff2","./fonts/Lilita/Lilita-Regular-i7dPIFZ9Zz-WBtRtedDbYEF8RXi4EwQ.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTA3j6zbXWjgevT5.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTQ3j6zbXWjgeg.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTk3j6zbXWjgevT5.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTo3j6zbXWjgevT5.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTs3j6zbXWjgevT5.woff2","./fonts/Virgil/Virgil-Regular.woff2","./icon-180.png","./icon-512.png","./icon.svg","./","./manifest.webmanifest","./minilm/LICENSE","./minilm/NOTICE.txt","./minilm/ONNX-LICENSE.txt","./ocr/eng.traineddata.gz","./ocr/tesseract-core-lstm.wasm.js","./ocr/tesseract-core-relaxedsimd-lstm.wasm.js","./ocr/tesseract-core-simd-lstm.wasm.js","./ocr/worker.min.js"];
const LAZY = ["./assets/ar-SA-G6X2FPQ2-B7ykBnij.js","./assets/az-AZ-76LH7QW2-FAu1sFDm.js","./assets/bg-BG-XCXSNQG7-CyrJI9W1.js","./assets/bn-BD-2XOGV67Q-Dzr9jyd2.js","./assets/ca-ES-6MX7JW3Y-Baj9CFJd.js","./assets/cs-CZ-2BRQDIVT-BWhRWw7K.js","./assets/da-DK-5WZEPLOC-dZv-NAye.js","./assets/de-DE-XR44H4JA-3ASJbotG.js","./assets/el-GR-BZB4AONW-BdJ1D_gq.js","./assets/es-ES-U4NZUMDT-D22Yof6U.js","./assets/eu-ES-A7QVB2H4-sHx5x3fH.js","./assets/fa-IR-HGAKTJCU-D1IV3Fg3.js","./assets/fi-FI-Z5N7JZ37-BNMW43lJ.js","./assets/fr-FR-RHASNOE6-T__S0y6G.js","./assets/gl-ES-HMX3MZ6V-BcllNWA3.js","./assets/he-IL-6SHJWFNN-9FdBfmBG.js","./assets/hi-IN-IWLTKZ5I-C7FIEUJC.js","./assets/hu-HU-A5ZG7DT2-jND7RZu0.js","./assets/id-ID-SAP4L64H-YA2HyzBy.js","./assets/it-IT-JPQ66NNP-BBWt2lrV.js","./assets/ja-JP-DBVTYXUO-DMdEDfvb.js","./assets/kab-KAB-ZGHBKWFO-B2ZtPp8U.js","./assets/kk-KZ-P5N5QNE5-96PyrOKo.js","./assets/km-KH-HSX4SM5Z-CXwdhL-4.js","./assets/ko-KR-MTYHY66A-D5nWLO7N.js","./assets/ku-TR-6OUDTVRD-AavXoWVs.js","./assets/lt-LT-XHIRWOB4-DUTmGMkI.js","./assets/lv-LV-5QDEKY6T-BQgP-dOH.js","./assets/mr-IN-CRQNXWMA-C9zUg7mz.js","./assets/my-MM-5M5IBNSE-B8dbW3nd.js","./assets/nb-NO-T6EIAALU-CRozfjY-.js","./assets/nl-NL-IS3SIHDZ-CIQLVtFB.js","./assets/nn-NO-6E72VCQL-DqHB5fYI.js","./assets/oc-FR-POXYY2M6-B5XfNYIP.js","./assets/pa-IN-N4M65BXN-ByHpWIKj.js","./assets/pl-PL-T2D74RX3-CFvlBKvg.js","./assets/pt-BR-5N22H2LF-CaoRoT6h.js","./assets/pt-PT-UZXXM6DQ-BWxxIiwF.js","./assets/ro-RO-JPDTUUEW-CUbQUuBX.js","./assets/ru-RU-B4JR7IUQ-D3hS_pdw.js","./assets/si-LK-N5RQ5JYF-BZgF59bO.js","./assets/sk-SK-C5VTKIMK-BxuF3sX-.js","./assets/sl-SI-NN7IZMDC-DEA6AB30.js","./assets/sv-SE-XGPEYMSR-DMsZxa-V.js","./assets/ta-IN-2NMHFXQM-LZ-HoZ7S.js","./assets/th-TH-HPSO5L25-CYEUdZq7.js","./assets/tr-TR-DEFEU3FU-Bid_ADgp.js","./assets/uk-UA-QMV73CPH-C--YwbFT.js","./assets/vi-VN-M7AON7JQ-U_uvSqAl.js","./assets/zh-CN-LNUGB5OW-BS6YWk3k.js","./assets/zh-HK-E62DVLB3-CUigznYD.js","./assets/zh-TW-RAJ6MFWO-B75J3bjw.js"];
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
    // Wait for open tabs to close before retiring their cached chunks.
  })().catch(async (error) => { await caches.delete(CACHE); throw error; }));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name === CACHE) continue;
      const legacy = /^moreganize-[a-f0-9]{12}$/.test(name);
      if (name.startsWith(PREFIX) || (legacy && await (await caches.open(name)).match(self.registration.scope))) await caches.delete(name);
    }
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
  if (!known.has(clean)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const kept = await cache.match(clean);
    if (kept) return kept;
    const r = await fetch(req);
    if (validAsset(r, clean === scope) && !isNoStore(r)) await cache.put(clean, r.clone()).catch(()=>{});
    return r;
  })());
});
