# วันวานริมแม่กลอง · Ratchaburi 2014

เกม Open World 3D-Pixel ออนไลน์บรรยากาศวัยเด็กไทยยุค 2010–2020 ในตัวเมืองราชบุรี (หอนาฬิการาชบุรี, เขื่อนรัฐประชาพัฒนา, แม่น้ำแม่กลอง, ประติมากรรมโอ่งมังกรยักษ์พ่นน้ำ, ตลาดเก่าโคยกี๊, ถนนวรเดช และลานสนามหญ้า) พัฒนาเซิร์ฟเวอร์มัลติเพลเยอร์ด้วย **Rust** (Zero-dependency `std` HTTP + RFC 6455 WebSocket) และหน้าเว็บ 3D ด้วย **Three.js** พร้อมเพลงกล่องดนตรี (**Music Box**) สังเคราะห์สดผ่าน Web Audio API

## ฟีเจอร์ในต้นแบบปัจจุบัน
- **เซิร์ฟเวอร์มัลติเพลเยอร์ภาษา Rust แท้ (`src/main.rs`):** คอมไพล์ได้ทันทีโดยไม่ต้องพึ่งไลบรารีภายนอก รองรับผู้เล่นหลายคนเชื่อมต่อผ่าน WebSocket (`/ws`) และเห็นการเคลื่อนไหว จักรยาน อีโมต และแชทบับเบิลของกันและกันแบบเรียลไทม์
- **ฉากตัวเมืองราชบุรี 3D-Pixel (`docs/js/world.js`):** หอนาฬิการาชบุรีที่เข็มนาฬิกาเดินตามเวลาจริง, โอ่งมังกรยักษ์พ่นน้ำริมแม่กลอง, ศาลาริมน้ำ, ตึกแถวถนนวรเดชและตู้ไข่หมุนร้านโชห่วย, รถเข็นไอติม, สะพานจุฬาลงกรณ์ และของเล่นความทรงจำยุค 2010–2020 จำนวน 6 ชิ้น
- **รองรับทั้งคอมพิวเตอร์และโทรศัพท์มือถือ:** คอมใช้ `WASD` / ลูกศร, `Space` กระโดด, `B` ปั่นจักรยาน, `Q/E` หรือลากเมาส์หมุนกล้อง / มือถือมีจอยสติ๊กสัมผัสและปุ่มกดคลาสสิค
- **เพลงพื้นหลังแนว Music Box (`docs/js/musicbox.js`):** เล่นวนนุ่มนวล ปรับระดับเสียงและเปิด/ปิดได้ตลอดเวลา

## วิธีรันบนเครื่อง (Rust Server + เว็บเกม)
1. ติดตั้ง Rust หากยังไม่มี (`https://rustup.rs`)
2. รันเซิร์ฟเวอร์:
   ```bash
   cargo run --release
   ```
3. เปิดเบราว์เซอร์ไปที่ `http://127.0.0.1:8080` (เปิด 2 แท็บหรือเข้าจากมือถือใน Wi-Fi เดียวกันผ่าน IP เครื่องคอม เพื่อทดสอบออนไลน์พร้อมกัน)

## วิธีขึ้นเว็บด้วย GitHub Pages
1. อัปโหลดโฟลเดอร์นี้ขึ้น GitHub Repository ของคุณ
2. ไปที่ **Settings → Pages → Build and deployment** เลือก Branch `main` และโฟลเดอร์ **`/docs`** แล้วกด Save
3. หน้าเว็บจะเปิดเล่นได้ทันทีทั้งบนคอมและมือถือ:
   - หากยังไม่ได้โฮสต์เซิร์ฟเวอร์ Rust ภายนอก เกมจะสลับเป็นโหมดซิงก์หลายแท็บในเครื่อง (`BroadcastChannel`) ให้อัตโนมัติ
   - หากนำ `src/main.rs` ไปรันบนเซิร์ฟเวอร์ออนไลน์ (เช่น Fly.io / Render / Railway โดยตั้ง `PORT`) สามารถใส่ลิงก์ `wss://...` ในปุ่มสถานะมุมขวาบน หรือต่อท้าย URL ด้วย `?ws=wss://your-server/ws` เพื่อเล่นออนไลน์ข้ามเครื่องได้ทันที

