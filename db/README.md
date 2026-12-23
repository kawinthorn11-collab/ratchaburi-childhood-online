# V8 Economy: staging foundation (not active in the live game)

## Status / explicit release gate

- `db/migrations/001_economy_v8.sql` implements an isolated PostgreSQL schema, short transactional economic commands, a ledger, idempotent receipts, currency and stackable item reservations, participant invite/join/offer/confirm/cancel/expiry, and limited roles.
- `src/economy_v8.rs` contains constants and a **test-only reference model**. It is not persistent storage, not a production economy, and not proof that PostgreSQL transactions pass.
- V8 can expose local solo gameplay and public social features with no durable currency, but **never** pair browser wallet data with server-owned assets or enable real trades before all gates below pass. Do not import a balance from localStorage. Keep the existing browser wallet labelled solo/local and nontradeable. No real money, paid assets or cash-out.
- No production migration, account creation, external cloud database, production server modification, secrets or paid resource are part of this foundation.
- Verified 2026-12-23: an independent runner applied the corrected migration on a fresh disposable PostgreSQL **17.12** cluster bound to loopback. Sequential SQL harness passed; direct restricted-role SELECT of player and invocation of award_verified_shift returned permission denied; real separate PostgreSQL connections raced duplicate buys, simultaneous accepts, and cancel versus final accept successfully. Reference Rust tests passed 11/11. This verifies the isolated SQL core, not a deployed database or a production account/login/HTTP/WebSocket adapter.

## Isolated PostgreSQL verification

Use a new disposable PostgreSQL 15+ cluster/database where neither migration role already exists. The migration creates the fixed `ratchaburi_economy_api` and `ratchaburi_economy_reward` roles (NOLOGIN) and fails if they conflict; never run it against an existing economy or public DB. Use a trusted migration owner allowed to create schema/roles. Existing account service role, `anon`, `authenticated`, and browser must not receive these roles or the owner credential. Review your database service's default grants—including implicit schema exposure—before adding any persistent service.

```sh
# Set this only to a positively verified, disposable database. No production credentials.
export RATCHABURI_TEST_DB_URL='postgresql://.../isolated_scratch'
psql -X -v ON_ERROR_STOP=1 "$RATCHABURI_TEST_DB_URL" -f db/migrations/001_economy_v8.sql
psql -X -v ON_ERROR_STOP=1 "$RATCHABURI_TEST_DB_URL" -f db/tests/economy_v8.sql
RATCHABURI_TEST_ISOLATED=YES sh db/tests/economy_v8_concurrent.sh
cargo test --locked --offline --test economy_v8_domain
```

The SQL suite uses a fixture transaction and rollback. The concurrency script deliberately commits fixtures in the isolated database to permit real independent sessions; run once in a new scratch database, destroy the scratch cluster by its normal lifecycle afterwards. Do not reuse production data for tests. The Rust reference tests simulate duplicated operations, elapsed TTL, racing commands and rollback; concurrent execution is serialized by a test Mutex, not PostgreSQL.

## Authority and role boundaries

One pinned identity issuer at first (e.g. Supabase Auth project). Verify token signature, issuer, audience, expiration, account linked/permanent status and revocation in Rust; derive the actor UUID from validated identity, **never** a body/WS field. The DB functions accept actor IDs because the caller is the trusted backend; they are not safe as directly exposed RPC endpoints. Guest users may explore public places but cannot acquire persistent currency or trade. If the DB or auth service is unavailable, persistent economy fails closed; only explicitly local play can continue.

- Provision separate backend login(s) manually with least privilege; do not commit credentials. Grant only `ratchaburi_economy_api` to the gameplay/economy handler. The distinct reward role should be held by the authoritative job completion service, not the general player request handler.
- Schema `game_economy` is private. RLS enabled on every table with no policies/direct data grants for application or client roles, security-definer owner executes only the granted functions; `PUBLIC` cannot execute helpers. Functions pin search_path. No schema CREATE privilege for runtime roles. Owner credentials are migration-only; use database network/TLS restrictions, password rotation and backup/restore drills.
- Obtain actor UUID from signed issuer subject; use same-origin short-lived HttpOnly Secure SameSite session cookie, validate origin and CSRF/WS handshake, check authorization per request. Do not put JWT or persistent tokens in WS URLs, client logs, repositories or localStorage.
- A validated shift means the server owns shift start timestamp, station, commands, action order, actual authoritatively verified job progress and `shift_id`. The separate reward role invokes `award_verified_shift` only once after that independently validated state is satisfied. Never expose it directly to the client. Server-derived, globally unique shift IDs cannot be chosen or forged by users.
- The catalog is a minimal staging catalog, not yet the full V6/V7 game product catalog. Replace with one reviewed canonical server catalog before public online launch.

## Exact integration contract (future authorised DB adapter)

