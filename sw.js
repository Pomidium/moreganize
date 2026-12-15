// moreganize's offline worker. It keeps the app's own files on the device and answers for them when there is no network.
// It touches only this app's own scope: dynamic endpoints and requests to other paths or origins pass by it untouched.
const VERSION = "8c6550cb37de";
const FILES = ["./Moreganize-Mac-Setup.zip","./assets/Assistant-Bold-gm-uSS1B.woff2","./assets/Assistant-Medium-DrcxCXg3.woff2","./assets/Assistant-Regular-DVxZuzxb.woff2","./assets/Assistant-SemiBold-SCI4bEL9.woff2","./assets/__vite-browser-external-RDrptCNO.js","./assets/abnfDiagram-VCTEODGH-BHVCV_3t.js","./assets/architecture-7GRP2DOG-sFmtZh4X.js","./assets/architectureDiagram-5GKGNRK7-qyLjlaI4.js","./assets/blockDiagram-I7D4REHJ-Gn3vCTk5.js","./assets/c4Diagram-7LVT6UL2-Cz4r6zGA.js","./assets/channel-C6JuIp_o.js","./assets/chunk-2Q5K7J3B-D0W9HpAz.js","./assets/chunk-5VM5RSS4-ARlvQPXK.js","./assets/chunk-EIO257PC-DAC84F5P.js","./assets/chunk-F27PBJKO-BmsHTscz.js","./assets/chunk-IMKFNOWR-CP1fL3ib.js","./assets/chunk-JWPE2WC7-CG6zKmzf.js","./assets/chunk-POPQ4Y6H-B1ix1G79.js","./assets/chunk-SHT3W25Y-B5KZ3vE2.js","./assets/chunk-SVP7TREG-BBVcyQwZ.js","./assets/chunk-TICWLB2K-CPKTMICy.js","./assets/chunk-XXDRQBXY-DzmOIuES.js","./assets/classDiagram-ZZMXUADV-B-8da2iF.js","./assets/classDiagram-v2-VYDZK3BY-B-8da2iF.js","./assets/cmu-serif-latin-500-normal-DU7t8CrI.woff2","./assets/cmu-serif-latin-500-normal-eMHRZCGx.woff","./assets/cmu-serif-latin-700-normal-CKrIBVMO.woff2","./assets/cmu-serif-latin-700-normal-lZXWPzTi.woff","./assets/core-Bx9WQMOG.wasm","./assets/core-pK5wXMTY.js","./assets/cose-bilkent-JH36ORCC-BUvC3jn8.js","./assets/cynefin-OW5HDTMX-CTCT3MNk.js","./assets/cynefinDiagram-5FMLGOSQ-CWvVWHL0.js","./assets/cytoscape.esm-CFkBLF6F.js","./assets/d3-scale-okpWUcMn.js","./assets/dagre-DjNTOkjn.js","./assets/dagre-GXQ25YYZ-B1UNs3A5.js","./assets/diagram-S7CK7UJ4-HcVzU1PK.js","./assets/diagram-UQ7AKVKN-CT3bRhl6.js","./assets/diagram-VSXAHHWV-DLfWs9Yn.js","./assets/diagram-VX7I27RA-Dqott7Md.js","./assets/diagram-Z3DM3KII-D8ClrbZu.js","./assets/directory-open-01563666-D4xXyWb_.js","./assets/directory-open-4ed118d0-1i309Asm.js","./assets/dist-CnELfMGu.js","./assets/document-16uMQ-Y5.js","./assets/ebnfDiagram-PWID7BFC-B5_zaL6n.js","./assets/en-B4ZKOASM-Cr-ak8qb.js","./assets/erDiagram-RLTQ6QDP-CjO1Dnrc.js","./assets/es-BgL8RbnB.js","./assets/eventmodeling-NTZA5JFV-ClpQQo9H.js","./assets/file-open-002ab408-BHUWm0Sh.js","./assets/file-open-7c801643-DZtJT5zp.js","./assets/file-save-3189631c-CO9S4HFW.js","./assets/file-save-745eba88-Bwdfz6OZ.js","./assets/flowDiagram-HODETNUW-CcY_OdTl.js","./assets/ganttDiagram-EL5Y4UJY-CIWVUqT0.js","./assets/gitGraph-4MIJSDKK-DcyE-hOy.js","./assets/gitGraphDiagram-WWUBYQGX-C4driqCO.js","./assets/image-GAAHSSAO-D2F_wykM.js","./assets/image-blob-reduce.esm-CzMjTl9G.js","./assets/index-BUSB4tKO.css","./assets/index-Bmk-K_6z.js","./assets/info-A6RAGUB7-zgQrKs_-.js","./assets/infoDiagram-27XIBGKW-DtnxcMB1.js","./assets/ishikawaDiagram-5VMMS53U-BEzqjLAA.js","./assets/jetbrains-mono-cyrillic-400-normal-BEIGL1Tu.woff2","./assets/jetbrains-mono-cyrillic-400-normal-ugxPyKxw.woff","./assets/jetbrains-mono-cyrillic-500-normal-DJqRU3vO.woff","./assets/jetbrains-mono-cyrillic-500-normal-DmUKJPL_.woff2","./assets/jetbrains-mono-greek-400-normal-B9oWc5Lo.woff","./assets/jetbrains-mono-greek-400-normal-C190GLew.woff2","./assets/jetbrains-mono-greek-500-normal-D7SFKleX.woff","./assets/jetbrains-mono-greek-500-normal-JpySY46c.woff2","./assets/jetbrains-mono-latin-400-normal-6-qcROiO.woff","./assets/jetbrains-mono-latin-400-normal-V6pRDFza.woff2","./assets/jetbrains-mono-latin-500-normal-BWZEU5yA.woff2","./assets/jetbrains-mono-latin-500-normal-CJOVTJB7.woff","./assets/jetbrains-mono-latin-ext-400-normal-Bc8Ftmh3.woff2","./assets/jetbrains-mono-latin-ext-400-normal-fXTG6kC5.woff","./assets/jetbrains-mono-latin-ext-500-normal-Cut-4mMH.woff2","./assets/jetbrains-mono-latin-ext-500-normal-ckzbgY84.woff","./assets/jetbrains-mono-vietnamese-400-normal-CqNFfHCs.woff","./assets/jetbrains-mono-vietnamese-500-normal-DNRqzVM1.woff","./assets/journeyDiagram-3NMN7TZE-Dhc95lUU.js","./assets/kaa-6HZHGXH3-B01c9YnJ.js","./assets/kanban-definition-UXKFOSKX-BL4DrhWt.js","./assets/katex-BreMo9lq.js","./assets/learn.worker-DFbgG_3u.js","./assets/mermaid-parser.core-D6hQ_a9A.js","./assets/mindmap-definition-YA3MSWOX-DXAvEmWx.js","./assets/model-CYhpTxoj.onnx","./assets/notebookPDF-BzCIJ3or.js","./assets/ort-wasm-simd-threaded-_SXXjhZY.wasm","./assets/ort-wasm-simd-threaded-xRxoZKkW.mjs","./assets/packet-AYTQ26CC-DjzQnA3y.js","./assets/pdf-B6WRkujM.js","./assets/pdf.worker.min-BPK52Uye.js","./assets/pdf.worker.min-CIqJB0yW.mjs","./assets/pegDiagram-XKGWAZYB-B9cuNYsM.js","./assets/percentages-BXMCSKIN-B6gkbBrb.js","./assets/pica-CPumotts.js","./assets/pie-WAS4IAKB-C5IHyRx1.js","./assets/pieDiagram-E7YTZNPT-BaOAr8Rw.js","./assets/quadrantDiagram-AXDQQJYC-Cin5l5CP.js","./assets/radar-RG4KPBEZ-DDui0qxZ.js","./assets/railroad-74A4TZTK-CkOFghRQ.js","./assets/railroad-abnf-HS5TGJTU-oH3gmgNh.js","./assets/railroad-ebnf-LZEXJU2U-UqeQvzXN.js","./assets/railroad-peg-WCYAUIDC-B_z2OJRc.js","./assets/railroadDiagram-O6MQD6OU-C559V0Hi.js","./assets/requirementDiagram-BXWQKSXE-D4zEge4B.js","./assets/roundRect-D01gJrlt.js","./assets/sankeyDiagram-P5KCCOFB-Dq4Xe2BF.js","./assets/semantic.worker-CcF7A9kL.js","./assets/sequenceDiagram-WJ2MYXX4-R5bFPf0z.js","./assets/sizeCapture-INFHLROL-DSG2_h4a.js","./assets/source-sans-3-cyrillic-400-normal-DjhbW-4D.woff2","./assets/source-sans-3-cyrillic-400-normal-DkNBMcYd.woff","./assets/source-sans-3-cyrillic-600-normal-BnFu5nHC.woff2","./assets/source-sans-3-cyrillic-600-normal-CloKWf-q.woff","./assets/source-sans-3-cyrillic-ext-400-normal-BqOlcezh.woff","./assets/source-sans-3-cyrillic-ext-400-normal-BwJdxs7r.woff2","./assets/source-sans-3-cyrillic-ext-600-normal-6AhwUnSr.woff2","./assets/source-sans-3-cyrillic-ext-600-normal-Cjpx_pje.woff","./assets/source-sans-3-greek-400-normal-DZReXJla.woff2","./assets/source-sans-3-greek-400-normal-DyO2Yfz5.woff","./assets/source-sans-3-greek-600-normal-B42bzTIr.woff","./assets/source-sans-3-greek-600-normal-BSO157bq.woff2","./assets/source-sans-3-greek-ext-400-normal-CN4VBqpr.woff","./assets/source-sans-3-greek-ext-400-normal-CpIwTHMM.woff2","./assets/source-sans-3-greek-ext-600-normal-CnpzyT-3.woff","./assets/source-sans-3-greek-ext-600-normal-DynePNDL.woff2","./assets/source-sans-3-latin-400-normal-DQi5PRDE.woff2","./assets/source-sans-3-latin-400-normal-RR2C27NP.woff","./assets/source-sans-3-latin-600-normal-Ck0n4g8U.woff","./assets/source-sans-3-latin-600-normal-DeckBYAU.woff2","./assets/source-sans-3-latin-ext-400-normal-D5P-Ud2J.woff","./assets/source-sans-3-latin-ext-400-normal-UNsKFIBq.woff2","./assets/source-sans-3-latin-ext-600-normal-AEyhgUpm.woff2","./assets/source-sans-3-latin-ext-600-normal-D2VZAM8_.woff","./assets/source-sans-3-vietnamese-400-normal-CwtaIDr2.woff2","./assets/source-sans-3-vietnamese-400-normal-eMQk7hmk.woff","./assets/source-sans-3-vietnamese-600-normal-B2sTNYey.woff2","./assets/source-sans-3-vietnamese-600-normal-BzH4Q14_.woff","./assets/sql-wasm-browser-Bu87Kycj.wasm","./assets/src-DvPGMtef.js","./assets/stateDiagram-D77RDMKH-NubCiQuQ.js","./assets/stateDiagram-v2-MP3YSRHH-CQpUKqtY.js","./assets/subset-shared.chunk-BRUtjmgo.js","./assets/subset-worker.chunk-HO3gsuyY.js","./assets/swimlanes-42K2YHIH-BlhrBZUY.js","./assets/swimlanesDiagram-VR7AAH4N-CmBQ6Wjz.js","./assets/timeline-definition-24CTP7MA-PPhBYTp_.js","./assets/treeView-Q6P3EWNA-bn9caIWD.js","./assets/treemap-WGGIJYW6-CbtVXHxl.js","./assets/vennDiagram-4TSXK5OY-B-ELcW4O.js","./assets/wardley-WFR3VGLG-BvFTspIt.js","./assets/wardleyDiagram-VM6X3IG4-CpP3gS9i.js","./assets/xychartDiagram-S5SC5T6Z-Bxyf04kU.js","./fonts/Assistant/Assistant-Bold.woff2","./fonts/Assistant/Assistant-Medium.woff2","./fonts/Assistant/Assistant-Regular.woff2","./fonts/Assistant/Assistant-SemiBold.woff2","./fonts/Cascadia/CascadiaCode-Regular.woff2","./fonts/ComicShanns/ComicShanns-Regular-279a7b317d12eb88de06167bd672b4b4.woff2","./fonts/ComicShanns/ComicShanns-Regular-6e066e8de2ac57ea9283adb9c24d7f0c.woff2","./fonts/ComicShanns/ComicShanns-Regular-dc6a8806fa96795d7b3be5026f989a17.woff2","./fonts/ComicShanns/ComicShanns-Regular-fcb0fc02dcbee4c9846b3e2508668039.woff2","./fonts/Excalifont/Excalifont-Regular-349fac6ca4700ffec595a7150a0d1e1d.woff2","./fonts/Excalifont/Excalifont-Regular-3f2c5db56cc93c5a6873b1361d730c16.woff2","./fonts/Excalifont/Excalifont-Regular-41b173a47b57366892116a575a43e2b6.woff2","./fonts/Excalifont/Excalifont-Regular-623ccf21b21ef6b3a0d87738f77eb071.woff2","./fonts/Excalifont/Excalifont-Regular-a88b72a24fb54c9f94e3b5fdaa7481c9.woff2","./fonts/Excalifont/Excalifont-Regular-b9dcf9d2e50a1eaf42fc664b50a3fd0d.woff2","./fonts/Excalifont/Excalifont-Regular-be310b9bcd4f1a43f571c46df7809174.woff2","./fonts/Liberation/LiberationSans-Regular.woff2","./fonts/Lilita/Lilita-Regular-i7dPIFZ9Zz-WBtRtedDbYE98RXi4EwSsbg.woff2","./fonts/Lilita/Lilita-Regular-i7dPIFZ9Zz-WBtRtedDbYEF8RXi4EwQ.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTA3j6zbXWjgevT5.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTQ3j6zbXWjgeg.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTk3j6zbXWjgevT5.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTo3j6zbXWjgevT5.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTs3j6zbXWjgevT5.woff2","./fonts/Virgil/Virgil-Regular.woff2","./icon-180.png","./icon-512.png","./icon.svg","./","./manifest.webmanifest","./minilm/LICENSE","./minilm/NOTICE.txt","./minilm/ONNX-LICENSE.txt","./ocr/eng.traineddata.gz","./ocr/tesseract-core-lstm.wasm.js","./ocr/tesseract-core-relaxedsimd-lstm.wasm.js","./ocr/tesseract-core-simd-lstm.wasm.js","./ocr/worker.min.js"];
const LAZY = ["./assets/ar-SA-G6X2FPQ2-CPXar93-.js","./assets/az-AZ-76LH7QW2-JMY6prbW.js","./assets/bg-BG-XCXSNQG7-D8bQAEL4.js","./assets/bn-BD-2XOGV67Q-BWl-rzOr.js","./assets/ca-ES-6MX7JW3Y-0mef4APo.js","./assets/cs-CZ-2BRQDIVT-Bf1dKSps.js","./assets/da-DK-5WZEPLOC-DdW7Pw6f.js","./assets/de-DE-XR44H4JA-D5B2ftop.js","./assets/el-GR-BZB4AONW-BRlqOZXr.js","./assets/es-ES-U4NZUMDT-BPXzgx0j.js","./assets/eu-ES-A7QVB2H4-BXykwNMB.js","./assets/fa-IR-HGAKTJCU-BBfNpr9r.js","./assets/fi-FI-Z5N7JZ37-mzEmBKtk.js","./assets/fr-FR-RHASNOE6-CNtNKVZh.js","./assets/gl-ES-HMX3MZ6V-QJ2yzC7K.js","./assets/he-IL-6SHJWFNN-BhhXUDxn.js","./assets/hi-IN-IWLTKZ5I-D0PHzXYt.js","./assets/hu-HU-A5ZG7DT2-Bou8CtTd.js","./assets/id-ID-SAP4L64H-zEtYV4DN.js","./assets/it-IT-JPQ66NNP-BhbDGB2g.js","./assets/ja-JP-DBVTYXUO-xCJXrt5J.js","./assets/kab-KAB-ZGHBKWFO-BOOi2hEe.js","./assets/kk-KZ-P5N5QNE5-CBAkHpKa.js","./assets/km-KH-HSX4SM5Z-D5l4laP2.js","./assets/ko-KR-MTYHY66A-aQcx-Rq7.js","./assets/ku-TR-6OUDTVRD-CK0Z7vT0.js","./assets/lt-LT-XHIRWOB4-C2Y3cD9a.js","./assets/lv-LV-5QDEKY6T-Dn8stieg.js","./assets/mr-IN-CRQNXWMA-CnRZoz49.js","./assets/my-MM-5M5IBNSE-B46T166x.js","./assets/nb-NO-T6EIAALU-BglhQXSq.js","./assets/nl-NL-IS3SIHDZ-OmV8u3yX.js","./assets/nn-NO-6E72VCQL-eb4Jc1zd.js","./assets/oc-FR-POXYY2M6-Lz57-DmC.js","./assets/pa-IN-N4M65BXN-DnDY2tdg.js","./assets/pl-PL-T2D74RX3-DFi6zt65.js","./assets/pt-BR-5N22H2LF-DFWqTLOA.js","./assets/pt-PT-UZXXM6DQ-M0VIm15i.js","./assets/ro-RO-JPDTUUEW-Dti0-Ale.js","./assets/ru-RU-B4JR7IUQ-DrfZWnlD.js","./assets/si-LK-N5RQ5JYF-DNi37WYz.js","./assets/sk-SK-C5VTKIMK-8Z_HtmzV.js","./assets/sl-SI-NN7IZMDC-BX-H0Fcx.js","./assets/sv-SE-XGPEYMSR-DpsOeRVH.js","./assets/ta-IN-2NMHFXQM-CxsXJwJD.js","./assets/th-TH-HPSO5L25-CtthVKVW.js","./assets/tr-TR-DEFEU3FU-BKq_5uiD.js","./assets/uk-UA-QMV73CPH-Bpt2Z9Hq.js","./assets/vi-VN-M7AON7JQ-CCK-YCMa.js","./assets/zh-CN-LNUGB5OW-B8ewODH4.js","./assets/zh-HK-E62DVLB3-Bsi9CTRH.js","./assets/zh-TW-RAJ6MFWO-BCFJpG8i.js"];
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
