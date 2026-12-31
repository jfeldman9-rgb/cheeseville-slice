# Third-party notices

Cheeseville: The Long Night includes or was built with the open-source components below. License texts that must travel with the shipped files are kept next to them.

## Shipped in the browser

| Component | Version | License | Copyright |
| --- | --- | --- | --- |
| three.js (renderer, KTX2Loader, GLTFLoader, WorkerPool and utilities) in `vendor/` | r188 (0.188.0) | MIT | Copyright © 2010-2026 three.js authors |
| Basis Universal JS/WASM transcoder in `vendor/addons/libs/basis/` | 1.50.0 | Apache-2.0 | Copyright (C) 2019-2024 Binomial LLC |
| KTX-Parse in `vendor/addons/libs/` | 1.0.1 | MIT | Copyright (c) 2020 Don McCurdy |
| zstddec in `vendor/addons/libs/` | 0.3.4 | MIT | Copyright (c) 2020 Don McCurdy |
| Zstandard (WASM inside zstddec) | 1.5.7 | BSD-3-Clause | Copyright (c) 2016-present, Yann Collet, Facebook, Inc. |
| meshoptimizer decoder `vendor/addons/libs/meshopt_decoder.module.js` | 1.3 | MIT | Copyright (C) 2016-2026 Arseny Kapoulkine |
| JoltPhysics.js build `vendor/jolt/jolt.js`, `jolt.wasm` (lazy-loaded on the first night) | JoltPhysics.js 1.1.2, Jolt Physics 5.7.0 | MIT | Copyright (c) 2022-2024 Jorrit Rouwe; Copyright 2021 Jorrit Rouwe |
| Emscripten runtime inside the Jolt build | Emscripten 6.0.13, musl 1.2.6, dlmalloc 2.8.6, LLVM libc++/libc++abi/compiler-rt | MIT; MIT; public domain (CC0); Apache-2.0 WITH LLVM-exception | See `vendor/jolt/LICENSE-runtime` |

Jolt license texts: `vendor/jolt/LICENSE`, `vendor/jolt/LICENSE-JoltPhysics`, `vendor/jolt/LICENSE-runtime`. three.js addon license: `vendor/addons/LICENSE`.

## Used only at build time (no code shipped)

| Component | Version | License | Copyright | Use |
| --- | --- | --- | --- | --- |
| recast-navigation-js (recast-navigation, @recast-navigation/core, generators, wasm) | 0.44.0 | MIT | Copyright © 2025 Isaac Mason | Baked the Gate navigation polygons in `assets/nav/gate.js` |
| Recast & Detour | fork rev 599fd0f | zlib | Copyright (c) 2009 Mikko Mononen | Engine inside the Recast bake |
| meshoptimizer MeshoptEncoder | 1.3.0 | MIT | Copyright (c) 2016-2026 Arseny Kapoulkine | Reordered static triangle lists for vertex-cache reuse |
| FastNoise Lite (JavaScript) | 1.1.1 | MIT | Copyright (c) 2023 Jordan Peck; Copyright (c) 2023 Contributors | Baked alpine relief, clouds and material textures |
| Basis Universal encoder (basisu, via @gpu-tex-enc/basis) | 1.16.3 / 1.16.4 | Apache-2.0 | Copyright (C) 2019-2022 Binomial LLC | Encoded KTX2 textures |

Material Maker and Effekseer were evaluated and are not used; none of their code or content ships.
