# DESIGN.md — Crypto Inheritance Vault (Casa Editorial Taste Rules)

Aturan selera desain khusus untuk proyek `crypto-inheritance-vault`. Setiap aturan di bawah berasal langsung dari koreksi dan persetujuan pemilik proyek.

---

## Layout

- **Navbar atas selalu statis dan simetris 3-zona (`grid-cols-[1fr_auto_1fr]`), jangan pernah mengecil menjadi Dynamic Island saat halaman di-scroll.**
  Why: Menjaga tampilan tetap tenang, simetris seperti Casa, dan mencegah navigasi bergeser atau menyempit saat berpindah antara Brankas Saya, Buat Brankas, dan Portal Ahli Waris.
  <!-- 2026-11-24: "aku tidka pengen lagi pake dynamic island ... ingin seperti web Casa: pas, simetris" -->

---

## Motion

- **Kontrol di sebelah teks bilingual (seperti tombol EN/ID di navbar) wajib memakai lebar stabil (`0px` layout shift) pada elemen tetangganya dan animasi pill geser berbasis CSS GPU `transform: translateX`, bukan Framer Motion `layoutId` main-thread.**
  Why: Pergeseran lebar tombol di sebelahnya (`Connect Wallet` vs `Hubungkan Dompet`) membuat posisi tombol EN/ID ikut melompat saat diklik dan terasa nyangkut/stuck; memisahkan `WagmiProvider` dan memakai `translateX` menjaga transisi mulus 60fps tanpa geser.
  <!-- 2026-11-24: "ketika gw click atau ganti bahasa dari EN to ID atau dari ID to EN gw merasa kayak gk smooth gitu kayak ada stuck gitu" -->

---

## Typography

- **Countdown dengan sisa waktu `> 1 hari` hanya menampilkan Hari & Jam (tanpa detik tiap 1s); gunakan `NumberFlow` (`@number-flow/react`) dengan `tabular-nums` dan tampilkan detik bergulir halus hanya saat `< 1 jam` (termasuk Demo Testnet 2 menit).**
  Why: Saat angka detik/waktu berganti secara mentah tiap detik, seluruh halaman terasa ikut bergerak patah-patah sendiri dan bikin pusing padahal hanya detiknya yang berubah.
  <!-- 2026-11-24: "ketika detik berganti itu yang aku rasakan pada web itu kayak tiba tiba web nya gerak patah gitu ... seperti web nya gerak sendiri padahal kan yang gerak itu cuman detik nya" -->

- **Modal Connect Wallet (RainbowKit) wajib memakai judul `Instrument Serif` (`font-weight: 400`, `26px` di layar utama & `24px` di sub-halaman `What is a Wallet?` / `Get a Wallet`), daftar nama wallet `Geist` medium minimalis (`font-weight: 500`, `14px`) dengan scrollbar tipis, sub-label status `Recent` / `Terkini` lebih kecil (`11px`) warna hijau jade `#156E66` (`margin-top: 2px`), dan subjudul baris wallet `11.5px` muted `#787368`; hindari font tebal `700–800` bawaan.**
  Why: Font yang terlalu tebal tidak menyatu dengan nuansa minimalis Casa, dan sub-label `Recent` yang seukuran/sewarna dengan nama wallet bisa membuat user salah mengira nama wallet berubah menjadi `Rabby Wallet Recent`.
  <!-- 2026-11-24: "daftar daftar wallet itu ... ganti jadi yang lebih minimalis kayak khas font pada Casa"; "kata kata Recent itu coba beda in ... takutnya user salah sangka nama wallet Rabby Wallet ganti menjadi Rabby Wallet Recent" -->

---

## Components

- **Jangan pakai `<select>` native OS; semua dropdown wajib memakai komponen custom Casa (`src/components/ui/select.tsx`) dengan kotak menu membulat (`12px`), border `#DDD8CC`, hover krem hangat `#F5F3EE`, centang jade `#156E66`, dan animasi buka-tutup halus sesuai arah.**
  Why: Popup `<select>` bawaan Windows memaksa kotak bersudut siku tajam dengan highlight biru mencolok sehingga tidak senada dengan kotak trigger membulat bergaya Casa.
  <!-- 2026-11-24: "yang aku tidak suka adalah bagian kotak pada bagian bawahnya ketika user click kata hari ... kotak nya beda ketika di click user aku merasa tidak sama dan jelek" -->

