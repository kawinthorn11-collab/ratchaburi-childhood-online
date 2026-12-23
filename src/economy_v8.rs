//! V8 boundary: persistent economy is opt-in only after authenticated DB
//! integration and live PostgreSQL tests. This reference model is NOT storage.
//! SQL migration is db/migrations/001_economy_v8.sql.

pub const ECONOMY_SCHEMA_VERSION: u32 = 1;
pub const INITIAL_SATANG: i64 = 10_000;
pub const SHIFT_SATANG: i64 = 4_338;
pub const TRADE_TTL_SECONDS: u64 = 120;
pub const PERSISTENT_ECONOMY_ENABLED: bool = false;

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::{BTreeMap, HashMap, HashSet};
    use std::sync::{Arc, Barrier, Mutex};
    use std::thread;

    type Id = u64; // deterministic reference IDs; SQL uses UUIDs.
    type Items = BTreeMap<&'static str, i64>;
    #[derive(Clone, Debug, Default, PartialEq, Eq)]
    struct Wallet { balance: i64, reserved: i64, items: Items, held: Items }
    #[derive(Clone, Debug, Default, PartialEq, Eq)]
    struct Offer { cash: i64, items: Items }
    #[derive(Clone, Copy, Debug, PartialEq, Eq)]
    enum State { Invited, Open, Committed, Cancelled, Expired }
    #[derive(Clone, Debug, PartialEq, Eq)]
    struct Trade {
        people: [Id; 2], offers: [Offer; 2], accepted: [bool; 2],
        rev: u32, expires: u64, state: State,
    }
    #[derive(Clone, Debug, PartialEq, Eq)]
    enum Command {
        Buy(&'static str, i64), Consume(&'static str, i64),
        Invite(Id), Join(Id), Offer(Id, u32, Offer), Accept(Id, u32), Cancel(Id),
    }
    #[derive(Clone, Debug, PartialEq, Eq)]
    enum Reply { Wallet(Wallet), Trade(Id, Trade) }
    #[derive(Clone, Debug, Default)]
    struct Economy {
        players: HashMap<Id,Wallet>, ops: HashMap<(Id,Id),(Command,Reply)>,
        shifts: HashMap<Id,Id>, trades: HashMap<Id,Trade>, members: HashMap<Id,Id>,
        next_trade: Id, journal: Vec<(String,Id,i64)>, item_journal: Vec<(Id,&'static str,i64)>,
    }
    type Res<T> = Result<T,&'static str>;
    impl Economy {
        fn bootstrap(&mut self, actor:Id) {
            if self.players.contains_key(&actor) { return; }
            self.players.insert(actor,Wallet { balance:INITIAL_SATANG,..Default::default() });
            self.journal.push(("bootstrap".into(),actor,INITIAL_SATANG));
        }
        fn verified_shift(&mut self, actor:Id, shift:Id) -> Res<()> {
            if let Some(&existing)=self.shifts.get(&shift) {
                return if existing==actor { Ok(()) } else { Err("SHIFT_OWNER_MISMATCH") };
            }
            let wallet=self.players.get_mut(&actor).ok_or("UNKNOWN_ACTOR")?;
            wallet.balance=wallet.balance.checked_add(SHIFT_SATANG).filter(|n|*n<=1_000_000_000_000_000).ok_or("OVERFLOW")?;
            self.shifts.insert(shift,actor);
            self.journal.push(("shift".into(),actor,SHIFT_SATANG));
            Ok(())
        }
        fn catalog(sku:&str)->Option<(i64,bool,bool)> {match sku {
            "jar"=>Some((2500,true,false)), "postcard"=>Some((1500,true,false)),
            "water"=>Some((1000,false,true)), _=>None,
        }}
        fn apply(&mut self, actor:Id, op:Id, cmd:Command, now:u64)->Res<Reply> {
            if !self.players.contains_key(&actor) {return Err("UNKNOWN_ACTOR")}
            if let Some((saved,result))=self.ops.get(&(actor,op)) {
                return if saved==&cmd {Ok(result.clone())} else {Err("OP_ID_REUSED")};
            }
            // Copy-on-write reference simulates transaction rollback. Production uses
            // actual SQL transaction semantics, never this in-memory model.
            let mut tx=self.clone();
            tx.expire(now)?;
            let reply=tx.mutate(actor,cmd.clone(),now)?;
            tx.ops.insert((actor,op),(cmd,reply.clone()));
            tx.check()?;
            *self=tx;
            Ok(reply)
        }
        fn items_available(wallet:&Wallet, sku:&'static str)->i64 {
            wallet.items.get(sku).copied().unwrap_or(0)-wallet.held.get(sku).copied().unwrap_or(0)
        }
        fn mutate(&mut self,actor:Id,cmd:Command,now:u64)->Res<Reply> {
            match cmd {
                Command::Buy(sku,q)|Command::Consume(sku,q) => {
                    let (price,_,consumable)=Self::catalog(sku).ok_or("UNKNOWN_SKU")?;
                    if !(1..=100).contains(&q) {return Err("INVALID_QUANTITY")}
                    let w=self.players.get_mut(&actor).unwrap();
                    if matches!(cmd,Command::Buy(..)) {
                        let cost=price*q;
                        if w.balance-w.reserved<cost {return Err("INSUFFICIENT_FUNDS")}
                        w.balance-=cost;
                        *w.items.entry(sku).or_default()+=q;
                        self.journal.push(("buy".into(),actor,-cost)); self.item_journal.push((actor,sku,q));
                    } else {
                        if !consumable {return Err("NOT_CONSUMABLE")}
                        if Self::items_available(w,sku)<q {return Err("INSUFFICIENT_ITEMS")}
                        *w.items.entry(sku).or_default()-=q; self.item_journal.push((actor,sku,-q));
                    }
                    Ok(Reply::Wallet(w.clone()))
                }
                Command::Invite(partner) => {
                    if actor==partner || !self.players.contains_key(&partner) ||
                       self.members.contains_key(&actor)||self.members.contains_key(&partner)||
                       self.trades.values().any(|t|t.people[0]==actor&&t.state==State::Invited) {
                        return Err("TRADE_UNAVAILABLE")
                    }
                    self.next_trade+=1; let tid=self.next_trade;
                    let t=Trade {people:[actor,partner], offers:Default::default(),accepted:[false;2],rev:0,
                        expires:now+TRADE_TTL_SECONDS,state:State::Invited};
                    self.trades.insert(tid,t.clone()); Ok(Reply::Trade(tid,t))
                }
                Command::Join(id)=> {
                    let (mut t,_)=self.member(actor,id)?;
                    if t.state==State::Invited {
                        if actor!=t.people[1] {return Err("RECIPIENT_MUST_JOIN")}
                        if t.people.iter().any(|p|self.members.contains_key(p)) {return Err("TRADE_UNAVAILABLE")}
                        for p in t.people {self.members.insert(p,id);}
                        t.state=State::Open;t.expires=now+TRADE_TTL_SECONDS;
                    }
                    self.trades.insert(id,t.clone());Ok(Reply::Trade(id,t))
                }
                Command::Offer(id,rev,offer)=> {
                    let (mut t,side)=self.member(actor,id)?;
                    if t.state!=State::Open {return Ok(Reply::Trade(id,t))}
                    if t.rev!=rev{return Err("STALE_REVISION")}
                    if offer.cash<0 ||offer.items.len()>10{return Err("INVALID_OFFER")}
                    self.release_offer(actor,&t.offers[side])?;
                    let w=self.players.get_mut(&actor).unwrap();
                    if w.balance-w.reserved<offer.cash {return Err("INSUFFICIENT_FUNDS")}
                    w.reserved+=offer.cash;
                    for (&sku,&q) in &offer.items {
                        if !(1..=100).contains(&q) || !Self::catalog(sku).is_some_and(|c|c.1) {return Err("NOT_TRADEABLE")}
                        if Self::items_available(w,sku)<q{return Err("INSUFFICIENT_ITEMS")}
                        *w.held.entry(sku).or_default()+=q;
                    }
                    t.offers[side]=offer;t.rev+=1;t.accepted=[false;2];t.expires=now+TRADE_TTL_SECONDS;
                    self.trades.insert(id,t.clone());Ok(Reply::Trade(id,t))
                }
                Command::Accept(id,rev)=>{
                    let (mut t,side)=self.member(actor,id)?;
                    if t.state!=State::Open{return Ok(Reply::Trade(id,t))}
                    if t.rev!=rev{return Err("STALE_REVISION")}
                    if t.offers.iter().any(|o|o.cash==0&&o.items.is_empty()){return Err("BOTH_OFFERS_REQUIRED")}
                    t.accepted[side]=true;
                    if t.accepted==[true;2] {
                        for side in 0..2 {
                            let p=t.people[side];let own=&t.offers[side];let rhs=&t.offers[1-side];
                            self.release_offer(p,own)?;
                            let w=self.players.get_mut(&p).unwrap();
                            w.balance=w.balance-own.cash+rhs.cash;
                            self.journal.push(("trade".into(),p,rhs.cash-own.cash));
                            for (&sku,&q) in &own.items {
                                let slot=w.items.entry(sku).or_default(); if *slot<q{return Err("RESERVATION_MISMATCH")}
                                *slot-=q;self.item_journal.push((p,sku,-q));
                            }
                            for (&sku,&q) in &rhs.items {
                                *w.items.entry(sku).or_default()+=q;self.item_journal.push((p,sku,q));
                            }
                            self.members.remove(&p);
                        }
                        t.state=State::Committed;
                    }
                    self.trades.insert(id,t.clone());Ok(Reply::Trade(id,t))
                }
                Command::Cancel(id)=>{
                    let (mut t,_)=self.member(actor,id)?;
                    if matches!(t.state,State::Open|State::Invited) { self.close(&t)?;t.state=State::Cancelled; }
                    self.trades.insert(id,t.clone());Ok(Reply::Trade(id,t))
                }
            }
        }
        fn member(&self,actor:Id,id:Id)->Res<(Trade,usize)> {
            let t=self.trades.get(&id).ok_or("TRADE_NOT_FOUND")?;
            let side=t.people.iter().position(|&p|p==actor).ok_or("TRADE_NOT_FOUND")?;
            Ok((t.clone(),side))
        }
        fn release_offer(&mut self,actor:Id,offer:&Offer)->Res<()> {
            let w=self.players.get_mut(&actor).unwrap();
            w.reserved-=offer.cash;
            for (&sku,&q) in &offer.items{*w.held.entry(sku).or_default()-=q;}
            if w.reserved<0||w.held.values().any(|&n|n<0){return Err("RESERVATION_MISMATCH")}Ok(())
        }
        fn close(&mut self,t:&Trade)->Res<()> {
            if t.state==State::Open {for side in 0..2 {self.release_offer(t.people[side],&t.offers[side])?;self.members.remove(&t.people[side]);}}
            Ok(())
        }
        fn expire(&mut self,now:u64)->Res<()> {
            let due:Vec<_>=self.trades.iter().filter(|(_,t)|matches!(t.state,State::Open|State::Invited)&&t.expires<=now)
                .map(|(&id,t)|(id,t.clone())).collect();
            for (id,mut t) in due {self.close(&t)?;t.state=State::Expired;self.trades.insert(id,t);}
            Ok(())
        }
        fn check(&self)->Res<()> {
            let mut active=HashSet::new();
            for (&actor,w) in &self.players {
                if w.reserved<0||w.reserved>w.balance||w.balance>1_000_000_000_000_000{return Err("WALLET_INVARIANT")}
                if w.items.iter().any(|(_,q)|!(0..=1_000_000).contains(q)) ||
                   w.held.iter().any(|(sku,q)|*q<0||*q>w.items.get(sku).copied().unwrap_or(0)){return Err("ITEM_INVARIANT")}
                let wallet_sum=self.journal.iter().filter(|(_,p,_)|*p==actor).map(|(_,_,n)|n).sum::<i64>();
                if wallet_sum!=w.balance{return Err("LEDGER_INVARIANT")}
                for (&sku,&qty) in &w.items{
                    let sum=self.item_journal.iter().filter(|(p,s,_)|*p==actor&&*s==sku).map(|(_,_,q)|q).sum::<i64>();
                    if sum!=qty{return Err("ITEM_LEDGER_INVARIANT")}
                }
            }
            for (&id,t) in &self.trades {
                if t.state==State::Open {
                    for side in 0..2 {
                        let p=t.people[side];let w=&self.players[&p];let o=&t.offers[side];
                        if !active.insert(p)||self.members.get(&p)!=Some(&id)||w.reserved!=o.cash||
                            w.held.iter().any(|(sku,q)|*q!=o.items.get(sku).copied().unwrap_or(0)){return Err("ACTIVE_TRADE_INVARIANT")}
                    }
                }
            }
            if active.len()!=self.members.len(){return Err("ACTIVE_TRADE_INVARIANT")}
            Ok(())
        }
    }
    fn fixture()->Economy {let mut e=Economy::default();for p in 1..=3{e.bootstrap(p);} e}
    fn jar()->Offer {Offer{cash:0,items:BTreeMap::from([("jar",1)])}}
    fn cash()->Offer {Offer{cash:5000,items:Items::new()}}
    fn trade_fixture()->(Economy,Id) {
        let mut e=fixture();
        e.apply(1,1,Command::Buy("jar",1),0).unwrap();
        let Reply::Trade(tid,_)=e.apply(1,2,Command::Invite(2),1).unwrap() else {panic!()};
        e.apply(2,1,Command::Join(tid),2).unwrap();
        e.apply(1,3,Command::Offer(tid,0,jar()),3).unwrap();
        e.apply(2,2,Command::Offer(tid,1,cash()),4).unwrap();
        (e,tid)
    }
    #[test] fn bootstrap_and_shift_are_once_only() {
        let mut e=fixture();e.bootstrap(1);e.verified_shift(1,44).unwrap();e.verified_shift(1,44).unwrap();
        assert_eq!(e.players[&1].balance,INITIAL_SATANG+SHIFT_SATANG);
        assert_eq!(e.verified_shift(2,44),Err("SHIFT_OWNER_MISMATCH"));e.check().unwrap();
    }
    #[test] fn buy_retry_and_conflicting_payload() {
        let mut e=fixture();let receipt=e.apply(1,11,Command::Buy("jar",1),0).unwrap();
        assert_eq!(e.apply(1,11,Command::Buy("jar",1),100).unwrap(),receipt);
        assert_eq!(e.apply(1,11,Command::Buy("jar",2),101),Err("OP_ID_REUSED"));
        assert_eq!(e.players[&1].balance,7500);
        assert_eq!(e.players[&1].items["jar"],1);
    }
    #[test] fn invalid_qty_unavailable_and_consume() {
        let mut e=fixture();assert_eq!(e.apply(1,1,Command::Buy("jar",0),0),Err("INVALID_QUANTITY"));
        assert_eq!(e.apply(1,1,Command::Buy("jar",100),0),Err("INSUFFICIENT_FUNDS"));
        e.apply(1,1,Command::Buy("water",1),0).unwrap();e.apply(1,2,Command::Consume("water",1),0).unwrap();
        assert_eq!(e.apply(1,3,Command::Consume("water",1),0),Err("INSUFFICIENT_ITEMS"));
        assert_eq!(e.players[&1].balance,9000);
    }
    #[test] fn invite_does_not_reserve_target_and_only_target_joins() {
        let mut e=fixture();let Reply::Trade(tid,_)=e.apply(1,1,Command::Invite(2),0).unwrap() else{panic!()};
        assert!(e.members.is_empty());assert_eq!(e.apply(1,2,Command::Join(tid),0),Err("RECIPIENT_MUST_JOIN"));
        assert_eq!(e.apply(3,1,Command::Join(tid),0),Err("TRADE_NOT_FOUND"));
    }
    #[test] fn trade_reserves_spendable_assets_and_rejects_other_trade() {
        let(mut e,tid)=trade_fixture();assert_eq!(e.players[&2].reserved,5000);assert_eq!(e.players[&1].held["jar"],1);
        assert_eq!(e.apply(2,3,Command::Buy("jar",3),5),Err("INSUFFICIENT_FUNDS"));
        assert_eq!(e.apply(3,1,Command::Invite(1),5),Err("TRADE_UNAVAILABLE"));
        assert_eq!(e.apply(3,2,Command::Accept(tid,2),5),Err("TRADE_NOT_FOUND"));
    }
    #[test] fn offer_edit_revokes_acceptance_and_failed_edit_rolls_back() {
        let(mut e,tid)=trade_fixture();
        e.apply(1,4,Command::Accept(tid,2),5).unwrap();
        assert_eq!(e.apply(1,5,Command::Offer(tid,2,Offer{cash:0,items:BTreeMap::from([("jar",2)])}),6),Err("INSUFFICIENT_ITEMS"));
        assert_eq!(e.players[&1].held["jar"],1);assert!(e.trades[&tid].accepted[0]);
        e.apply(2,3,Command::Offer(tid,2,Offer{cash:4500,items:Items::new()}),7).unwrap();
        assert_eq!(e.trades[&tid].accepted,[false,false]);
        assert_eq!(e.apply(1,6,Command::Accept(tid,2),8),Err("STALE_REVISION"));
    }
    #[test] fn commit_conserves_and_retry_after_lost_ack() {
        let(mut e,tid)=trade_fixture();
        let before:i64=e.players.values().map(|w|w.balance).sum();
        e.apply(1,4,Command::Accept(tid,2),5).unwrap();
        let receipt=e.apply(2,3,Command::Accept(tid,2),6).unwrap();
        assert_eq!(e.apply(2,3,Command::Accept(tid,2),7).unwrap(),receipt);
        e.apply(2,99,Command::Accept(tid,2),8).unwrap();
        assert_eq!(e.trades[&tid].state,State::Committed);
        assert_eq!(e.players[&1].balance,12500);assert_eq!(e.players[&2].balance,5000);
        assert_eq!(e.players[&1].items["jar"],0);assert_eq!(e.players[&2].items["jar"],1);
        assert_eq!(e.players.values().map(|w|w.balance).sum::<i64>(),before);
        assert!(e.members.is_empty());e.check().unwrap();
    }
    #[test] fn cancel_expire_and_retry_leave_no_reservations() {
        let(mut e,tid)=trade_fixture();
        e.apply(1,4,Command::Cancel(tid),6).unwrap();
        e.apply(2,3,Command::Accept(tid,2),7).unwrap();
        assert_eq!(e.trades[&tid].state,State::Cancelled);
        assert_eq!(e.players[&1].held["jar"],0);assert_eq!(e.players[&2].reserved,0);
        let(mut e,tid)=trade_fixture();e.apply(1,4,Command::Accept(tid,2),125).unwrap();
        assert_eq!(e.trades[&tid].state,State::Expired);assert_eq!(e.players[&2].reserved,0);assert!(e.members.is_empty());
    }
    #[test] fn simultaneous_accept_retry_effect_once_under_reference_lock() {
        let(e,tid)=trade_fixture();let e=Arc::new(Mutex::new(e));let gate=Arc::new(Barrier::new(3));
        let handles:Vec<_>=[(1,4),(2,3),(2,3)].into_iter().map(|(p,op)|{
            let(e,gate)=(e.clone(),gate.clone());thread::spawn(move||{
                gate.wait();e.lock().unwrap().apply(p,op,Command::Accept(tid,2),5).unwrap();
            })}).collect();
        for h in handles{h.join().unwrap();}
        let e=e.lock().unwrap();assert_eq!(e.trades[&tid].state,State::Committed);
        assert_eq!(e.players[&1].balance,12500);assert_eq!(e.players[&2].items["jar"],1);e.check().unwrap();
    }
    #[test] fn concurrent_cancel_and_final_accept_one_terminal_state() {
        let(mut e,tid)=trade_fixture();e.apply(1,4,Command::Accept(tid,2),5).unwrap();
        let e=Arc::new(Mutex::new(e));let gate=Arc::new(Barrier::new(2));
        let handles:Vec<_>=[(1,5,Command::Cancel(tid)),(2,3,Command::Accept(tid,2))].into_iter().map(|(p,op,cmd)|{let(e,g)=(e.clone(),gate.clone());
            thread::spawn(move||{g.wait();e.lock().unwrap().apply(p,op,cmd,6).unwrap();})}).collect();
        for h in handles{h.join().unwrap();}
        let e=e.lock().unwrap();assert!(matches!(e.trades[&tid].state,State::Committed|State::Cancelled));
        assert!(e.members.is_empty());assert_eq!(e.players[&2].reserved,0);e.check().unwrap();
    }
    #[test] fn persistent_gate_stays_closed(){assert!(!PERSISTENT_ECONOMY_ENABLED);assert_eq!(ECONOMY_SCHEMA_VERSION,1);}
}