HTTP/WS authenticated handler derives actor and uses parameterized SQL, not string interpolation. Each request includes a UUID `op_id`, stored and retried unchanged after a lost response. Request payload key/client fields are never trusted authority. All monetary values are integer satang, capped safely below JavaScript's max safe integer. JSON response is the DB result; notify client only after commit. `22023` is invalid command/ownership/quantity/revision; map unique violation (e.g. busy invite or membership) to generic conflict; sanitize other DB errors, log correlation IDs, fail closed. Never send DB exception details to the user. Each function is one short SQL transaction; don't keep it open awaiting player confirmations. Use separate read snapshot after replay (success receipt is historical, not the latest wallet or trade state). A successful operation ID permanently binds its request payload to its receipt; failed transactions have no effects and no success receipt.

| Function (all under game_economy) | Caller inputs excluding derived actor | Output |
|---|---|---|
| bootstrap(actor UUID) | none; authenticated permanent account only | `{balance_satang,reserved_satang,available_satang,items:[{sku,qty,reserved}]}` |
| wallet(actor UUID) | none | same wallet snapshot |
| buy(actor,op_id UUID, sku TEXT, qty BIGINT) | op_id, sku, 1–100 integer quantity | `{status:"OK",journal_id,wallet}` |
| consume_item(actor,op_id,sku,qty) | op_id, SKU and quantity; must be consumable and available | same successful receipt |
| award_verified_shift(actor,shift_id UUID) | trusted server's validated unique shift id only; separate reward role | `{status:"OK" | "ALREADY_GRANTED",journal_id,wallet}` |
| invite_trade(actor,op_id,partner UUID) | partner account ID from selected player, server verifies nearby/non-blocked/friend policies before invocation | trade state |
| join_trade(actor,op_id,trade_id UUID) | recipient joins explicit invitation | trade state |
| offer_trade(actor,op_id,trade_id,expected_revision INTEGER,cash BIGINT,items JSONB) | revision, nonnegative cash, object mapping valid SKU strings to integer 1–100 qty, max 10 SKUs | trade state |
| accept_trade(actor,op_id,trade_id,expected_revision) | revision visible to actor | trade state |
| cancel_trade(actor,op_id,trade_id) | participant's pending transaction | trade state |
| trade_state(actor,trade_id) | participant ID verified | latest state, no mutation |
| expire_due() | privileged game server housekeeping (batch 100 each call) | count expired |

Trade state JSON: `{trade_id,a,b,status,revision,a_cash,b_cash,a_accepted,b_accepted,expires_at,journal_id,lines:[{player_id,sku,qty}]}`. The state progresses INVITED → OPEN → COMMITTED, or CANCELLED/EXPIRED. Only recipient can join; invitation doesn't reserve either party. One active trade per player; one pending outgoing invitation per inviter. Each offer revision clears both acceptances. Active offers reserve assets while allowing other unreserved spending. Both parties must provide nonempty value. At final confirmation, both offers must have accepted the same version, current balances and inventory must satisfy reservations, all item/cash movements and ledger commit together, and reservations release. No stale acceptance, partial transfer, double-spend or duplicate economic effect should occur. A reconnect pulls latest `wallet` and `trade_state`, replays the same op ID only if result was not observed; committed results survive a lost ACK. Cancellations and expiry release reservations without monetary movements.

The migration intentionally takes a global advisory transaction lock for every economy mutation before touching rows. This gives deterministic ordering for the first pilot while keeping the simulation tick and read-only snapshots separate. Capacity is **not** claimed; measure lock wait and transaction p95 before switching to per-player row locks or partitioned economy. PostgreSQL constraints and the journal preserve balances and ownership; every real trade's ledger sums to zero, while bootstrap/shift/buy/consume are labeled sources and sinks. Do not expose private table/sequence or arbitrary SQL privileges. An append-only ledger is protected from runtime direct writes, but a trusted database owner remains trusted. Regular reconciliation should verify ledger sum against material balances, stock and zero-net trade entries. Introduce audit retention and backup/restore policies before public use.

## Remaining release gates

1. Isolated PostgreSQL 17.12 migration/SQL and concurrency tests passed. Repeat against the exact deployment PostgreSQL version and role topology; review grants and privileges in that environment with independent security review. No production DB setup without approval.
2. Implement real Rust DB connection pool/transaction adapter and account/session verification; no hardcoded credentials. Integrate authenticated identity into WebSocket session and server-side action/shift state machine. Never trust existing V6/V7 localStorage wallet/shift completion.
3. Real integration tests through actual authenticated HTTP/WS client with two accounts (valid/invalid/expired credentials, cross-user commands), twin requests, duplicate retry, crash/reconnect/lost ACK, process restart, unavailable DB, job completion, canceled/expired trade, spoofed prices/quantities, stock invariants and stable gameplay. Verify production-grade backup restore and moderation/report/block/rate limits.
4. Only then explicitly enable persistent economy and trade UI in staged cohort. Public deployment, external DB services and credentials need separate approval.

References:
- [PostgreSQL transactions](https://www.postgresql.org/docs/18/tutorial-transactions.html)
- [PostgreSQL explicit locking](https://www.postgresql.org/docs/18/explicit-locking.html)
- [PostgreSQL constraints](https://www.postgresql.org/docs/18/ddl-constraints.html)
- [Supabase Auth](https://supabase.com/docs/guides/auth), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [OWASP WebSocket security](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html)
