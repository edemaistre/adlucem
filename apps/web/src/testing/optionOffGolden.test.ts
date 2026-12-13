/**
 * Option lines.hours.hideOutsideSolstices off (absent or false) leaves every file and export exactly as it was before the option existed.
 *
 * GOLDEN VALUES: first 16 hex digits of the SHA-256 of the document text, the Drawing IR text, the SVG, the DXF and the PDF of every preset
 * (north 45.76 and south -33.87) and every gallery example, taken on 2026-12-13 BEFORE the option was added (the same script run after the
 * change gave the same table, see docs/DECISIONS.md). The PDF is made with creationDate 2026-12-13T00:00:00Z. If an unrelated change moves a value,
 * regenerate it only after proving the move is intended; never to make this test pass.
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createDocument, gallery, PRESET_IDS, serializeDocument, type DialDocument } from '@adlucem/document';
import { serializeIR } from '@adlucem/drawing';
import { exportDxf, exportPdf, exportSvg } from '@adlucem/exporters';
import { render } from '@adlucem/gnomonics';

const h = (x: string | Uint8Array): string => createHash('sha256').update(x).digest('hex').slice(0, 16);

const GOLDEN: [string, string, string, string, string, string][] = [
  ['preset-horizontal-45.76', 'a8668b171edbc8a4', '10d3ace9c27e9a77', '3f22e61ced5505a0', 'bcaf250c4cc32f08', 'cb6e963bc3eda0e4'],
  ['preset-verticalDirect-45.76', '783ef95a36adb9e3', 'abd81f4b560c90ff', '16027a0b2777d3be', '0f89c45187946ea8', 'a91054f075684acd'],
  ['preset-verticalDeclining-45.76', '0eb9a2c135d12786', '43692286e84bd77e', 'b5915c1037f21453', 'afcee3a2fd03c303', '2ac43ad00c636ed8'],
  ['preset-inclinedDeclining-45.76', 'b6ccb0f4e34d972f', '5785dd74403c1ed1', '53c515380bfae177', 'daf2933d6e4a6ea3', '138a662232e5cbb6'],
  ['preset-polar-45.76', 'b3e9e291fd44f18c', '5a02e1e2452e7347', '3cd00f09d3ffb952', '0fa4fd256b78248f', 'abaecadbfd0f1e2f'],
  ['preset-equatorial-45.76', '22959568ee8ddd5c', '8652692ab4ed45dd', 'c89bd69fe2f07d0e', 'ff3dc92140400fa4', 'e511f57acc73a764'],
  ['preset-meridian-45.76', '11d1b996361feac5', '7776611305733fa5', '5cd88db161d64a03', '8954ee02aac53ef8', '1e26f9f85f280a63'],
  ['preset-horizontal--33.87', '214471afc3ff71ea', '5f692c30f0d651fb', '4f4df5bf622c46ca', '5e3cc88ff99c50d8', '92833be796ab23a7'],
  ['preset-verticalDirect--33.87', '7bd72bbd79723697', '832ddd920f089432', '8cceb66d15e199d1', 'dbd7ffc51a9e5425', '9e7ea860e036e3e9'],
  ['preset-verticalDeclining--33.87', 'fb2d18c6ed514453', 'e2835836f406f542', 'e1d79a262ea5be30', 'e4579c28eacc96e3', '1e055cd62a13a115'],
  ['preset-inclinedDeclining--33.87', '8d7a81994a54df90', '456109756bf87858', '6d0e4d882113a12a', 'ea546e07f4ba7bb7', '28550ee0236cd67b'],
  ['preset-polar--33.87', '038f340dae78ca35', 'adef5a25e8ab0ba5', '5bb0bb7fa7477e1a', '839f26feaf85de2b', 'ca7e1efb71522f1b'],
  ['preset-equatorial--33.87', '3521318c2b9f7023', 'c1876852b16482b5', '78b6ccd9b9e29415', '589c1335da8da299', '3fd85efdb2a45262'],
  ['preset-meridian--33.87', 'd296785eefc9d3a7', '1fa9c06d4b8c55dc', 'aedd7dafacc4802b', '8f59a2c2d17d87bd', '927e29966d0999cf'],
  ['gallery-horizontal-lyon', '08ce03889f62e61c', '10d3ace9c27e9a77', '3f22e61ced5505a0', 'bcaf250c4cc32f08', 'cb6e963bc3eda0e4'],
  ['gallery-horizontal-quito', 'c28262009ac7d9e4', '8788658580927c3e', '5b549c0672dddff5', 'b644bf7d14e55141', '8d80e5a46ed1acfe'],
  ['gallery-horizontal-sydney', '43eef0e355cd5d55', '5f692c30f0d651fb', '4f4df5bf622c46ca', '5e3cc88ff99c50d8', '92833be796ab23a7'],
  ['gallery-vertical-south-lyon', '3c476e19802f9314', 'abd81f4b560c90ff', '16027a0b2777d3be', '0f89c45187946ea8', 'a91054f075684acd'],
  ['gallery-vertical-north-facing-melbourne', '50eab3000f01535e', '6ac37c2fc61f90ae', '7d123e8c999b7e4d', 'e2d32e139cd2f530', '668a221466defddc'],
  ['gallery-declining-wall-analemmas-lyon', 'cccf97de7b23b9a8', 'e44c1b4c1e8a8159', 'd89ca428f99aaa1b', 'ad4ede9e419ef2c4', 'ecf6c6f43123c865'],
  ['gallery-inclined-declining-paris', 'a0c1ff903f66275d', 'd993a86619f17a82', '056926a33839e240', 'f548d1d84957a4b2', '816f133b11f598ac'],
  ['gallery-polar-lisbon', 'f851d5ef2f2e62b7', 'a002a2e54d8aa6d8', '5b304718ec3b7015', '357367463b31b606', '5992207ce1a93c7b'],
  ['gallery-equatorial-rome', '2f5348f0fc3de64d', '717e6cf8330f95c6', '104b57d589b13de0', 'f5f91a49298c4e45', 'c8002398a9b37cf4'],
  ['gallery-meridian-munich', '878db1526e15861e', '3259b4fae44c09c3', '6c5fddd70f02119d', 'd196b17727b9b3b2', '18cb06fa6fa0c13c'],
  ['gallery-circular-plate-geneva', '8bf6e92986f55360', '76fb4069eddfad65', '5a3e771bd6bac444', '71018025997278dd', '946a5c6683a1e6ba'],
  ['gallery-polygon-plate-edinburgh', 'd6348648b0b5d07b', '756463684448cdc3', 'b6d7801ac57f11f4', 'bd86570e9af74ecd', '0421877dfb7fd779'],
  ['gallery-civil-time-dst-wall-lyon', 'e37091bd4405d5a1', 'afe069f26d058c3a', '8894c61efcad58d6', '479152e1cfd259db', 'a1e7dd82792ae8c7'],
  ['gallery-horizontal-longitude-corrected-lyon-fr', '77b404a798c393f1', '97f4de26365341a5', '80175dbde3b51270', 'ec0a4b75f9052f7c', 'dfd35a81103bfde5'],
];

function docs(): Map<string, DialDocument> {
  const m = new Map<string, DialDocument>();
  for (const lat of [45.76, -33.87]) {
    for (const p of PRESET_IDS) m.set(`preset-${p}-${lat}`, createDocument({ preset: p, place: { name: 'X', latitudeDeg: lat, longitudeDeg: 4.8, elevationM: 0, timeZone: 'Europe/Paris' }, epochYear: 2026 }));
  }
  for (const g of gallery) m.set(`gallery-${g.id}`, g.document);
  return m;
}

describe('hideOutsideSolstices off: documents, IR, SVG, DXF and PDF are unchanged', () => {
  const all = docs();
  it('covers every preset at two latitudes and every gallery example', () => {
    expect([...all.keys()]).toEqual(GOLDEN.map((g) => g[0]));
  });
  for (const [name, doc, ir, svg, dxf, pdf] of GOLDEN) {
    for (const variant of ['absent', 'false'] as const) {
      it(`${name} (option ${variant})`, () => {
        const d = structuredClone(all.get(name)!);
        if (variant === 'false') d.lines.hours.hideOutsideSolstices = false;
        const out = render(d);
        // The document text of a document with the field written as false differs by that one key, by design; the drawing and exports do not.
        if (variant === 'absent') expect(h(serializeDocument(d))).toBe(doc);
        expect(h(serializeIR(out))).toBe(ir);
        expect(h(exportSvg(out))).toBe(svg);
        expect(h(exportDxf(out))).toBe(dxf);
        expect(h(exportPdf(out, { creationDate: '2026-12-13T00:00:00Z' }))).toBe(pdf);
      });
    }
  }
});
