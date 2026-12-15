// moreganize's offline worker. It keeps the app's own files on the device and answers for them when there is no network.
// It touches only this app's own scope: dynamic endpoints and requests to other paths or origins pass by it untouched.
const VERSION = "28a838d2cfab";
const FILES = ["./Moreganize-Mac-Setup.zip","./assets/Assistant-Bold-gm-uSS1B.woff2","./assets/Assistant-Medium-DrcxCXg3.woff2","./assets/Assistant-Regular-DVxZuzxb.woff2","./assets/Assistant-SemiBold-SCI4bEL9.woff2","./assets/__vite-browser-external-BsxxfkG-.js","./assets/abnfDiagram-VCTEODGH-JbGbGX_j.js","./assets/architecture-7GRP2DOG-C4M2QJPM.js","./assets/architectureDiagram-5GKGNRK7-D7ie-xQa.js","./assets/blockDiagram-I7D4REHJ-CxEN201T.js","./assets/c4Diagram-7LVT6UL2-MHQGgoTn.js","./assets/channel-DHrtavt3.js","./assets/chunk-2Q5K7J3B-BnWYBJfK.js","./assets/chunk-5VM5RSS4-xP_mg1BS.js","./assets/chunk-EIO257PC-GEeogmB7.js","./assets/chunk-F27PBJKO-BDkNq4Jf.js","./assets/chunk-IMKFNOWR-qAVFBmI1.js","./assets/chunk-JWPE2WC7-DjzltAfm.js","./assets/chunk-POPQ4Y6H-D1SayKcS.js","./assets/chunk-SHT3W25Y-izoH0bbS.js","./assets/chunk-SVP7TREG-DkCu2rHD.js","./assets/chunk-TICWLB2K-OvRGev39.js","./assets/chunk-XXDRQBXY-ClaSLpJr.js","./assets/classDiagram-ZZMXUADV-BQf7AVNB.js","./assets/classDiagram-v2-VYDZK3BY-BQf7AVNB.js","./assets/cmu-serif-latin-500-normal-DU7t8CrI.woff2","./assets/cmu-serif-latin-500-normal-eMHRZCGx.woff","./assets/cmu-serif-latin-700-normal-CKrIBVMO.woff2","./assets/cmu-serif-latin-700-normal-lZXWPzTi.woff","./assets/core-Bx9WQMOG.wasm","./assets/core-sQF5ZwbT.js","./assets/cose-bilkent-JH36ORCC-DcfqNxA0.js","./assets/cynefin-OW5HDTMX-Ch46hSYC.js","./assets/cynefinDiagram-5FMLGOSQ-D6EpnkmD.js","./assets/cytoscape.esm-CFkBLF6F.js","./assets/d3-scale-okpWUcMn.js","./assets/dagre-1OLPwcH7.js","./assets/dagre-GXQ25YYZ-D10KGtg_.js","./assets/diagram-S7CK7UJ4-Cn7VOh4v.js","./assets/diagram-UQ7AKVKN-NbIK_asW.js","./assets/diagram-VSXAHHWV-BLCkhNY7.js","./assets/diagram-VX7I27RA-DtD2OC_C.js","./assets/diagram-Z3DM3KII-DaYXDkou.js","./assets/directory-open-01563666-D4xXyWb_.js","./assets/directory-open-4ed118d0-1i309Asm.js","./assets/dist-WiLLDQSF.js","./assets/document-CQr_L-MN.js","./assets/ebnfDiagram-PWID7BFC-CYJMyL6j.js","./assets/en-B4ZKOASM-DP4CXWUx.js","./assets/erDiagram-RLTQ6QDP-rpAWaLzf.js","./assets/es-CsCvFDCC.js","./assets/eventmodeling-NTZA5JFV-BUk7C7kA.js","./assets/file-open-002ab408-BHUWm0Sh.js","./assets/file-open-7c801643-DZtJT5zp.js","./assets/file-save-3189631c-CO9S4HFW.js","./assets/file-save-745eba88-Bwdfz6OZ.js","./assets/flowDiagram-HODETNUW-TlZ1TYWd.js","./assets/ganttDiagram-EL5Y4UJY-o5kA6Qa4.js","./assets/gitGraph-4MIJSDKK-C-cHwgu-.js","./assets/gitGraphDiagram-WWUBYQGX-DNxwlqRH.js","./assets/image-GAAHSSAO-rw07WFhw.js","./assets/image-blob-reduce.esm-CzMjTl9G.js","./assets/index-BlmK9olE.css","./assets/index-CL78hie3.js","./assets/info-A6RAGUB7-DfGkdHtG.js","./assets/infoDiagram-27XIBGKW-CYaMXJ52.js","./assets/ishikawaDiagram-5VMMS53U-BNC1InEe.js","./assets/jetbrains-mono-cyrillic-400-normal-BEIGL1Tu.woff2","./assets/jetbrains-mono-cyrillic-400-normal-ugxPyKxw.woff","./assets/jetbrains-mono-cyrillic-500-normal-DJqRU3vO.woff","./assets/jetbrains-mono-cyrillic-500-normal-DmUKJPL_.woff2","./assets/jetbrains-mono-greek-400-normal-B9oWc5Lo.woff","./assets/jetbrains-mono-greek-400-normal-C190GLew.woff2","./assets/jetbrains-mono-greek-500-normal-D7SFKleX.woff","./assets/jetbrains-mono-greek-500-normal-JpySY46c.woff2","./assets/jetbrains-mono-latin-400-normal-6-qcROiO.woff","./assets/jetbrains-mono-latin-400-normal-V6pRDFza.woff2","./assets/jetbrains-mono-latin-500-normal-BWZEU5yA.woff2","./assets/jetbrains-mono-latin-500-normal-CJOVTJB7.woff","./assets/jetbrains-mono-latin-ext-400-normal-Bc8Ftmh3.woff2","./assets/jetbrains-mono-latin-ext-400-normal-fXTG6kC5.woff","./assets/jetbrains-mono-latin-ext-500-normal-Cut-4mMH.woff2","./assets/jetbrains-mono-latin-ext-500-normal-ckzbgY84.woff","./assets/jetbrains-mono-vietnamese-400-normal-CqNFfHCs.woff","./assets/jetbrains-mono-vietnamese-500-normal-DNRqzVM1.woff","./assets/journeyDiagram-3NMN7TZE-DaSFt_zI.js","./assets/kaa-6HZHGXH3-DEiRpWyf.js","./assets/kanban-definition-UXKFOSKX-hMYz3ZO9.js","./assets/katex-BreMo9lq.js","./assets/learn.worker-DFbgG_3u.js","./assets/mermaid-parser.core-DNQbW5-t.js","./assets/mindmap-definition-YA3MSWOX-C0uq4Pwo.js","./assets/model-CYhpTxoj.onnx","./assets/notebookPDF-DiLp_hXH.js","./assets/ort-wasm-simd-threaded-_SXXjhZY.wasm","./assets/ort-wasm-simd-threaded-xRxoZKkW.mjs","./assets/packet-AYTQ26CC-DFS9AaG-.js","./assets/pdf-B6WRkujM.js","./assets/pdf.worker.min-BPK52Uye.js","./assets/pdf.worker.min-CIqJB0yW.mjs","./assets/pegDiagram-XKGWAZYB-DxFA0LTw.js","./assets/percentages-BXMCSKIN-l8RASg_M.js","./assets/pica-Dgmi_zkg.js","./assets/pie-WAS4IAKB-BLw0hUsf.js","./assets/pieDiagram-E7YTZNPT-BJV9MPVH.js","./assets/quadrantDiagram-AXDQQJYC-CpWPiGiU.js","./assets/radar-RG4KPBEZ-CiLj_P7D.js","./assets/railroad-74A4TZTK-B-rMLc40.js","./assets/railroad-abnf-HS5TGJTU-Hqv2LroD.js","./assets/railroad-ebnf-LZEXJU2U-I8CDIMRT.js","./assets/railroad-peg-WCYAUIDC-DXa9tq4P.js","./assets/railroadDiagram-O6MQD6OU-Buaich2W.js","./assets/requirementDiagram-BXWQKSXE-C8jExCta.js","./assets/roundRect-D01gJrlt.js","./assets/sankeyDiagram-P5KCCOFB-CvE1_9Vh.js","./assets/semantic.worker-CcF7A9kL.js","./assets/sequenceDiagram-WJ2MYXX4-D1hinJBu.js","./assets/sizeCapture-INFHLROL-D3wvm5-r.js","./assets/source-sans-3-cyrillic-400-normal-DjhbW-4D.woff2","./assets/source-sans-3-cyrillic-400-normal-DkNBMcYd.woff","./assets/source-sans-3-cyrillic-600-normal-BnFu5nHC.woff2","./assets/source-sans-3-cyrillic-600-normal-CloKWf-q.woff","./assets/source-sans-3-cyrillic-ext-400-normal-BqOlcezh.woff","./assets/source-sans-3-cyrillic-ext-400-normal-BwJdxs7r.woff2","./assets/source-sans-3-cyrillic-ext-600-normal-6AhwUnSr.woff2","./assets/source-sans-3-cyrillic-ext-600-normal-Cjpx_pje.woff","./assets/source-sans-3-greek-400-normal-DZReXJla.woff2","./assets/source-sans-3-greek-400-normal-DyO2Yfz5.woff","./assets/source-sans-3-greek-600-normal-B42bzTIr.woff","./assets/source-sans-3-greek-600-normal-BSO157bq.woff2","./assets/source-sans-3-greek-ext-400-normal-CN4VBqpr.woff","./assets/source-sans-3-greek-ext-400-normal-CpIwTHMM.woff2","./assets/source-sans-3-greek-ext-600-normal-CnpzyT-3.woff","./assets/source-sans-3-greek-ext-600-normal-DynePNDL.woff2","./assets/source-sans-3-latin-400-normal-DQi5PRDE.woff2","./assets/source-sans-3-latin-400-normal-RR2C27NP.woff","./assets/source-sans-3-latin-600-normal-Ck0n4g8U.woff","./assets/source-sans-3-latin-600-normal-DeckBYAU.woff2","./assets/source-sans-3-latin-ext-400-normal-D5P-Ud2J.woff","./assets/source-sans-3-latin-ext-400-normal-UNsKFIBq.woff2","./assets/source-sans-3-latin-ext-600-normal-AEyhgUpm.woff2","./assets/source-sans-3-latin-ext-600-normal-D2VZAM8_.woff","./assets/source-sans-3-vietnamese-400-normal-CwtaIDr2.woff2","./assets/source-sans-3-vietnamese-400-normal-eMQk7hmk.woff","./assets/source-sans-3-vietnamese-600-normal-B2sTNYey.woff2","./assets/source-sans-3-vietnamese-600-normal-BzH4Q14_.woff","./assets/sql-wasm-browser-Bu87Kycj.wasm","./assets/src-VJaQPN3f.js","./assets/stateDiagram-D77RDMKH-Zh5v5e2Y.js","./assets/stateDiagram-v2-MP3YSRHH-CABWF6rM.js","./assets/subset-shared.chunk-wcoF3hJq.js","./assets/subset-worker.chunk-CtAWTbF_.js","./assets/swimlanes-42K2YHIH-B3uTvUEZ.js","./assets/swimlanesDiagram-VR7AAH4N-CZMn3pTY.js","./assets/timeline-definition-24CTP7MA-BmqBkR8U.js","./assets/treeView-Q6P3EWNA-CQlphxS3.js","./assets/treemap-WGGIJYW6-C09bBZyX.js","./assets/vennDiagram-4TSXK5OY-TmNtDRzr.js","./assets/wardley-WFR3VGLG-DnlPh87M.js","./assets/wardleyDiagram-VM6X3IG4-Blo0iF6Q.js","./assets/xychartDiagram-S5SC5T6Z-neGQEm-n.js","./fonts/Assistant/Assistant-Bold.woff2","./fonts/Assistant/Assistant-Medium.woff2","./fonts/Assistant/Assistant-Regular.woff2","./fonts/Assistant/Assistant-SemiBold.woff2","./fonts/Cascadia/CascadiaCode-Regular.woff2","./fonts/ComicShanns/ComicShanns-Regular-279a7b317d12eb88de06167bd672b4b4.woff2","./fonts/ComicShanns/ComicShanns-Regular-6e066e8de2ac57ea9283adb9c24d7f0c.woff2","./fonts/ComicShanns/ComicShanns-Regular-dc6a8806fa96795d7b3be5026f989a17.woff2","./fonts/ComicShanns/ComicShanns-Regular-fcb0fc02dcbee4c9846b3e2508668039.woff2","./fonts/Excalifont/Excalifont-Regular-349fac6ca4700ffec595a7150a0d1e1d.woff2","./fonts/Excalifont/Excalifont-Regular-3f2c5db56cc93c5a6873b1361d730c16.woff2","./fonts/Excalifont/Excalifont-Regular-41b173a47b57366892116a575a43e2b6.woff2","./fonts/Excalifont/Excalifont-Regular-623ccf21b21ef6b3a0d87738f77eb071.woff2","./fonts/Excalifont/Excalifont-Regular-a88b72a24fb54c9f94e3b5fdaa7481c9.woff2","./fonts/Excalifont/Excalifont-Regular-b9dcf9d2e50a1eaf42fc664b50a3fd0d.woff2","./fonts/Excalifont/Excalifont-Regular-be310b9bcd4f1a43f571c46df7809174.woff2","./fonts/Liberation/LiberationSans-Regular.woff2","./fonts/Lilita/Lilita-Regular-i7dPIFZ9Zz-WBtRtedDbYE98RXi4EwSsbg.woff2","./fonts/Lilita/Lilita-Regular-i7dPIFZ9Zz-WBtRtedDbYEF8RXi4EwQ.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTA3j6zbXWjgevT5.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTQ3j6zbXWjgeg.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTk3j6zbXWjgevT5.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTo3j6zbXWjgevT5.woff2","./fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTs3j6zbXWjgevT5.woff2","./fonts/Virgil/Virgil-Regular.woff2","./icon-180.png","./icon-512.png","./icon.svg","./","./manifest.webmanifest","./minilm/LICENSE","./minilm/NOTICE.txt","./minilm/ONNX-LICENSE.txt","./ocr/eng.traineddata.gz","./ocr/tesseract-core-lstm.wasm.js","./ocr/tesseract-core-relaxedsimd-lstm.wasm.js","./ocr/tesseract-core-simd-lstm.wasm.js","./ocr/worker.min.js"];
const LAZY = ["./assets/ar-SA-G6X2FPQ2-D4R_0XfU.js","./assets/az-AZ-76LH7QW2-BR3pUG74.js","./assets/bg-BG-XCXSNQG7-C-ONEmhE.js","./assets/bn-BD-2XOGV67Q-yahcIW6H.js","./assets/ca-ES-6MX7JW3Y-DJm8R4Sd.js","./assets/cs-CZ-2BRQDIVT-CLIwrjB8.js","./assets/da-DK-5WZEPLOC-uZuTTlDM.js","./assets/de-DE-XR44H4JA-BhJ0IMMM.js","./assets/el-GR-BZB4AONW-D5WRam8-.js","./assets/es-ES-U4NZUMDT-CiAjf9Jo.js","./assets/eu-ES-A7QVB2H4-BGEGy3pW.js","./assets/fa-IR-HGAKTJCU-Bz0bJoEa.js","./assets/fi-FI-Z5N7JZ37-DabKL1x5.js","./assets/fr-FR-RHASNOE6-BU9zRCSx.js","./assets/gl-ES-HMX3MZ6V-YxdNJwPc.js","./assets/he-IL-6SHJWFNN-l5y1k3YW.js","./assets/hi-IN-IWLTKZ5I-CR-zkv4q.js","./assets/hu-HU-A5ZG7DT2--e98-asl.js","./assets/id-ID-SAP4L64H-DIo6Od_q.js","./assets/it-IT-JPQ66NNP-Bia99h0i.js","./assets/ja-JP-DBVTYXUO-CZc9MTNW.js","./assets/kab-KAB-ZGHBKWFO-CrtTVrs5.js","./assets/kk-KZ-P5N5QNE5-CTG6UjDv.js","./assets/km-KH-HSX4SM5Z-CopwQgOt.js","./assets/ko-KR-MTYHY66A-p_OQd-x4.js","./assets/ku-TR-6OUDTVRD-BUKp6X3G.js","./assets/lt-LT-XHIRWOB4-DjzypkMT.js","./assets/lv-LV-5QDEKY6T-D_ooAFuN.js","./assets/mr-IN-CRQNXWMA-CLJVww2L.js","./assets/my-MM-5M5IBNSE-ttx0e6KX.js","./assets/nb-NO-T6EIAALU-CGmnFMTu.js","./assets/nl-NL-IS3SIHDZ-DyQYRLf5.js","./assets/nn-NO-6E72VCQL-CLgCVxtk.js","./assets/oc-FR-POXYY2M6-BuokDI1d.js","./assets/pa-IN-N4M65BXN-DHKS941-.js","./assets/pl-PL-T2D74RX3-DwCGsERD.js","./assets/pt-BR-5N22H2LF-CWR2L6iS.js","./assets/pt-PT-UZXXM6DQ-D_oTAFv5.js","./assets/ro-RO-JPDTUUEW-Dxn3Gh0Y.js","./assets/ru-RU-B4JR7IUQ-DE_FeQIw.js","./assets/si-LK-N5RQ5JYF-BxGSXTs-.js","./assets/sk-SK-C5VTKIMK-pO4qocXh.js","./assets/sl-SI-NN7IZMDC-DFwmYB5K.js","./assets/sv-SE-XGPEYMSR-_tDSqTCY.js","./assets/ta-IN-2NMHFXQM-BEP5bcIR.js","./assets/th-TH-HPSO5L25-jnE2ugg9.js","./assets/tr-TR-DEFEU3FU-Da0y9nv2.js","./assets/uk-UA-QMV73CPH-VSgIIXqH.js","./assets/vi-VN-M7AON7JQ-BxSuLWDH.js","./assets/zh-CN-LNUGB5OW-1VCOYgrW.js","./assets/zh-HK-E62DVLB3-DbBpC50u.js","./assets/zh-TW-RAJ6MFWO-BzCmD6xV.js"];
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
