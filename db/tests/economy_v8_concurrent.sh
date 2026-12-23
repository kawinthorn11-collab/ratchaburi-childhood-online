#!/bin/sh
# Use only an explicitly isolated DB. Fixtures remain committed in this disposable DB.
set -eu
: "${RATCHABURI_TEST_DB_URL:?Set connection URL for isolated scratch database only}"
[ "${RATCHABURI_TEST_ISOLATED:-}" = YES ] || { echo 'Explicit isolated test DB confirmation required'; exit 1; }
psqlq(){ psql -X -qAt -v ON_ERROR_STOP=1 "$RATCHABURI_TEST_DB_URL" "$@"; }
a=11111111-1111-4111-8111-111111111111
b=22222222-2222-4222-8222-222222222222
test "$(psqlq -c "select count(*) from game_economy.player where id in ('$a','$b')")" = 0
psqlq -c "select game_economy.bootstrap('$a'),game_economy.bootstrap('$b')" >/dev/null
# Same op with same payload from independent real sessions must debit exactly once.
x=33333333-3333-4333-8333-333333333333
psqlq -c "select game_economy.buy('$a','$x','souvenir-dragon-jar',1)" >/dev/null & p1=$!
psqlq -c "select game_economy.buy('$a','$x','souvenir-dragon-jar',1)" >/dev/null & p2=$!
wait "$p1";wait "$p2"
test "$(psqlq -c "select balance from game_economy.player where id='$a'")" = 7500
tid=$(psqlq -c "select game_economy.invite_trade('$a',gen_random_uuid(),'$b')->>'trade_id'")
psqlq -c "select game_economy.join_trade('$b',gen_random_uuid(),'$tid');select game_economy.offer_trade('$a',gen_random_uuid(),'$tid',0,0,'{\"souvenir-dragon-jar\":1}');select game_economy.offer_trade('$b',gen_random_uuid(),'$tid',1,5000,'{}')" >/dev/null
psqlq -c "select game_economy.accept_trade('$a',gen_random_uuid(),'$tid',2)" >/dev/null & p1=$!
psqlq -c "select game_economy.accept_trade('$b',gen_random_uuid(),'$tid',2)" >/dev/null & p2=$!
wait "$p1";wait "$p2"
test "$(psqlq -c "select status from game_economy.trade where id='$tid'")" = COMMITTED
test "$(psqlq -c "select balance from game_economy.player where id='$a'")" = 12500
test "$(psqlq -c "select qty from game_economy.inventory where player_id='$b' and sku='souvenir-dragon-jar'")" = 1
tid=$(psqlq -c "select game_economy.invite_trade('$a',gen_random_uuid(),'$b')->>'trade_id'")
psqlq -c "select game_economy.join_trade('$b',gen_random_uuid(),'$tid');select game_economy.offer_trade('$a',gen_random_uuid(),'$tid',0,3000,'{}');select game_economy.offer_trade('$b',gen_random_uuid(),'$tid',1,0,'{\"souvenir-dragon-jar\":1}');select game_economy.accept_trade('$a',gen_random_uuid(),'$tid',2)" >/dev/null
psqlq -c "select game_economy.cancel_trade('$a',gen_random_uuid(),'$tid')" >/dev/null & p1=$!
psqlq -c "select game_economy.accept_trade('$b',gen_random_uuid(),'$tid',2)" >/dev/null & p2=$!
wait "$p1";wait "$p2"
case "$(psqlq -c "select status from game_economy.trade where id='$tid'")" in COMMITTED|CANCELLED) ;; *) exit 1;; esac
test "$(psqlq -c "select count(*) from game_economy.player where reserved<>0")" = 0
test "$(psqlq -c "select count(*) from game_economy.inventory where reserved<>0")" = 0
test "$(psqlq -c "select count(*) from game_economy.active_trade_member")" = 0
test "$(psqlq -c "select count(*) from game_economy.player p where p.balance<>(select coalesce(sum(delta_satang),0) from game_economy.wallet_ledger where player_id=p.id)")" = 0
echo 'PASS real concurrent sessions: duplicate purchase, two simultaneous accepts, cancel versus final accept'