- **Override CSS RainbowKit wajib membatasi styling baris wallet ke `button:not([type="button"]):not([aria-label="Close"])` agar tombol CTA gelap (`Get a Wallet`) tetap gelap dan terbaca saat di-hover; selalu isi `appInfo.learnMoreUrl` dengan halaman aktif (`https://ethereum.org/wallets/` & `https://ethereum.org/id/wallets/`), sejajarkan tombol `<` Back bulat `28×28` dengan tombol `×` Close, dan jaga jarak baris `Get a Wallet` agar teks footer bawah tidak terpotong.**
  Why: Selector hover yang terlalu luas menimpa tombol gelap `Get a Wallet` menjadi putih polos saat di-hover, URL bawaan `learn.rainbow.me` sudah `404`, dan spasi bawaan `Get a Wallet` memotong footer bawah.
  <!-- 2026-11-24: "hover 'Get A Wallet' jadi putih ... click 'Learn More' 404 ... 'Get A Wallet' kurang simetris & tidak rapih" -->

---

## Interaction

- **Jangan pernah panggil `scrollIntoView` saat berpindah step/tab (`CasaStepper`, tombol Lanjutkan/Kembali); kunci tinggi minimum seragam pada body kartu multi-step (mis. `sm:min-h-[668px]` di `CreateVaultForm`, `md:min-h-[340px]` di `VaultCard`) dan selalu pasang `scrollbar-gutter: stable` pada `html`.**
  Why: Auto-scroll dan perbedaan tinggi antar step membuat layar lompat sendiri dan menjauhkan tombol step dari kursor, padahal kontrol scroll seharusnya 100% di tangan user.
  <!-- 2026-11-24: "ketika aku click bergesaer gerser pada bagian 01 Deposit & Timer, 02 Beneficiaries, 03 Review & Deploy ... posisi layar pada web ku otomatis bergeser" -->

- **Saat overlay Radix (`Select`, `Dialog`) mengaktifkan `body[data-scroll-locked]`, wajib pertahankan scrollbar tetap tampil tanpa kompensasi ganda lewat `html body[data-scroll-locked] { overflow: visible !important; margin-right: 0 !important; padding-right: 0 !important; }` bersama `html { scrollbar-gutter: stable; }`.**
  Why: Menyembunyikan scrollbar (`15px`) sambil menambah `margin-right` bentrok dengan `scrollbar-gutter: stable`, membuat scrollbar kedip hilang-muncul dan menggeser seluruh web `7.5px` saat dropdown dibuka/ditutup.
  <!-- 2026-11-25: "ketika aku click kotak 'Hari' web nya tiba tiba bergeser & scrollbar kanan tiba tiba hilang" -->

---

## Color

- **Status brankas `Claimable` (badge, dot, dan cincin radial) wajib memakai palet Charcoal hangat Casa (`#1C1B18` di atas latar `#F2EFE9`, border `#1C1B18/18`), bukan ungu/biru neon (`indigo` `#3730A3`/`#4F46E5`); jaga palet 4 status tetap hangat (`Active` jade `#156E66`, `Grace Period` amber `#B45309`, `Claimable` charcoal `#1C1B18`, `Terminated` abu linen `#6F6B62`).**
  Why: Warna ungu/biru terang bentrok dengan tema hangat Casa; charcoal hangat lebih tenang, serasi dengan tombol utama, dan tetap jelas berbeda dari status hijau & amber.
  <!-- 2026-11-25: "Betul soal warna ungu/biru pada ● Claimable (dan cincin OPEN) — ingin diganti warna yang lebih menyatu dengan tema hangat Casa" -> "Charcoal / Hitam Hangat Casa (#1C1B18, latar krem #F2EFE9)" -->