## V4 — ชุมชนตามซอยและร้านร่มไม้

- ร้านหน้าซอย 8 ร้านใน 4 ย่าน มีเมนูท้องถิ่นและคนในชุมชนใหม่ 13 คน รวมคู่ช่วยขายของ น้าสาวดาและน้าชายเอก สนทนาด้วยบทตอบสำรองเฉพาะตัว
- ร้านสะดวกซื้อร่มไม้ ขนาดประมาณ 13.4 × 12.6 เมตร อยู่ซอยร่มไม้ ห่างหอนาฬิกาตามถนนหลัก 126 เมตร เดินเลี้ยวซ้ายเข้าซอย (กดปุ่ม “ร้านชุมชน” เพื่อดูคำแนะนำ) ตัวอาคารเป็นงานจำลองในสเกลเมตร ไม่ใช่แบบสำรวจร้านจริง
- เข้าใกล้ชั้นวาง กด E หรือแตะรายการ/สินค้า; กด R หรือ “เลือกชิ้นถัดไป” เพื่อเปลี่ยนสินค้า หยิบได้ทีละชิ้นจากสต็อกจำลอง 329 ชิ้น 32 แบบ จัดตะกร้า คืนของ และไปเคาน์เตอร์คิดเงินเพื่อรับใบเสร็จ/ของที่ซื้อ สต็อกและตะกร้าเป็นของแต่ละผู้เล่น ไม่ใช้เงินจริงและยังไม่บันทึกข้ามเซสชัน
- ทดสอบ: `node --test tests/*.test.mjs` (ใช้ตัวจำลอง texture สำหรับทดสอบเส้นทางและสินค้า) และ `cargo test --locked`. เซิร์ฟเวอร์และระบบผู้เล่นหลายคนเดิมยังใช้ได้

### ป้ายร้านไทยแบบมีมิติ
ป้ายใช้แบบอักษรไทย Charm, Sriracha, Pridi และ Bai Jamjuree ที่บรรจุในเกมพร้อมใบอนุญาต OFL 1.1 ไม่ต้องเรียกเว็บภายนอก ป้ายแบ่งตามรูปแบบร้าน เช่น ป้ายไม้ลงสี ป้ายเคลือบแดง ป้ายโลหะ และป้ายสว่าง พร้อมลายวัสดุและ bump map ให้ตัวอักษรรับแสงจริง

## V5 — ชีวิตประจำวันแบบสบาย ๆ
- HUD แสดงความอิ่ม ความชุ่มน้ำ ปวดปัสสาวะ ปวดขับถ่าย และเงินในเกม ฿100 เริ่มต้น ปรับเพศตัวละครจากหน้าเข้าเกมหรือ HUD ได้ (นอกห้องน้ำ) ไม่ต้องให้ข้อมูลเพศจริงของผู้เล่น
- ซื้ออาหารตามราคาบนเมนู แล้วถือไปนั่งที่โต๊ะหรือเดินไปที่อื่น กด **G** / แตะปุ่มกินดื่ม หรือ **E** เมื่อนั่งพร้อมอาหาร เงินหักเมื่อซื้อ ไม่ใช่เมื่อกิน เกจเพิ่มเมื่อกิน/ดื่มเสร็จ ของที่ซื้อร้านร่มไม้เรียกได้จาก HUD และกิน/ดื่มนอกร้านได้
- ห้องน้ำแยกตัวละครชายหญิงที่ริมแม่น้ำและหน้าโรบินสัน เดินไปที่ประตูตามเพศที่เลือก กด **E**/แตะ เพื่อเริ่มลำดับประตูปิด–ใช้ห้องน้ำแบบมีฉากกั้น–ชักโครก–ล้างมือ–ออก หากเข้าผิดฝั่งจะไม่ผ่านและมีคำเตือน
- ไปยังป้ายงานและกด **J**/แตะ หรือกดหางานจาก HUD เพื่อดู 6 อาชีพ งานแต่ละกะต้องทำครบทุกขั้นและนับครบ **45 วินาทีจริง = 1 ชั่วโมงงานในเกม** ได้ **฿43.38** (อัตราจำลอง 347/8 ปัดเป็นสตางค์) ออกกลางกะไม่ได้ค่าจ้าง หรือออกนอกพื้นที่จะหยุดนับและยกเลิกหลัง 10 วินาที
- เกจลดเมื่อเล่นและลดเร็วขึ้นเมื่อออกแรง ปวดปัสสาวะ/ขับถ่ายเพิ่มตามเวลาและอาหาร ไม่ตาย ไม่เสียของจากเกจต่ำ มีผลให้เคลื่อนที่ช้าลงเล็กน้อย แก้ค่าต่าง ๆ ได้ที่ `docs/js/life-v5.js` และ `docs/js/jobs-v5.js`
- เงินและเกจของแต่ละผู้เล่นจัดเก็บในเบราว์เซอร์เฉพาะเครื่อง (ไม่มีการชำระเงินจริงหรือบัญชีกลาง) ไม่มีการลดเกจขณะออฟไลน์

