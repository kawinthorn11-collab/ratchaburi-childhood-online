-- V8 economy foundation. Run ONLY in a new isolated database as a trusted migration owner.
-- The actual Rust server does not yet connect to this schema. No client-facing grants.
BEGIN;
CREATE SCHEMA game_economy;
REVOKE ALL ON SCHEMA game_economy FROM PUBLIC;
DO $role$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='ratchaburi_economy_api') THEN
    CREATE ROLE ratchaburi_economy_api NOLOGIN;
  ELSE
    RAISE EXCEPTION 'Role ratchaburi_economy_api already exists; review its grants before migration';
  END IF;
END $role$;
SET LOCAL search_path = game_economy, pg_catalog, pg_temp;
CREATE TABLE player (
  id uuid PRIMARY KEY,
  balance bigint NOT NULL DEFAULT 0 CHECK (balance BETWEEN 0 AND 1000000000000000),
  reserved bigint NOT NULL DEFAULT 0 CHECK (reserved BETWEEN 0 AND balance),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE catalog (
  sku text PRIMARY KEY CHECK (sku ~ '^[a-z0-9_-]{1,64}$'),
  price_satang bigint NOT NULL CHECK (price_satang BETWEEN 1 AND 100000000),
  tradeable boolean NOT NULL,
  consumable boolean NOT NULL DEFAULT false
);
-- Explicit staging catalog, not an automatic import of the client-side catalog.
INSERT INTO catalog VALUES
 ('souvenir-dragon-jar',2500,true,false),
 ('market-postcard',1500,true,false),
 ('water-bottle',1000,false,true);
CREATE TABLE inventory (
  player_id uuid NOT NULL REFERENCES player(id),
  sku text NOT NULL REFERENCES catalog(sku),
  qty bigint NOT NULL CHECK (qty BETWEEN 0 AND 1000000),
  reserved bigint NOT NULL DEFAULT 0 CHECK (reserved BETWEEN 0 AND qty),
  PRIMARY KEY (player_id,sku)
);
CREATE TABLE journal (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source_key text NOT NULL UNIQUE,
  reason text NOT NULL CHECK (reason IN ('bootstrap','shift','buy','consume','trade')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE wallet_ledger (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  journal_id bigint NOT NULL REFERENCES journal(id),
  player_id uuid NOT NULL REFERENCES player(id),
  delta_satang bigint NOT NULL CHECK (delta_satang <> 0)
);
CREATE TABLE item_ledger (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  journal_id bigint NOT NULL REFERENCES journal(id),
  player_id uuid NOT NULL REFERENCES player(id),
  sku text NOT NULL REFERENCES catalog(sku),
  delta_qty bigint NOT NULL CHECK (delta_qty <> 0)
);
CREATE TABLE operation (
  actor uuid NOT NULL REFERENCES player(id),
  op_id uuid NOT NULL,
  request jsonb NOT NULL,
  result jsonb,
  PRIMARY KEY (actor,op_id)
);
CREATE TABLE shift_reward (
  shift_id uuid PRIMARY KEY,
  actor uuid NOT NULL REFERENCES player(id),
  journal_id bigint NOT NULL UNIQUE REFERENCES journal(id)
);
CREATE TABLE trade (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  a uuid NOT NULL REFERENCES player(id),
  b uuid NOT NULL REFERENCES player(id),
  status text NOT NULL DEFAULT 'INVITED'
    CHECK(status IN ('INVITED','OPEN','COMMITTED','CANCELLED','EXPIRED')),
  revision integer NOT NULL DEFAULT 0 CHECK(revision >= 0),
  a_cash bigint NOT NULL DEFAULT 0 CHECK (a_cash BETWEEN 0 AND 1000000000000000),
  b_cash bigint NOT NULL DEFAULT 0 CHECK (b_cash BETWEEN 0 AND 1000000000000000),
  a_accepted integer CHECK(a_accepted = revision),
  b_accepted integer CHECK(b_accepted = revision),
  expires_at timestamptz NOT NULL,
  journal_id bigint UNIQUE REFERENCES journal(id),
  CHECK(a <> b),
  CHECK((status='COMMITTED') = (journal_id IS NOT NULL))
);
CREATE UNIQUE INDEX one_outgoing_invitation ON trade(a) WHERE status='INVITED';
CREATE INDEX due_trade ON trade(expires_at) WHERE status IN ('INVITED','OPEN');
CREATE TABLE active_trade_member (
  player_id uuid PRIMARY KEY REFERENCES player(id),
  trade_id uuid NOT NULL REFERENCES trade(id)
);
CREATE TABLE trade_line (
  trade_id uuid NOT NULL REFERENCES trade(id),
  player_id uuid NOT NULL REFERENCES player(id),
  sku text NOT NULL REFERENCES catalog(sku),
  qty bigint NOT NULL CHECK(qty BETWEEN 1 AND 100),
  PRIMARY KEY(trade_id,player_id,sku)
);
CREATE INDEX wallet_ledger_actor ON wallet_ledger(player_id);
CREATE INDEX item_ledger_actor ON item_ledger(player_id,sku);
CREATE INDEX trade_line_actor ON trade_line(player_id);
-- Default-deny every table. SECURITY DEFINER owner is the narrow trusted implementation;
-- the backend role receives EXECUTE only, no table, sequence, or DDL access.
DO $rls$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['player','catalog','inventory','journal','wallet_ledger','item_ledger',
    'operation','shift_reward','trade','active_trade_member','trade_line']
  LOOP
    EXECUTE format('ALTER TABLE game_economy.%I ENABLE ROW LEVEL SECURITY',t);
  END LOOP;
END $rls$;
-- Coarse global write gate for the initial pilot; short transactions only.
-- All write operations take this lock. It does not serialize read-only snapshots or movement ticks.
CREATE FUNCTION _lock() RETURNS void LANGUAGE sql SET search_path=pg_catalog,game_economy,pg_temp AS $$
  SELECT pg_advisory_xact_lock(174236071,8)
$$;
CREATE FUNCTION _actor(actor_id uuid) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,game_economy,pg_temp AS $$
BEGIN
  IF actor_id IS NULL OR NOT EXISTS(SELECT FROM player WHERE id=actor_id) THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='UNKNOWN_ACTOR';
  END IF;
END $$;
CREATE FUNCTION _claim(actor_id uuid, operation_id uuid, req jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,game_economy,pg_temp AS $$
DECLARE saved operation;
BEGIN
  PERFORM _actor(actor_id);
  IF operation_id IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='INVALID_OP'; END IF;
  INSERT INTO operation(actor,op_id,request) VALUES(actor_id,operation_id,req)
  ON CONFLICT DO NOTHING;
  IF FOUND THEN RETURN NULL; END IF;
  SELECT * INTO STRICT saved FROM operation WHERE actor=actor_id AND op_id=operation_id FOR UPDATE;
  IF saved.request IS DISTINCT FROM req THEN RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='OP_ID_REUSED'; END IF;
  IF saved.result IS NULL THEN RAISE EXCEPTION 'INCOMPLETE_OP'; END IF;
  RETURN saved.result;
END $$;
CREATE FUNCTION _finish(actor_id uuid, operation_id uuid, res jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,game_economy,pg_temp AS $$
BEGIN
 UPDATE operation SET result=res WHERE actor=actor_id AND op_id=operation_id AND result IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'MISSING_OP'; END IF;
 RETURN res;
END $$;
CREATE FUNCTION _wallet(actor_id uuid) RETURNS jsonb LANGUAGE sql
SET search_path=pg_catalog,game_economy,pg_temp AS $$
 SELECT jsonb_build_object('balance_satang',p.balance,'reserved_satang',p.reserved,
  'available_satang',p.balance-p.reserved,
  'items',COALESCE((SELECT jsonb_agg(jsonb_build_object('sku',i.sku,'qty',i.qty,
  'reserved',i.reserved) ORDER BY i.sku) FROM inventory i WHERE i.player_id=p.id AND i.qty>0),'[]'::jsonb))
 FROM player p WHERE p.id=actor_id
$$;
CREATE FUNCTION wallet(actor_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,game_economy,pg_temp AS $$
BEGIN PERFORM _actor(actor_id); RETURN _wallet(actor_id); END $$;
CREATE FUNCTION bootstrap(actor_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,game_economy,pg_temp AS $$
DECLARE j bigint;
BEGIN
 PERFORM _lock();
 IF actor_id IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='INVALID_ACTOR'; END IF;
 INSERT INTO player(id,balance) VALUES(actor_id,10000) ON CONFLICT DO NOTHING;
 IF FOUND THEN
  INSERT INTO journal(source_key,reason) VALUES('bootstrap:'||actor_id,'bootstrap') RETURNING id INTO j;
  INSERT INTO wallet_ledger(journal_id,player_id,delta_satang) VALUES(j,actor_id,10000);
 END IF;
 RETURN _wallet(actor_id);
END $$;
CREATE FUNCTION _trade_state(trade_id_arg uuid) RETURNS jsonb LANGUAGE sql
SET search_path=pg_catalog,game_economy,pg_temp AS $$
 SELECT jsonb_build_object('trade_id',t.id,'a',t.a,'b',t.b,'status',t.status,
  'revision',t.revision,'a_cash',t.a_cash,'b_cash',t.b_cash,
  'a_accepted',t.a_accepted,'b_accepted',t.b_accepted,'expires_at',t.expires_at,
  'journal_id',t.journal_id,'lines',COALESCE((SELECT jsonb_agg(jsonb_build_object(
  'player_id',l.player_id,'sku',l.sku,'qty',l.qty) ORDER BY l.player_id,l.sku)
  FROM trade_line l WHERE l.trade_id=t.id),'[]'::jsonb))
 FROM trade t WHERE t.id=trade_id_arg
$$;
CREATE FUNCTION _member(actor_id uuid, trade_id_arg uuid) RETURNS trade
LANGUAGE plpgsql SET search_path=pg_catalog,game_economy,pg_temp AS $$
DECLARE t trade;
BEGIN
 PERFORM _actor(actor_id);
 SELECT * INTO t FROM trade WHERE id=trade_id_arg AND (a=actor_id OR b=actor_id);
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='TRADE_NOT_FOUND'; END IF;
 RETURN t;
END $$;
CREATE FUNCTION trade_state(actor_id uuid, trade_id_arg uuid) RETURNS jsonb LANGUAGE plpgsql
SECURITY DEFINER SET search_path=pg_catalog,game_economy,pg_temp AS $$
BEGIN PERFORM _member(actor_id,trade_id_arg); RETURN _trade_state(trade_id_arg); END $$;
CREATE FUNCTION _release(t trade) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,game_economy,pg_temp AS $$
BEGIN
 IF t.status='OPEN' THEN
  UPDATE player SET reserved=reserved-t.a_cash WHERE id=t.a;
  UPDATE player SET reserved=reserved-t.b_cash WHERE id=t.b;
  UPDATE inventory i SET reserved=i.reserved-l.qty FROM trade_line l
    WHERE l.trade_id=t.id AND i.player_id=l.player_id AND i.sku=l.sku;
  DELETE FROM active_trade_member WHERE trade_id=t.id;
 END IF;
END $$;
CREATE FUNCTION _expire_due() RETURNS integer LANGUAGE plpgsql SET search_path=pg_catalog,game_economy,pg_temp AS $$
DECLARE t trade; n integer=0;
BEGIN
 FOR t IN SELECT * FROM trade WHERE status IN ('INVITED','OPEN')
  AND expires_at <= clock_timestamp() ORDER BY expires_at LIMIT 100 LOOP
  PERFORM _release(t);
  UPDATE trade SET status='EXPIRED' WHERE id=t.id;
  n=n+1;
 END LOOP;
 RETURN n;
END $$;
-- Mutating a particular trade must expire it even if the batch sweeper has
-- more than 100 overdue rows. Read-only trade_state deliberately does not mutate.
CREATE FUNCTION _live_member(actor_id uuid, trade_id_arg uuid) RETURNS trade
LANGUAGE plpgsql SET search_path=pg_catalog,game_economy,pg_temp AS $$
DECLARE t trade;
BEGIN
 t := _member(actor_id,trade_id_arg);
 IF t.status IN ('INVITED','OPEN') AND t.expires_at<=clock_timestamp() THEN
  PERFORM _release(t);
  UPDATE trade SET status='EXPIRED' WHERE id=t.id RETURNING * INTO t;
 END IF;
 RETURN t;
END $$;
CREATE FUNCTION expire_due() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,game_economy,pg_temp AS $$
BEGIN PERFORM _lock(); RETURN _expire_due(); END $$;
CREATE FUNCTION buy(actor_id uuid, operation_id uuid, sku_arg text, qty_arg bigint) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,game_economy,pg_temp AS $$
DECLARE prior jsonb; cost bigint; j bigint;
BEGIN
 PERFORM _lock();
 IF qty_arg IS NULL OR qty_arg NOT BETWEEN 1 AND 100 OR sku_arg IS NULL OR length(sku_arg)>64 THEN
  RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='INVALID_QUANTITY_OR_SKU'; END IF;
 prior := _claim(actor_id,operation_id,jsonb_build_object('kind','buy','sku',sku_arg,'qty',qty_arg));
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 PERFORM _expire_due();
 SELECT price_satang*qty_arg INTO cost FROM catalog WHERE sku=sku_arg;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='UNKNOWN_SKU'; END IF;
 UPDATE player SET balance=balance-cost WHERE id=actor_id AND balance-reserved>=cost;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='INSUFFICIENT_FUNDS'; END IF;
 INSERT INTO inventory(player_id,sku,qty) VALUES(actor_id,sku_arg,qty_arg)
 ON CONFLICT(player_id,sku) DO UPDATE SET qty=inventory.qty+EXCLUDED.qty;
 INSERT INTO journal(source_key,reason) VALUES('op:'||actor_id||':'||operation_id,'buy') RETURNING id INTO j;
 INSERT INTO wallet_ledger(journal_id,player_id,delta_satang) VALUES(j,actor_id,-cost);
 INSERT INTO item_ledger(journal_id,player_id,sku,delta_qty) VALUES(j,actor_id,sku_arg,qty_arg);
 RETURN _finish(actor_id,operation_id,jsonb_build_object('status','OK','journal_id',j,'wallet',_wallet(actor_id)));
END $$;
CREATE FUNCTION consume_item(actor_id uuid, operation_id uuid, sku_arg text, qty_arg bigint) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,game_economy,pg_temp AS $$
DECLARE prior jsonb; j bigint;
BEGIN
 PERFORM _lock();
 IF qty_arg IS NULL OR qty_arg NOT BETWEEN 1 AND 100 OR sku_arg IS NULL OR length(sku_arg)>64 THEN
  RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='INVALID_QUANTITY_OR_SKU'; END IF;
 prior := _claim(actor_id,operation_id,jsonb_build_object('kind','consume','sku',sku_arg,'qty',qty_arg));
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 PERFORM _expire_due();
 IF NOT EXISTS(SELECT FROM catalog WHERE sku=sku_arg AND consumable) THEN
  RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='NOT_CONSUMABLE'; END IF;
 UPDATE inventory SET qty=qty-qty_arg WHERE player_id=actor_id AND sku=sku_arg AND qty-reserved>=qty_arg;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='INSUFFICIENT_ITEMS'; END IF;
 INSERT INTO journal(source_key,reason) VALUES('op:'||actor_id||':'||operation_id,'consume') RETURNING id INTO j;
 INSERT INTO item_ledger(journal_id,player_id,sku,delta_qty) VALUES(j,actor_id,sku_arg,-qty_arg);
 RETURN _finish(actor_id,operation_id,jsonb_build_object('status','OK','journal_id',j,'wallet',_wallet(actor_id)));
END $$;
-- INTERNAL TRUST BOUNDARY: invoke ONLY after a server-authoritative validated shift completes.
-- Never route a browser message directly to this function. Amount is not caller-controlled.
CREATE FUNCTION award_verified_shift(actor_id uuid, shift_id_arg uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,game_economy,pg_temp AS $$
DECLARE j bigint; existing shift_reward;
BEGIN
 PERFORM _lock(); PERFORM _actor(actor_id);
 IF shift_id_arg IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='INVALID_SHIFT'; END IF;
 SELECT * INTO existing FROM shift_reward WHERE shift_id=shift_id_arg;
 IF FOUND THEN
  IF existing.actor<>actor_id THEN RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='SHIFT_OWNER_MISMATCH'; END IF;
  RETURN jsonb_build_object('status','ALREADY_GRANTED','journal_id',existing.journal_id,'wallet',_wallet(actor_id));
 END IF;
 UPDATE player SET balance=balance+4338 WHERE id=actor_id;
 INSERT INTO journal(source_key,reason) VALUES('shift:'||shift_id_arg,'shift') RETURNING id INTO j;
 INSERT INTO shift_reward VALUES(shift_id_arg,actor_id,j);
 INSERT INTO wallet_ledger(journal_id,player_id,delta_satang) VALUES(j,actor_id,4338);
 RETURN jsonb_build_object('status','OK','journal_id',j,'wallet',_wallet(actor_id));
END $$;
CREATE FUNCTION invite_trade(actor_id uuid, operation_id uuid, partner_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,game_economy,pg_temp AS $$
DECLARE prior jsonb; tid uuid;
BEGIN
 PERFORM _lock(); PERFORM _actor(partner_id);
 prior := _claim(actor_id,operation_id,jsonb_build_object('kind','invite','partner',partner_id));
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 PERFORM _expire_due();
 IF actor_id=partner_id OR EXISTS(SELECT FROM active_trade_member WHERE player_id IN (actor_id,partner_id))
 THEN RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='TRADE_UNAVAILABLE'; END IF;
 -- Creating an invitation never locks the recipient's inventory or membership.
 INSERT INTO trade(a,b,expires_at) VALUES(actor_id,partner_id,clock_timestamp()+interval '2 minutes') RETURNING id INTO tid;
 RETURN _finish(actor_id,operation_id,_trade_state(tid));
END $$;
CREATE FUNCTION join_trade(actor_id uuid, operation_id uuid, trade_id_arg uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,game_economy,pg_temp AS $$
DECLARE prior jsonb; t trade;
BEGIN
 PERFORM _lock();
 prior := _claim(actor_id,operation_id,jsonb_build_object('kind','join','trade_id',trade_id_arg));
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 PERFORM _expire_due();
 t := _live_member(actor_id,trade_id_arg);
 IF t.status <> 'INVITED' THEN RETURN _finish(actor_id,operation_id,_trade_state(t.id)); END IF;
 IF actor_id<>t.b THEN RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='RECIPIENT_MUST_JOIN'; END IF;
 INSERT INTO active_trade_member VALUES(t.a,t.id),(t.b,t.id);
 UPDATE trade SET status='OPEN',expires_at=clock_timestamp()+interval '2 minutes' WHERE id=t.id;
 RETURN _finish(actor_id,operation_id,_trade_state(t.id));
END $$;
CREATE FUNCTION offer_trade(actor_id uuid, operation_id uuid, trade_id_arg uuid, expected_revision integer,
 cash_arg bigint, items_arg jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,game_economy,pg_temp AS $$
DECLARE prior jsonb; t trade; old_cash bigint; entry record; q bigint;
BEGIN
 PERFORM _lock();
 IF cash_arg IS NULL OR cash_arg NOT BETWEEN 0 AND 1000000000000000
 OR items_arg IS NULL OR jsonb_typeof(items_arg)<>'object' OR octet_length(items_arg::text)>2048
 OR expected_revision IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='INVALID_OFFER'; END IF;
 IF (SELECT count(*) FROM jsonb_each(items_arg))>10 THEN RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='OFFER_TOO_LARGE'; END IF;
 FOR entry IN SELECT key,value FROM jsonb_each(items_arg) LOOP
  IF length(entry.key)>64 OR jsonb_typeof(entry.value)<>'number' OR entry.value::text !~ '^[1-9][0-9]{0,2}$'
  OR (entry.value::text)::numeric>100 THEN RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='INVALID_OFFER_ITEM'; END IF;
 END LOOP;
 prior := _claim(actor_id,operation_id,jsonb_build_object('kind','offer','trade_id',trade_id_arg,
 'revision',expected_revision,'cash',cash_arg,'items',items_arg));
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 PERFORM _expire_due();
 t := _live_member(actor_id,trade_id_arg);
 IF t.status<>'OPEN' THEN RETURN _finish(actor_id,operation_id,_trade_state(t.id)); END IF;
 IF t.revision<>expected_revision THEN RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='STALE_REVISION'; END IF;
 old_cash := CASE WHEN actor_id=t.a THEN t.a_cash ELSE t.b_cash END;
 UPDATE player SET reserved=reserved-old_cash+cash_arg WHERE id=actor_id AND balance-reserved+old_cash>=cash_arg;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='INSUFFICIENT_FUNDS'; END IF;
 UPDATE inventory i SET reserved=i.reserved-l.qty FROM trade_line l
   WHERE l.trade_id=t.id AND l.player_id=actor_id AND i.player_id=actor_id AND i.sku=l.sku;
 DELETE FROM trade_line WHERE trade_id=t.id AND player_id=actor_id;
 FOR entry IN SELECT key,value FROM jsonb_each(items_arg) ORDER BY key LOOP
  q := (entry.value::text)::bigint;
  IF NOT EXISTS(SELECT FROM catalog WHERE sku=entry.key AND tradeable) THEN
   RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='NOT_TRADEABLE'; END IF;
  UPDATE inventory SET reserved=reserved+q WHERE player_id=actor_id AND sku=entry.key AND qty-reserved>=q;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='INSUFFICIENT_ITEMS'; END IF;
  INSERT INTO trade_line VALUES(t.id,actor_id,entry.key,q);
 END LOOP;
 UPDATE trade SET a_cash=CASE WHEN actor_id=t.a THEN cash_arg ELSE a_cash END,
 b_cash=CASE WHEN actor_id=t.b THEN cash_arg ELSE b_cash END,revision=revision+1,
 a_accepted=NULL,b_accepted=NULL,expires_at=clock_timestamp()+interval '2 minutes' WHERE id=t.id;
 RETURN _finish(actor_id,operation_id,_trade_state(t.id));
END $$;
CREATE FUNCTION accept_trade(actor_id uuid, operation_id uuid, trade_id_arg uuid, expected_revision integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,game_economy,pg_temp AS $$
DECLARE prior jsonb; t trade; j bigint; l trade_line; dst uuid;
BEGIN
 PERFORM _lock();
 IF expected_revision IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='INVALID_REVISION'; END IF;
 prior := _claim(actor_id,operation_id,jsonb_build_object('kind','accept','trade_id',trade_id_arg,'revision',expected_revision));
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 PERFORM _expire_due();
 t := _live_member(actor_id,trade_id_arg);
 IF t.status<>'OPEN' THEN RETURN _finish(actor_id,operation_id,_trade_state(t.id)); END IF;
 IF t.revision<>expected_revision THEN RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='STALE_REVISION'; END IF;
 IF (t.a_cash=0 AND NOT EXISTS(SELECT FROM trade_line WHERE trade_id=t.id AND player_id=t.a))
 OR (t.b_cash=0 AND NOT EXISTS(SELECT FROM trade_line WHERE trade_id=t.id AND player_id=t.b))
 THEN RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='BOTH_OFFERS_REQUIRED'; END IF;
 UPDATE trade SET a_accepted=CASE WHEN actor_id=t.a THEN t.revision ELSE a_accepted END,
  b_accepted=CASE WHEN actor_id=t.b THEN t.revision ELSE b_accepted END WHERE id=t.id RETURNING * INTO t;
 IF t.a_accepted IS NOT NULL AND t.b_accepted IS NOT NULL THEN
  -- Reconfirm current reservations; all mutations ran under same xact lock.
  INSERT INTO journal(source_key,reason) VALUES('trade:'||t.id,'trade') RETURNING id INTO j;
  UPDATE player SET balance=balance-t.a_cash+t.b_cash,reserved=reserved-t.a_cash
   WHERE id=t.a AND reserved>=t.a_cash;
  IF NOT FOUND THEN RAISE EXCEPTION 'RESERVATION_MISMATCH'; END IF;
  UPDATE player SET balance=balance-t.b_cash+t.a_cash,reserved=reserved-t.b_cash
   WHERE id=t.b AND reserved>=t.b_cash;
  IF NOT FOUND THEN RAISE EXCEPTION 'RESERVATION_MISMATCH'; END IF;
  IF t.a_cash<>t.b_cash THEN
   INSERT INTO wallet_ledger(journal_id,player_id,delta_satang) VALUES(j,t.a,t.b_cash-t.a_cash),(j,t.b,t.a_cash-t.b_cash);
  END IF;
  FOR l IN SELECT * FROM trade_line WHERE trade_id=t.id ORDER BY player_id,sku LOOP
   UPDATE inventory SET qty=qty-l.qty,reserved=reserved-l.qty
    WHERE player_id=l.player_id AND sku=l.sku AND reserved>=l.qty;
   IF NOT FOUND THEN RAISE EXCEPTION 'RESERVATION_MISMATCH'; END IF;
   INSERT INTO item_ledger(journal_id,player_id,sku,delta_qty) VALUES(j,l.player_id,l.sku,-l.qty);
  END LOOP;
  FOR l IN SELECT * FROM trade_line WHERE trade_id=t.id ORDER BY player_id,sku LOOP
   dst := CASE WHEN l.player_id=t.a THEN t.b ELSE t.a END;
   INSERT INTO inventory(player_id,sku,qty) VALUES(dst,l.sku,l.qty)
    ON CONFLICT(player_id,sku) DO UPDATE SET qty=inventory.qty+EXCLUDED.qty;
   INSERT INTO item_ledger(journal_id,player_id,sku,delta_qty) VALUES(j,dst,l.sku,l.qty);
  END LOOP;
  DELETE FROM active_trade_member WHERE trade_id=t.id;
  UPDATE trade SET status='COMMITTED',journal_id=j WHERE id=t.id;
 END IF;
 RETURN _finish(actor_id,operation_id,_trade_state(t.id));
END $$;
CREATE FUNCTION cancel_trade(actor_id uuid, operation_id uuid, trade_id_arg uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,game_economy,pg_temp AS $$
DECLARE prior jsonb; t trade;
BEGIN
 PERFORM _lock();
 prior := _claim(actor_id,operation_id,jsonb_build_object('kind','cancel','trade_id',trade_id_arg));
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 PERFORM _expire_due();
 t := _live_member(actor_id,trade_id_arg);
 IF t.status IN ('INVITED','OPEN') THEN
  PERFORM _release(t); UPDATE trade SET status='CANCELLED' WHERE id=t.id;
 END IF;
 RETURN _finish(actor_id,operation_id,_trade_state(t.id));
END $$;
REVOKE ALL ON ALL TABLES IN SCHEMA game_economy FROM PUBLIC,ratchaburi_economy_api;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA game_economy FROM PUBLIC,ratchaburi_economy_api;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA game_economy FROM PUBLIC,ratchaburi_economy_api;
GRANT USAGE ON SCHEMA game_economy TO ratchaburi_economy_api;
GRANT EXECUTE ON FUNCTION wallet(uuid),bootstrap(uuid),buy(uuid,uuid,text,bigint),
consume_item(uuid,uuid,text,bigint),invite_trade(uuid,uuid,uuid),join_trade(uuid,uuid,uuid),
offer_trade(uuid,uuid,uuid,integer,bigint,jsonb),accept_trade(uuid,uuid,uuid,integer),
cancel_trade(uuid,uuid,uuid),trade_state(uuid,uuid),expire_due()
TO ratchaburi_economy_api;
-- Separate trusted role for server-earned rewards, not a generic player API.
CREATE ROLE ratchaburi_economy_reward NOLOGIN;
GRANT USAGE ON SCHEMA game_economy TO ratchaburi_economy_reward;
GRANT EXECUTE ON FUNCTION award_verified_shift(uuid,uuid) TO ratchaburi_economy_reward;
COMMIT;
