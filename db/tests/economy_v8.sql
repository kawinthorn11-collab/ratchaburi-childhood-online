\set ON_ERROR_STOP on
-- Run on the isolated DB where 001_economy_v8.sql was applied, as migration owner.
BEGIN;
SET LOCAL search_path=pg_catalog,game_economy,pg_temp;
DO $test$
DECLARE
 a uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 b uuid:='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 c uuid:='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
 op uuid; result jsonb; previous jsonb; tid uuid; tid2 uuid; rev integer; v bigint;
BEGIN
 IF EXISTS(SELECT FROM player WHERE id IN (a,b,c)) THEN RAISE EXCEPTION 'Need fresh isolated fixture'; END IF;
 PERFORM bootstrap(a);PERFORM bootstrap(b);PERFORM bootstrap(c);PERFORM bootstrap(a);
 IF (wallet(a)->>'balance_satang')::bigint<>10000 THEN RAISE EXCEPTION 'Bootstrap duplicated'; END IF;
 op:=gen_random_uuid(); PERFORM award_verified_shift(c,op); PERFORM award_verified_shift(c,op);
 IF (wallet(c)->>'balance_satang')::bigint<>14338 THEN RAISE EXCEPTION 'Shift duplicated'; END IF;
 BEGIN PERFORM award_verified_shift(a,op);RAISE EXCEPTION 'Wrong shift owner accepted';
 EXCEPTION WHEN SQLSTATE '22023' THEN NULL;END;
 op:=gen_random_uuid();previous:=buy(a,op,'souvenir-dragon-jar',1);result:=buy(a,op,'souvenir-dragon-jar',1);
 IF result<>previous OR (wallet(a)->>'balance_satang')::bigint<>7500 THEN RAISE EXCEPTION 'Purchase duplicated';END IF;
 BEGIN PERFORM buy(a,op,'souvenir-dragon-jar',2);RAISE EXCEPTION 'Reused op accepted';
 EXCEPTION WHEN SQLSTATE '22023' THEN NULL;END;
 result:=invite_trade(a,gen_random_uuid(),b);tid:=(result->>'trade_id')::uuid;
 IF EXISTS(SELECT FROM active_trade_member WHERE trade_id=tid) THEN RAISE EXCEPTION 'Invite locked target';END IF;
 BEGIN PERFORM join_trade(a,gen_random_uuid(),tid);RAISE EXCEPTION 'Sender joined as recipient';
 EXCEPTION WHEN SQLSTATE '22023' THEN NULL;END;
 BEGIN PERFORM trade_state(c,tid);RAISE EXCEPTION 'Third party read accepted';
 EXCEPTION WHEN SQLSTATE '22023' THEN NULL;END;
 PERFORM join_trade(b,gen_random_uuid(),tid);
 PERFORM offer_trade(a,gen_random_uuid(),tid,0,0,'{"souvenir-dragon-jar":1}');
 PERFORM offer_trade(b,gen_random_uuid(),tid,1,5000,'{}');
 IF (wallet(b)->>'reserved_satang')::bigint<>5000 THEN RAISE EXCEPTION 'Cash not reserved';END IF;
 BEGIN PERFORM buy(b,gen_random_uuid(),'souvenir-dragon-jar',3);RAISE EXCEPTION 'Spent reserved currency';
 EXCEPTION WHEN SQLSTATE '22023' THEN NULL;END;
 PERFORM accept_trade(a,gen_random_uuid(),tid,2);
 BEGIN PERFORM offer_trade(a,gen_random_uuid(),tid,2,0,'{"souvenir-dragon-jar":2}');RAISE EXCEPTION 'Oversell accepted';
 EXCEPTION WHEN SQLSTATE '22023' THEN NULL;END;
 SELECT reserved INTO v FROM inventory WHERE player_id=a AND sku='souvenir-dragon-jar';
 IF v<>1 THEN RAISE EXCEPTION 'Failed offer did not rollback';END IF;
 PERFORM offer_trade(b,gen_random_uuid(),tid,2,4500,'{}');
 IF (trade_state(a,tid)->'a_accepted')<>'null'::jsonb THEN RAISE EXCEPTION 'Edit did not clear acceptance';END IF;
 BEGIN PERFORM accept_trade(a,gen_random_uuid(),tid,2);RAISE EXCEPTION 'Stale revision accepted';
 EXCEPTION WHEN SQLSTATE '22023' THEN NULL;END;
 PERFORM accept_trade(a,gen_random_uuid(),tid,3);
 op:=gen_random_uuid();previous:=accept_trade(b,op,tid,3);
 IF previous->>'status'<>'COMMITTED' OR accept_trade(b,op,tid,3)<>previous THEN RAISE EXCEPTION 'Commit or retry failed';END IF;
 PERFORM accept_trade(b,gen_random_uuid(),tid,3);PERFORM cancel_trade(a,gen_random_uuid(),tid);
 IF (wallet(a)->>'balance_satang')::bigint<>12000 OR (wallet(b)->>'balance_satang')::bigint<>5500 THEN RAISE EXCEPTION 'Balance transfer wrong';END IF;
 IF (SELECT qty FROM inventory WHERE player_id=b AND sku='souvenir-dragon-jar')<>1 THEN RAISE EXCEPTION 'Item transfer wrong';END IF;
 IF EXISTS(SELECT FROM wallet_ledger w JOIN journal j ON j.id=w.journal_id WHERE j.reason='trade' GROUP BY j.id HAVING sum(w.delta_satang)<>0)
 OR EXISTS(SELECT FROM item_ledger i JOIN journal j ON j.id=i.journal_id WHERE j.reason='trade' GROUP BY j.id,i.sku HAVING sum(i.delta_qty)<>0)
 THEN RAISE EXCEPTION 'Trade conservation failed';END IF;
 result:=invite_trade(a,gen_random_uuid(),b);tid2:=(result->>'trade_id')::uuid;
 PERFORM join_trade(b,gen_random_uuid(),tid2);
 PERFORM offer_trade(b,gen_random_uuid(),tid2,0,300,'{"souvenir-dragon-jar":1}');
 PERFORM cancel_trade(a,gen_random_uuid(),tid2);
 IF (wallet(b)->>'reserved_satang')::bigint<>0 OR EXISTS(SELECT FROM active_trade_member) THEN RAISE EXCEPTION 'Cancel leaked reservation';END IF;
 tid2:=(invite_trade(a,gen_random_uuid(),b)->>'trade_id')::uuid;PERFORM join_trade(b,gen_random_uuid(),tid2);
 PERFORM offer_trade(b,gen_random_uuid(),tid2,0,400,'{"souvenir-dragon-jar":1}');
 UPDATE trade SET expires_at=clock_timestamp()-interval '1 second' WHERE id=tid2;
 PERFORM expire_due();
 IF (trade_state(b,tid2)->>'status')<>'EXPIRED' OR (wallet(b)->>'reserved_satang')::bigint<>0
 OR EXISTS(SELECT FROM inventory WHERE reserved<>0) OR EXISTS(SELECT FROM active_trade_member)
 THEN RAISE EXCEPTION 'Expiry leaked reservation';END IF;
 PERFORM buy(a,gen_random_uuid(),'water-bottle',1); PERFORM consume_item(a,gen_random_uuid(),'water-bottle',1);
 IF (SELECT qty FROM inventory WHERE player_id=a AND sku='water-bottle')<>0 THEN RAISE EXCEPTION 'Consumption wrong';END IF;
 IF EXISTS(SELECT FROM player p WHERE p.balance<>(SELECT COALESCE(sum(delta_satang),0) FROM wallet_ledger WHERE player_id=p.id))
 OR EXISTS(SELECT FROM inventory inv WHERE inv.qty<>(SELECT COALESCE(sum(delta_qty),0) FROM item_ledger WHERE player_id=inv.player_id AND sku=inv.sku))
 THEN RAISE EXCEPTION 'Ledger does not reconcile';END IF;
 IF has_table_privilege('ratchaburi_economy_api','game_economy.player','SELECT,INSERT,UPDATE,DELETE')
 OR has_function_privilege('ratchaburi_economy_api','game_economy._lock()','EXECUTE')
 OR has_function_privilege('ratchaburi_economy_api','game_economy.award_verified_shift(uuid,uuid)','EXECUTE')
 OR NOT has_function_privilege('ratchaburi_economy_api','game_economy.wallet(uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Role boundary failed';END IF;
 RAISE NOTICE 'PASS economy SQL: grant, buy/consume/replay, invite/join, reservation rollback, stale revision, commit/replay/conservation, cancel/expiry, authz/RLS grants';
END $test$;
SET LOCAL ROLE ratchaburi_economy_api;
SELECT game_economy.wallet('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid);
RESET ROLE;
ROLLBACK;
