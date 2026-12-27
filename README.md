# NeoTJAEditor Mobile

iPhone で TJA の譜面を作る web アプリ。曲も譜面も端末の中だけで扱い、外へは送りません。

- `node test/tja.test.mjs [譜面のフォルダ]` … 譜面の読み書きの試験
- `node test/malody.test.mjs [.mc …]` … Malody の譜面からの変換の試験
- `node stamp.mjs` … 公開の前に実行（電波が無いとき用の控えを新しくする印）

使っているもの: 打音 = いわさん作の太鼓風効果音（CC0、`free/README.md`）、ogg への変換 = wasm-media-encoders（`lib/LICENSE.txt`）、Malody の譜面の読み方 = mc2tja（MIT、`lib/mc2tja-LICENSE.txt`）