### V7 · Option C Soft Anime player avatars (local candidate)

The selected male and female Blender-sculpted Option C GLB files are included unchanged in `docs/assets/avatars/`. The client uses their original geometry and material colors, caches both models, batches geometry by material (15 batches per character), and applies a 16-bone articulated skin at runtime. This preserves the selected appearance in the neutral pose, while supporting walking, cycling with pedal/handle contact, tandem passenger posture, dining, held food, and existing service/life poses. Shirt swatches tint only the inner shirt; the default swatch restores the original asset color. Gender selection is synchronized in the existing Rust WebSocket protocol, with the default male for older clients and validation of male/female values. The scene's established elderly and vendor NPC models remain unchanged. These source GLBs are static; the rig is generated by `avatar-v7.js` when loaded, not by baked animation clips.

Local verification: `node --test tests/*.mjs` and `cargo test --offline`; actual browser and local two-client WebSocket checks are recorded separately. Physical mobile-device performance and remote deployment have not been verified in this local candidate.

### V8 · Community foundation (local candidate, public economy not activated)

- Keep the selected V7 Soft Anime assets and all existing offline simulation, city, camera, dining, job, bicycle, and HUD features. The wallet is visibly marked as local browser-only money, unavailable for online trade.
- Open สมุดเที่ยว → สมุดตราเมือง: three real landmark routes with 12 local-only collectible stamps; six checkpoint bicycle event (220 m), local personal best; nearby player session invitations with accept/decline and groups up to four.
- Real shared, no-currency river cleanup: five distinct reachable spots, server confirms each credit once per connection/spot, global goal ten contributions and twenty-minute rounds. Offline practice is separate. Session groups and event scores are deliberately not persistent identity or anti-cheat-grade rewards yet.
- WebSocket protocol 2: 10 Hz coalesced snapshots, AOI entrance 125 m / exit 155 m, global online count, bounded per-client writers and dedicated social/community events. Compatible with earlier clients/servers where supported. Movement is still client-reported and cannot authorize economic rewards. Connection-cap is not certified CCU.
- Cache identical name-label and appearance updates, reduce repeated UI writes and unused allocations, conservative distant-avatar animation culling, and read-only `window.__GAME_DEBUG__.getPerf()` reports rolling frame-time p50/p95/p99, hitches, CPU submission timing, draw/resource counts, visible remote counts and WebGL context events. No global graphics reduction. Real device validation still required.
- `db/` contains PostgreSQL migration and sequential/concurrent tests for the server-authoritative economy, with role separation, ledger, idempotent operations, reservations and atomic trade settlement. Independently tested on disposable PostgreSQL 17.12; see `db/README.md`. No persistent economy is enabled without a verified, linked authentication system, Rust-to-DB adapter, safe production database and end-to-end tests.
- `node --test tests/*.test.mjs` and `cargo test --locked --offline` cover legacy and new behavior. For real WebSocket integration, launch only a local server and run `node tests/community-v8-ws.mjs http://127.0.0.1:18771` on a fresh event round and `node tests/realtime-v8-live.mjs http://127.0.0.1:18771`. Do not run synthetic load against the public game.
