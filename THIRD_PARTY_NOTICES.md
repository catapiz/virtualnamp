# Avisos de terceros

VirtualNamp incluye software y fuentes de otras personas, cada uno con su licencia. Todas son
licencias permisivas: permiten usar, modificar y distribuir el software, con la condición de
conservar el aviso de copyright y el texto de la licencia. El texto completo de cada licencia
está en el paquete original (enlace de cada línea) y, en el caso de las fuentes, en `public/fonts/`.

Este archivo se genera con `node scripts/third-party.mjs`; la compilación de GitHub comprueba que
esté al día y que no entre ninguna licencia no aprobada.

## Fuentes y bibliotecas de Android

### Apache-2.0 (1)

- [AndroidX (appcompat, core, media)](https://developer.android.com/jetpack/androidx) según android/variables.gradle

### MIT (1)

- [Capacitor para Android](https://github.com/ionic-team/capacitor) 8

### OFL-1.1 (3)

- [DSEG7 Classic (fuente del reloj)](https://github.com/keshikan/DSEG) 0.46 — licencia en `public/fonts/DSEG-OFL.txt`
- [Silkscreen (fuente de la pantalla)](https://fonts.google.com/specimen/Silkscreen) Google Fonts — licencia en `public/fonts/Silkscreen-OFL.txt`
- [VT323 (fuente)](https://fonts.google.com/specimen/VT323) Google Fonts — licencia en `public/fonts/VT323-OFL.txt`

## Paquetes de JavaScript (app web, escritorio y Android)

### 0BSD (1)

- [tslib](https://www.npmjs.com/package/tslib) 2.9.1

### Apache-2.0 OR MIT (1)

- [@tauri-apps/api](https://www.npmjs.com/package/@tauri-apps/api) 2.13.0

### MIT (2)

- [@capacitor/android](https://www.npmjs.com/package/@capacitor/android) 8.7.1
- [@capacitor/core](https://www.npmjs.com/package/@capacitor/core) 8.7.1

### MIT OR Apache-2.0 (1)

- [@tauri-apps/plugin-dialog](https://www.npmjs.com/package/@tauri-apps/plugin-dialog) 2.9.0

## Bibliotecas de Rust (app de escritorio: Windows, Mac y Linux)

### (MIT OR Apache-2.0) AND Unicode-3.0 (1)

- [unicode-ident](https://github.com/dtolnay/unicode-ident) 1.0.27

### 0BSD OR MIT OR Apache-2.0 (1)

- [adler2](https://github.com/oyvindln/adler2) 2.0.1

### Apache-2.0 (3)

- [gethostname](https://codeberg.org/swsnr/gethostname.rs.git) 1.1.0
- [sync_wrapper](https://github.com/Actyx/sync_wrapper) 1.0.3
- [tao](https://github.com/tauri-apps/tao) 0.38.0

### Apache-2.0 / MIT (1)

- [fnv](https://github.com/servo/rust-fnv) 1.0.7

### Apache-2.0 AND ISC (1)

- [ring](https://github.com/briansmith/ring) 0.17.14

### Apache-2.0 AND MIT (1)

- [dpi](https://github.com/rust-windowing/winit) 0.1.2

### Apache-2.0 OR ISC OR MIT (1)

- [rustls](https://github.com/rustls/rustls) 0.23.49

### Apache-2.0 OR MIT (48)

- [ascii](https://github.com/tomprogrammer/rust-ascii) 1.1.0
- [async-channel](https://github.com/smol-rs/async-channel) 2.5.0
- [async-executor](https://github.com/smol-rs/async-executor) 1.14.1
- [async-io](https://github.com/smol-rs/async-io) 2.7.0
- [async-lock](https://github.com/smol-rs/async-lock) 3.5.0
- [async-process](https://github.com/smol-rs/async-process) 2.6.0
- [async-signal](https://github.com/smol-rs/async-signal) 0.2.15
- [async-task](https://github.com/smol-rs/async-task) 4.8.0
- [atomic-waker](https://github.com/smol-rs/atomic-waker) 1.1.2
- [bit-set](https://github.com/contain-rs/bit-vec) 0.11.1
- [bit-vec](https://github.com/contain-rs/bit-vec) 0.10.2
- [blocking](https://github.com/smol-rs/blocking) 1.7.0
- [concurrent-queue](https://github.com/smol-rs/concurrent-queue) 2.5.0
- [const-oid](https://github.com/RustCrypto/formats) 0.10.3
- [ctor](https://github.com/mmastrac/linktime) 1.0.15
- [equivalent](https://github.com/indexmap-rs/equivalent) 1.0.3
- [event-listener](https://github.com/smol-rs/event-listener) 5.4.2
- [event-listener-strategy](https://github.com/smol-rs/event-listener-strategy) 0.5.4
- [fastrand](https://github.com/smol-rs/fastrand) 2.5.0
- [futures-lite](https://github.com/smol-rs/futures-lite) 2.7.0
- [global-hotkey](https://github.com/tauri-apps/global-hotkey) 0.8.0
- [idna_adapter](https://github.com/hsivonen/idna_adapter) 1.2.2
- [indexmap](https://github.com/bluss/indexmap) 1.9.3
- [indexmap](https://github.com/indexmap-rs/indexmap) 2.15.0
- [libappindicator](https://crates.io/crates/libappindicator) 0.10.0
- [libappindicator-sys](https://crates.io/crates/libappindicator-sys) 0.10.0
- [link-section](https://github.com/mmastrac/linktime) 0.19.5
- [muda](https://github.com/tauri-apps/muda) 0.22.3
- [parking](https://github.com/smol-rs/parking) 2.2.1
- [pin-project-lite](https://github.com/taiki-e/pin-project-lite) 0.2.19
- [polling](https://github.com/smol-rs/polling) 3.12.0
- [rustc-hash](https://github.com/rust-lang/rustc-hash) 2.1.5
- [tauri](https://github.com/tauri-apps/tauri) 2.13.1
- [tauri-codegen](https://github.com/tauri-apps/tauri) 2.8.1
- [tauri-macros](https://github.com/tauri-apps/tauri) 2.8.1
- [tauri-plugin-dialog](https://github.com/tauri-apps/plugins-workspace) 2.9.0
- [tauri-plugin-fs](https://github.com/tauri-apps/plugins-workspace) 2.8.0
- [tauri-plugin-global-shortcut](https://github.com/tauri-apps/plugins-workspace) 2.4.1
- [tauri-plugin-opener](https://github.com/tauri-apps/plugins-workspace) 2.7.3
- [tauri-runtime](https://github.com/tauri-apps/tauri) 2.13.1
- [tauri-runtime-wry](https://github.com/tauri-apps/tauri) 2.14.0
- [tauri-utils](https://github.com/tauri-apps/tauri) 2.11.1
- [utf_types](https://github.com/hsivonen/utf_types) 1.0.0
- [utf8_iter](https://github.com/hsivonen/utf8_iter) 1.1.0
- [uuid](https://github.com/uuid-rs/uuid) 1.29.3
- [window-vibrancy](https://github.com/tauri-apps/tauri-plugin-vibrancy) 0.8.1
- [wry](https://github.com/tauri-apps/wry) 0.58.2
- [zeroize](https://github.com/RustCrypto/utils) 1.9.2

### Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT (5)

- [linux-raw-sys](https://github.com/sunfishcode/linux-raw-sys) 0.12.1
- [rustix](https://github.com/bytecodealliance/rustix) 1.1.6
- [wasi](https://github.com/bytecodealliance/wasi) 0.11.1+wasi-snapshot-preview1
- [wasip2](https://github.com/bytecodealliance/wasi-rs) 1.0.4+wasi-0.2.12
- [wit-bindgen](https://github.com/bytecodealliance/wit-bindgen) 0.57.1

### Apache-2.0/MIT (3)

- [cesu8](https://github.com/emk/cesu8-rs) 1.1.0
- [dbus](https://github.com/diwic/dbus-rs) 0.9.12
- [libdbus-sys](https://github.com/diwic/dbus-rs) 0.2.7

### BSD-3-Clause (3)

- [alloc-no-stdlib](https://github.com/dropbox/rust-alloc-no-stdlib) 3.0.0
- [alloc-stdlib](https://github.com/dropbox/rust-alloc-no-stdlib) 0.3.0
- [subtle](https://github.com/dalek-cryptography/subtle) 2.6.1

### BSD-3-Clause AND MIT (1)

- [brotli](https://github.com/dropbox/rust-brotli) 9.1.6

### BSD-3-Clause OR Apache-2.0 (2)

- [moxcms](https://github.com/awxkee/moxcms.git) 0.8.2
- [pxfm](https://github.com/awxkee/pxfm) 0.2.2

### BSD-3-Clause OR MIT OR Apache-2.0 (2)

- [num_enum](https://github.com/illicitonion/num_enum) 0.7.6
- [num_enum_derive](https://github.com/illicitonion/num_enum) 0.7.6

### BSD-3-Clause/MIT (1)

- [brotli-decompressor](https://github.com/dropbox/rust-brotli-decompressor) 6.4.2

### CC0-1.0 OR MIT-0 OR Apache-2.0 (1)

- [dunce](https://gitlab.com/kornelski/dunce) 1.0.5

### CDLA-Permissive-2.0 (1)

- [webpki-roots](https://github.com/rustls/webpki-roots) 1.0.12

### ISC (3)

- [libloading](https://github.com/nagisa/rust_libloading/) 0.9.1
- [rustls-webpki](https://github.com/rustls/webpki) 0.103.17
- [untrusted](https://github.com/briansmith/untrusted) 0.9.0

### MIT (101)

- [atk](https://github.com/gtk-rs/gtk3-rs) 0.19.0
- [atk-sys](https://github.com/gtk-rs/gtk3-rs) 0.19.0
- [block2](https://github.com/madsmtm/objc2) 0.6.2
- [bytes](https://github.com/tokio-rs/bytes) 1.12.2
- [cairo-rs](https://github.com/gtk-rs/gtk-rs-core) 0.22.11
- [cairo-sys-rs](https://github.com/gtk-rs/gtk-rs-core) 0.22.9
- [cargo_metadata](https://github.com/oli-obk/cargo_metadata) 0.23.1
- [cfb](https://github.com/mdsteele/rust-cfb) 0.14.0
- [combine](https://github.com/Marwes/combine) 4.6.10
- [darling](https://github.com/TedDriggs/darling) 0.24.1
- [darling_core](https://github.com/TedDriggs/darling) 0.24.1
- [darling_macro](https://github.com/TedDriggs/darling) 0.24.1
- [derive_more](https://github.com/JelteF/derive_more) 2.1.1
- [derive_more-impl](https://github.com/JelteF/derive_more) 2.1.1
- [dlopen2](https://github.com/OpenByteDev/dlopen2) 0.8.2
- [dlopen2_derive](https://github.com/OpenByteDev/dlopen2) 0.4.3
- [dom_query](https://github.com/niklak/dom_query) 0.30.0
- [endi](https://github.com/zeenix/endi) 1.1.1
- [gdk](https://github.com/gtk-rs/gtk3-rs) 0.19.0
- [gdk-pixbuf](https://github.com/gtk-rs/gtk-rs-core) 0.22.11
- [gdk-pixbuf-sys](https://github.com/gtk-rs/gtk-rs-core) 0.22.9
- [gdk-sys](https://github.com/gtk-rs/gtk3-rs) 0.19.0
- [gdkwayland-sys](https://github.com/gtk-rs/gtk3-rs) 0.19.0
- [gdkx11](https://github.com/gtk-rs/gtk3-rs) 0.19.0
- [gdkx11-sys](https://github.com/gtk-rs/gtk3-rs) 0.19.0
- [gio](https://github.com/gtk-rs/gtk-rs-core) 0.22.11
- [gio-sys](https://github.com/gtk-rs/gtk-rs-core) 0.22.11
- [glib](https://github.com/gtk-rs/gtk-rs-core) 0.22.11
- [glib-macros](https://github.com/gtk-rs/gtk-rs-core) 0.22.11
- [glib-sys](https://github.com/gtk-rs/gtk-rs-core) 0.22.11
- [gobject-sys](https://github.com/gtk-rs/gtk-rs-core) 0.22.9
- [gtk](https://github.com/gtk-rs/gtk3-rs) 0.19.0
- [gtk-sys](https://github.com/gtk-rs/gtk3-rs) 0.19.0
- [gtk3-macros](https://github.com/gtk-rs/gtk3-rs) 0.19.0
- [http-body](https://github.com/hyperium/http-body) 1.1.0
- [http-body-util](https://github.com/hyperium/http-body) 0.1.5
- [hyper](https://github.com/hyperium/hyper) 1.13.1
- [hyper-util](https://github.com/hyperium/hyper-util) 0.1.22
- [ico](https://github.com/mdsteele/rust-ico) 0.6.0
- [infer](https://github.com/bojand/infer) 0.22.0
- [is-docker](https://github.com/TheLarkInn/is-docker) 0.2.0
- [is-wsl](https://github.com/TheLarkInn/is-wsl) 0.4.0
- [javascriptcore-rs](https://github.com/tauri-apps/javascriptcore-rs) 2.1.0
- [javascriptcore-rs-sys](https://github.com/tauri-apps/javascriptcore-rs) 2.1.0
- [libredox](https://gitlab.redox-os.org/redox-os/libredox.git) 0.1.25
- [memoffset](https://github.com/Gilnaa/memoffset) 0.9.1
- [mio](https://github.com/tokio-rs/mio) 1.2.6
- [new_debug_unreachable](https://github.com/mbrubeck/rust-debug-unreachable) 1.0.6
- [objc2](https://github.com/madsmtm/objc2) 0.6.5
- [objc2-encode](https://github.com/madsmtm/objc2) 4.1.0
- [objc2-foundation](https://github.com/madsmtm/objc2) 0.3.2
- [open](https://github.com/Byron/open-rs) 5.4.5
- [pango](https://github.com/gtk-rs/gtk-rs-core) 0.22.9
- [pango-sys](https://github.com/gtk-rs/gtk-rs-core) 0.22.11
- [phf](https://github.com/rust-phf/rust-phf) 0.14.0
- [phf_generator](https://github.com/rust-phf/rust-phf) 0.14.0
- [phf_macros](https://github.com/rust-phf/rust-phf) 0.14.0
- [phf_shared](https://github.com/rust-phf/rust-phf) 0.14.0
- [plist](https://github.com/ebarnard/rust-plist/) 1.10.5
- [precomputed-hash](https://github.com/emilio/precomputed-hash) 0.1.1
- [quick-xml](https://github.com/tafia/quick-xml) 0.42.0
- [redox_syscall](https://gitlab.redox-os.org/redox-os/syscall) 0.5.18
- [redox_users](https://gitlab.redox-os.org/redox-os/users) 0.5.3
- [rfd](https://github.com/PolyMeilex/rfd) 0.18.0
- [schemars](https://github.com/GREsau/schemars) 0.8.22
- [schemars_derive](https://github.com/GREsau/schemars) 0.8.22
- [simd-adler32](https://github.com/mcountryman/simd-adler32) 0.3.10
- [slab](https://github.com/tokio-rs/slab) 0.4.12
- [soup3](https://gitlab.gnome.org/World/Rust/soup3-rs) 0.9.0
- [soup3-sys](https://gitlab.gnome.org/World/Rust/soup3-rs) 0.9.0
- [strsim](https://github.com/rapidfuzz/strsim-rs) 0.11.1
- [synstructure](https://github.com/mystor/synstructure) 0.14.0
- [tokio](https://github.com/tokio-rs/tokio) 1.54.2
- [tokio-util](https://github.com/tokio-rs/tokio) 0.7.20
- [tower](https://github.com/tower-rs/tower) 0.5.3
- [tower-http](https://github.com/tower-rs/tower-http) 0.6.11
- [tower-layer](https://github.com/tower-rs/tower) 0.3.3
- [tower-service](https://github.com/tower-rs/tower) 0.3.3
- [tracing](https://github.com/tokio-rs/tracing) 0.1.45
- [tracing-attributes](https://github.com/tokio-rs/tracing) 0.1.32
- [tracing-core](https://github.com/tokio-rs/tracing) 0.1.37
- [try-lock](https://github.com/seanmonstar/try-lock) 0.2.5
- [uds_windows](https://github.com/haraldh/rust_uds_windows) 1.2.1
- [urlpattern](https://github.com/denoland/rust-urlpattern) 0.6.0
- [want](https://github.com/seanmonstar/want) 0.3.2
- [webkit2gtk](https://github.com/tauri-apps/webkit2gtk-rs) 3.1.0
- [webkit2gtk-sys](https://github.com/tauri-apps/webkit2gtk-rs) 3.1.0
- [webview2-com](https://github.com/wravery/webview2-rs) 0.39.1
- [webview2-com-macros](https://github.com/wravery/webview2-rs) 0.8.1
- [webview2-com-sys](https://github.com/wravery/webview2-rs) 0.39.1
- [winnow](https://github.com/winnow-rs/winnow) 1.0.5
- [x11](https://github.com/AltF02/x11-rs.git) 2.21.0
- [x11-dl](https://github.com/AltF02/x11-rs.git) 2.21.0
- [zbus](https://github.com/z-galaxy/zbus/) 5.19.0
- [zbus_macros](https://github.com/z-galaxy/zbus/) 5.19.0
- [zbus_names](https://github.com/z-galaxy/zbus/) 4.3.5
- [zcheapstr](https://github.com/z-galaxy/zcheapstr/) 1.4.0
- [zmij](https://github.com/dtolnay/zmij) 1.0.23
- [zvariant](https://github.com/z-galaxy/zbus/) 5.15.1
- [zvariant_derive](https://github.com/z-galaxy/zbus/) 5.15.1
- [zvariant_utils](https://github.com/z-galaxy/zbus/) 4.2.0

### MIT OR Apache-2.0 (194)

- [anyhow](https://github.com/dtolnay/anyhow) 1.0.105
- [async-broadcast](https://github.com/smol-rs/async-broadcast) 0.7.2
- [async-recursion](https://github.com/dcchut/async-recursion) 1.2.0
- [async-trait](https://github.com/dtolnay/async-trait) 0.1.92
- [base64](https://github.com/marshallpierce/rust-base64) 0.21.7
- [base64](https://github.com/marshallpierce/rust-base64) 0.23.1
- [bitflags](https://github.com/bitflags/bitflags) 2.13.2
- [block-buffer](https://github.com/RustCrypto/utils) 0.12.3
- [bumpalo](https://github.com/fitzgen/bumpalo) 3.20.4
- [camino](https://github.com/camino-rs/camino) 1.2.6
- [cargo-platform](https://github.com/rust-lang/cargo) 0.3.3
- [cfg-if](https://github.com/rust-lang/cfg-if) 1.0.5
- [chunked_transfer](https://github.com/frewsxcv/rust-chunked-transfer) 1.5.0
- [cookie](https://github.com/SergioBenitez/cookie-rs) 0.18.4
- [core-foundation](https://github.com/servo/core-foundation-rs) 0.10.1
- [core-foundation-sys](https://github.com/servo/core-foundation-rs) 0.8.7
- [core-graphics](https://github.com/servo/core-foundation-rs) 0.25.0
- [core-graphics-types](https://github.com/servo/core-foundation-rs) 0.2.0
- [cpufeatures](https://github.com/RustCrypto/utils) 0.3.2
- [crc32fast](https://github.com/srijs/rust-crc32fast) 1.5.6
- [crossbeam-channel](https://github.com/crossbeam-rs/crossbeam) 0.5.17
- [crossbeam-utils](https://github.com/crossbeam-rs/crossbeam) 0.8.23
- [crypto-common](https://github.com/RustCrypto/traits) 0.2.2
- [deranged](https://github.com/jhpratt/deranged) 0.5.9
- [digest](https://github.com/RustCrypto/traits) 0.11.3
- [dirs](https://codeberg.org/dirs/dirs-rs) 7.0.0
- [dirs-sys](https://github.com/dirs-dev/dirs-sys-rs) 0.5.0
- [displaydoc](https://github.com/yaahc/displaydoc) 0.2.7
- [dtoa](https://github.com/dtolnay/dtoa) 1.0.11
- [dyn-clone](https://github.com/dtolnay/dyn-clone) 1.0.20
- [embed_plist](https://github.com/nvzqz/embed-plist-rs) 1.2.2
- [enumflags2](https://github.com/meithecatte/enumflags2) 0.7.12
- [enumflags2_derive](https://github.com/meithecatte/enumflags2) 0.7.12
- [erased-serde](https://github.com/dtolnay/erased-serde) 0.4.12
- [errno](https://github.com/lambda-fairy/rust-errno) 0.3.15
- [fdeflate](https://github.com/image-rs/fdeflate) 0.3.7
- [field-offset](https://github.com/Diggsey/rust-field-offset) 0.3.7
- [flate2](https://github.com/rust-lang/flate2-rs) 1.1.11
- [form_urlencoded](https://github.com/servo/rust-url) 1.2.3
- [futures-channel](https://github.com/rust-lang/futures-rs) 0.3.34
- [futures-core](https://github.com/rust-lang/futures-rs) 0.3.34
- [futures-executor](https://github.com/rust-lang/futures-rs) 0.3.34
- [futures-io](https://github.com/rust-lang/futures-rs) 0.3.34
- [futures-macro](https://github.com/rust-lang/futures-rs) 0.3.34
- [futures-sink](https://github.com/rust-lang/futures-rs) 0.3.34
- [futures-task](https://github.com/rust-lang/futures-rs) 0.3.34
- [futures-util](https://github.com/rust-lang/futures-rs) 0.3.34
- [getrandom](https://github.com/rust-random/getrandom) 0.2.17
- [getrandom](https://github.com/rust-random/getrandom) 0.3.4
- [getrandom](https://github.com/rust-random/getrandom) 0.4.4
- [glob](https://github.com/rust-lang/glob) 0.3.4
- [hashbrown](https://github.com/rust-lang/hashbrown) 0.12.3
- [hashbrown](https://github.com/rust-lang/hashbrown) 0.17.2
- [heck](https://github.com/withoutboats/heck) 0.5.0
- [hermit-abi](https://github.com/hermit-os/hermit-rs) 0.5.3
- [hex](https://github.com/KokaKiwi/rust-hex) 0.4.3
- [html5ever](https://github.com/servo/html5ever) 0.40.1
- [http](https://github.com/hyperium/http) 1.6.0
- [httparse](https://github.com/seanmonstar/httparse) 1.10.1
- [httpdate](https://github.com/pyfisch/httpdate) 1.0.4
- [hybrid-array](https://github.com/RustCrypto/hybrid-array) 0.4.16
- [idna](https://github.com/servo/rust-url/) 1.1.0
- [image](https://github.com/image-rs/image) 0.25.10
- [ipnet](https://github.com/krisprice/ipnet) 2.12.3
- [itoa](https://github.com/dtolnay/itoa) 1.0.19
- [jni-sys](https://github.com/jni-rs/jni-sys) 0.3.1
- [jni-sys](https://github.com/jni-rs/jni-sys) 0.4.1
- [jni-sys-macros](https://github.com/jni-rs/jni-sys) 0.4.1
- [js-sys](https://github.com/wasm-bindgen/wasm-bindgen/tree/master/crates/js-sys) 0.3.107
- [jsonptr](https://github.com/chanced/jsonptr) 0.8.2
- [keyboard-types](https://github.com/pyfisch/keyboard-types) 0.7.0
- [keyboard-types](https://github.com/rust-windowing/keyboard-types) 0.8.3
- [libc](https://github.com/rust-lang/libc) 0.2.191
- [lock_api](https://github.com/Amanieu/parking_lot) 0.4.14
- [log](https://github.com/rust-lang/log) 0.4.35
- [markup5ever](https://github.com/servo/html5ever) 0.40.0
- [mime](https://github.com/hyperium/mime) 0.3.18
- [ndk](https://github.com/rust-mobile/ndk) 0.9.0
- [ndk-context](https://github.com/rust-windowing/android-ndk-rs) 0.1.1
- [ndk-sys](https://github.com/rust-mobile/ndk) 0.6.0+11769913
- [num-conv](https://github.com/jhpratt/num-conv) 0.2.2
- [num-traits](https://github.com/rust-num/num-traits) 0.2.19
- [once_cell](https://github.com/matklad/once_cell) 1.21.4
- [ordered-stream](https://github.com/z-galaxy/ordered-stream) 0.2.1
- [parking_lot](https://github.com/Amanieu/parking_lot) 0.12.5
- [parking_lot_core](https://github.com/Amanieu/parking_lot) 0.9.12
- [percent-encoding](https://github.com/servo/rust-url/) 2.3.2
- [piper](https://github.com/smol-rs/piper) 0.2.5
- [png](https://github.com/image-rs/image-png) 0.18.1
- [powerfmt](https://github.com/jhpratt/powerfmt) 0.2.1
- [proc-macro-crate](https://github.com/bkchr/proc-macro-crate) 3.5.0
- [proc-macro2](https://github.com/dtolnay/proc-macro2) 1.0.107
- [quote](https://github.com/dtolnay/quote) 1.0.47
- [regex](https://github.com/rust-lang/regex) 1.13.2
- [regex-automata](https://github.com/rust-lang/regex) 0.4.19
- [regex-syntax](https://github.com/rust-lang/regex) 0.8.12
- [reqwest](https://github.com/seanmonstar/reqwest) 0.13.5
- [rustls-pki-types](https://github.com/rustls/pki-types) 1.16.0
- [rustversion](https://github.com/dtolnay/rustversion) 1.0.23
- [scopeguard](https://github.com/bluss/scopeguard) 1.2.0
- [semver](https://github.com/dtolnay/semver) 1.0.28
- [serde](https://github.com/serde-rs/serde) 1.0.230
- [serde_core](https://github.com/serde-rs/serde) 1.0.230
- [serde_derive](https://github.com/serde-rs/serde) 1.0.230
- [serde_derive_internals](https://github.com/serde-rs/serde) 0.29.1
- [serde_json](https://github.com/serde-rs/json) 1.0.157
- [serde_repr](https://github.com/dtolnay/serde-repr) 0.1.21
- [serde_spanned](https://github.com/toml-rs/toml) 1.1.3
- [serde_with](https://github.com/jonasbb/serde_with/) 3.25.0
- [serde_with_macros](https://github.com/jonasbb/serde_with/) 3.25.0
- [serde-untagged](https://github.com/dtolnay/serde-untagged) 0.1.9
- [serialize-to-javascript](https://github.com/chippers/serialize-to-javascript) 0.1.2
- [serialize-to-javascript-impl](https://github.com/chippers/serialize-to-javascript) 0.1.2
- [servo_arc](https://github.com/servo/stylo) 0.5.0
- [sha2](https://github.com/RustCrypto/hashes) 0.11.3
- [signal-hook-registry](https://github.com/vorner/signal-hook) 1.4.9
- [siphasher](https://github.com/jedisct1/rust-siphash) 1.0.5
- [smallvec](https://github.com/smallvec/smallvec) 1.16.7
- [socket2](https://github.com/rust-lang/socket2) 0.6.7
- [stable_deref_trait](https://github.com/storyyeller/stable_deref_trait) 1.2.1
- [string_cache](https://github.com/servo/string-cache) 0.11.0
- [swift-rs](https://github.com/Brendonovich/swift-rs) 1.0.9
- [syn](https://github.com/dtolnay/syn) 2.0.119
- [syn](https://github.com/dtolnay/syn) 3.0.10
- [tao-macros](https://github.com/tauri-apps/tao) 0.1.4
- [tempfile](https://github.com/Stebalien/tempfile) 3.27.0
- [tendril](https://github.com/servo/html5ever) 0.5.1
- [thiserror](https://github.com/dtolnay/thiserror) 1.0.69
- [thiserror](https://github.com/dtolnay/thiserror) 2.0.21
- [thiserror-impl](https://github.com/dtolnay/thiserror) 1.0.69
- [thiserror-impl](https://github.com/dtolnay/thiserror) 2.0.21
- [time](https://github.com/time-rs/time) 0.3.55
- [time-core](https://github.com/time-rs/time) 0.1.9
- [time-macros](https://github.com/time-rs/time) 0.2.32
- [tiny_http](https://github.com/tiny-http/tiny-http) 0.12.0
- [toml](https://github.com/toml-rs/toml) 1.2.3+spec-1.1.0
- [toml_datetime](https://github.com/toml-rs/toml) 1.1.3+spec-1.1.0
- [toml_edit](https://github.com/toml-rs/toml) 0.25.22+spec-1.1.0
- [toml_parser](https://github.com/toml-rs/toml) 1.1.7+spec-1.1.0
- [toml_writer](https://github.com/toml-rs/toml) 1.2.0+spec-1.1.0
- [tray-icon](https://github.com/tauri-apps/tray-icon) 0.27.0
- [typeid](https://github.com/dtolnay/typeid) 1.0.3
- [typenum](https://github.com/paholg/typenum) 1.20.1
- [unicode-segmentation](https://github.com/unicode-rs/unicode-segmentation) 1.14.0
- [ureq](https://github.com/algesten/ureq) 3.6.0
- [ureq-proto](https://github.com/algesten/ureq-proto) 0.7.2
- [url](https://github.com/servo/rust-url) 2.5.9
- [utf8-zero](https://github.com/algesten/utf8-zero) 0.8.1
- [wasm-bindgen](https://github.com/wasm-bindgen/wasm-bindgen) 0.2.130
- [wasm-bindgen-futures](https://github.com/wasm-bindgen/wasm-bindgen/tree/master/crates/futures) 0.4.80
- [wasm-bindgen-macro](https://github.com/wasm-bindgen/wasm-bindgen/tree/master/crates/macro) 0.2.130
- [wasm-bindgen-macro-support](https://github.com/wasm-bindgen/wasm-bindgen/tree/main/crates/macro-support) 0.2.130
- [wasm-bindgen-shared](https://github.com/wasm-bindgen/wasm-bindgen/tree/master/crates/shared) 0.2.130
- [wasm-streams](https://github.com/MattiasBuelens/wasm-streams/) 0.5.0
- [web_atoms](https://github.com/servo/html5ever) 0.3.0
- [web-sys](https://github.com/wasm-bindgen/wasm-bindgen/tree/master/crates/web-sys) 0.3.107
- [web-time](https://github.com/daxpedda/web-time) 1.1.0
- [windows](https://github.com/microsoft/windows-rs) 0.62.2
- [windows_aarch64_gnullvm](https://github.com/microsoft/windows-rs) 0.42.2
- [windows_aarch64_gnullvm](https://github.com/microsoft/windows-rs) 0.52.6
- [windows_aarch64_msvc](https://github.com/microsoft/windows-rs) 0.42.2
- [windows_aarch64_msvc](https://github.com/microsoft/windows-rs) 0.52.6
- [windows_i686_gnu](https://github.com/microsoft/windows-rs) 0.42.2
- [windows_i686_gnu](https://github.com/microsoft/windows-rs) 0.52.6
- [windows_i686_gnullvm](https://github.com/microsoft/windows-rs) 0.52.6
- [windows_i686_msvc](https://github.com/microsoft/windows-rs) 0.42.2
- [windows_i686_msvc](https://github.com/microsoft/windows-rs) 0.52.6
- [windows_x86_64_gnu](https://github.com/microsoft/windows-rs) 0.42.2
- [windows_x86_64_gnu](https://github.com/microsoft/windows-rs) 0.52.6
- [windows_x86_64_gnullvm](https://github.com/microsoft/windows-rs) 0.42.2
- [windows_x86_64_gnullvm](https://github.com/microsoft/windows-rs) 0.52.6
- [windows_x86_64_msvc](https://github.com/microsoft/windows-rs) 0.42.2
- [windows_x86_64_msvc](https://github.com/microsoft/windows-rs) 0.52.6
- [windows-collections](https://github.com/microsoft/windows-rs) 0.3.2
- [windows-core](https://github.com/microsoft/windows-rs) 0.62.2
- [windows-future](https://github.com/microsoft/windows-rs) 0.3.2
- [windows-implement](https://github.com/microsoft/windows-rs) 0.60.2
- [windows-interface](https://github.com/microsoft/windows-rs) 0.59.3
- [windows-link](https://github.com/microsoft/windows-rs) 0.101.0
- [windows-link](https://github.com/microsoft/windows-rs) 0.2.1
- [windows-numerics](https://github.com/microsoft/windows-rs) 0.3.1
- [windows-result](https://github.com/microsoft/windows-rs) 0.4.1
- [windows-strings](https://github.com/microsoft/windows-rs) 0.5.1
- [windows-sys](https://github.com/microsoft/windows-rs) 0.101.0
- [windows-sys](https://github.com/microsoft/windows-rs) 0.45.0
- [windows-sys](https://github.com/microsoft/windows-rs) 0.52.0
- [windows-sys](https://github.com/microsoft/windows-rs) 0.59.0
- [windows-sys](https://github.com/microsoft/windows-rs) 0.61.2
- [windows-targets](https://github.com/microsoft/windows-rs) 0.42.2
- [windows-targets](https://github.com/microsoft/windows-rs) 0.52.6
- [windows-threading](https://github.com/microsoft/windows-rs) 0.2.1
- [windows-version](https://github.com/microsoft/windows-rs) 0.1.7
- [x11rb](https://github.com/psychon/x11rb) 0.13.2
- [x11rb-protocol](https://github.com/psychon/x11rb) 0.13.2

### MIT OR Apache-2.0 OR LGPL-2.1-or-later (2)

- [r-efi](https://github.com/r-efi/r-efi) 5.3.0
- [r-efi](https://github.com/r-efi/r-efi) 7.2.0

### MIT OR Apache-2.0 OR Zlib (2)

- [raw-window-handle](https://github.com/rust-windowing/raw-window-handle) 0.6.2
- [xkeysym](https://github.com/notgull/xkeysym) 0.2.1

### MIT OR Zlib OR Apache-2.0 (2)

- [miniz_oxide](https://github.com/Frommi/miniz_oxide/tree/master/miniz_oxide) 0.8.9
- [miniz_oxide](https://github.com/Frommi/miniz_oxide/tree/master/miniz_oxide) 0.9.1

### MIT/Apache-2.0 (9)

- [foreign-types](https://github.com/sfackler/foreign-types) 0.5.0
- [foreign-types-macros](https://github.com/sfackler/foreign-types) 0.2.4
- [foreign-types-shared](https://github.com/sfackler/foreign-types) 0.3.1
- [ident_case](https://github.com/TedDriggs/ident_case) 1.0.1
- [jni](https://github.com/jni-rs/jni-rs) 0.21.1
- [json-patch](https://github.com/idubrov/json-patch) 5.0.0
- [winapi](https://github.com/retep998/winapi-rs) 0.3.9
- [winapi-i686-pc-windows-gnu](https://github.com/retep998/winapi-rs) 0.4.0
- [winapi-x86_64-pc-windows-gnu](https://github.com/retep998/winapi-rs) 0.4.0

### MPL-2.0 (5)

- [cssparser](https://github.com/servo/rust-cssparser) 0.38.0
- [cssparser-macros](https://github.com/servo/rust-cssparser) 0.7.1
- [dtoa-short](https://github.com/upsuper/dtoa-short) 0.3.5
- [option-ext](https://github.com/soc/option-ext.git) 0.2.0
- [selectors](https://github.com/servo/stylo) 0.41.0

### Unicode-3.0 (18)

- [icu_collections](https://github.com/unicode-org/icu4x) 2.4.0
- [icu_locale_core](https://github.com/unicode-org/icu4x) 2.4.0
- [icu_normalizer](https://github.com/unicode-org/icu4x) 2.4.0
- [icu_normalizer_data](https://github.com/unicode-org/icu4x) 2.4.0
- [icu_properties](https://github.com/unicode-org/icu4x) 2.4.0
- [icu_properties_data](https://github.com/unicode-org/icu4x) 2.4.0
- [icu_provider](https://github.com/unicode-org/icu4x) 2.4.0
- [litemap](https://github.com/unicode-org/icu4x) 0.8.3
- [potential_utf](https://github.com/unicode-org/icu4x) 0.1.6
- [tinystr](https://github.com/unicode-org/icu4x) 0.8.5
- [writeable](https://github.com/unicode-org/icu4x) 0.6.4
- [yoke](https://github.com/unicode-org/icu4x) 0.8.4
- [yoke-derive](https://github.com/unicode-org/icu4x) 0.8.4
- [zerofrom](https://github.com/unicode-org/icu4x) 0.1.8
- [zerofrom-derive](https://github.com/unicode-org/icu4x) 0.1.8
- [zerotrie](https://github.com/unicode-org/icu4x) 0.2.5
- [zerovec](https://github.com/unicode-org/icu4x) 0.11.9
- [zerovec-derive](https://github.com/unicode-org/icu4x) 0.11.7

### Unlicense OR MIT (5)

- [aho-corasick](https://github.com/BurntSushi/aho-corasick) 1.1.5
- [byteorder](https://github.com/BurntSushi/byteorder) 1.5.1
- [byteorder-lite](https://github.com/image-rs/byteorder-lite) 0.1.0
- [memchr](https://github.com/BurntSushi/memchr) 2.8.4
- [winapi-util](https://github.com/BurntSushi/winapi-util) 0.1.11

### Unlicense/MIT (2)

- [same-file](https://github.com/BurntSushi/same-file) 1.0.6
- [walkdir](https://github.com/BurntSushi/walkdir) 2.5.1

### Zlib (2)

- [foldhash](https://github.com/orlp/foldhash) 0.2.0
- [zlib-rs](https://github.com/trifectatechfoundation/zlib-rs) 0.6.10

### Zlib OR Apache-2.0 OR MIT (17)

- [bytemuck](https://github.com/Lokathor/bytemuck) 1.25.2
- [dispatch2](https://github.com/madsmtm/objc2) 0.3.1
- [objc2-app-kit](https://github.com/madsmtm/objc2) 0.3.2
- [objc2-cloud-kit](https://github.com/madsmtm/objc2) 0.3.2
- [objc2-core-data](https://github.com/madsmtm/objc2) 0.3.2
- [objc2-core-foundation](https://github.com/madsmtm/objc2) 0.3.2
- [objc2-core-graphics](https://github.com/madsmtm/objc2) 0.3.2
- [objc2-core-image](https://github.com/madsmtm/objc2) 0.3.2
- [objc2-core-location](https://github.com/madsmtm/objc2) 0.3.2
- [objc2-core-text](https://github.com/madsmtm/objc2) 0.3.2
- [objc2-exception-helper](https://github.com/madsmtm/objc2) 0.1.1
- [objc2-io-surface](https://github.com/madsmtm/objc2) 0.3.2
- [objc2-quartz-core](https://github.com/madsmtm/objc2) 0.3.2
- [objc2-ui-kit](https://github.com/madsmtm/objc2) 0.3.2
- [objc2-uniform-type-identifiers](https://github.com/madsmtm/objc2) 0.3.2
- [objc2-user-notifications](https://github.com/madsmtm/objc2) 0.3.2
- [objc2-web-kit](https://github.com/madsmtm/objc2) 0.3.2
