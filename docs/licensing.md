# Licensing and third-party material

The Blood SVG source is licensed under the [MIT License](../LICENSE), copyright 2026 Daniel Powell. The project is not registered or published to npm (`private: true`).

The Blood compiler is a separate upstream project, [anomalyco/blood](https://github.com/anomalyco/blood), pinned to 0.0.26. Its distributed license and notices apply to the compiler/runtime and must be reviewed if distributing linked binaries or bundling its toolchain. This source repository does not redistribute the toolchain, native binaries, Node dependencies or upstream artwork.

The lockfile records third-party dependency versions and integrity hashes. Upstream packages retain their respective licenses. The [benchmark sources](benchmark-sources.json) identify pinned npm artwork collections; the historical study also used the MIT-licensed `janosh/diagrams` collection at `0ecbe8395ef65d9ea00639009c77ffca30cd2de4` and pinned illustration archives from `realvjy/illlustrations` (`b6d6f3286995e6efbbf397eff21b572245c336fd`) and `themesberg/flowbite-illustrations` (`8e5c17ff01b9f1a31bc3ad1c18d0d8a439eb4b81`). Artwork licenses, attribution, trademarks and distribution rights may differ by collection or individual asset. Aggregate measurements are included; original and optimized third-party artwork, archives and source files are excluded. Test SVGs are generated locally from original synthetic regression fixtures; no SVG images are tracked. Reproduce with your own authorized local files or obtain the original assets separately and comply with their terms.

The optional generated browser distribution includes the Blood compiler/runtime notices and sax license. Generated binaries and vendor assets remain outside Git. The distribution also includes the Blood SVG MIT license.

Before publishing a binary release, audit notices for the compiler runtime, Node bindings, renderers and any bundled dependencies, build on the intended platform, and generate checksums. Do not bundle a corpus or treat a logo's inclusion in a benchmark as permission to redistribute it.
