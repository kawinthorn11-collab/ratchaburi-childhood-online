// Session-only community activities. No currency, inventory, persistent identity,
// or valuable rewards are granted by this module. Position derives from the
// legacy movement relay, so this is intentionally NOT an anti-cheat boundary
// for the future authoritative economy.
use std::collections::HashMap;

const ROUND_MS: u64 = 20 * 60 * 1000;
const GOAL: u32 = 10;
const INVITE_TTL_MS: u64 = 60_000;
const INVITE_COOLDOWN_MS: u64 = 8_000;
const PARTY_LIMIT: usize = 4;
const POINTS: [(&str, f64, f64); 5] = [
    ("pavilion", -15.0, 15.0),
    ("riverside", -6.0, 18.0),
    ("dragon-bank", 15.0, 18.0),
    ("red-gate", 32.0, 18.0),
    ("pier-bank", 62.0, 19.0),
];
#[derive(Clone, Debug)]
pub struct Peer {
    pub name: String,
    pub x: f64,
    pub z: f64,
}
pub type Peers = HashMap<u64, Peer>;

#[derive(Clone, Debug)]
pub enum Action {
    Status,
    Cleanup(String),
    Invite(u64),
    InviteAccept(u64),
    InviteDecline(u64),
    PartyLeave,
}
#[derive(Debug)]
pub struct Delivery {
    pub to: u64,
    pub json: String,
}
pub struct CommunityState {
    round: u64,
    total: u32,
    marks: HashMap<u64, u8>,
    pending: HashMap<(u64,u64),u64>, // sender, receiver -> expires
    cooldown: HashMap<u64,u64>,
    parties: HashMap<u64,Vec<u64>>,
    membership: HashMap<u64,u64>,
    next_party: u64,
}
impl CommunityState {
    pub fn new() -> Self {
        Self {round:0,total:0,marks:HashMap::new(),pending:HashMap::new(),
              cooldown:HashMap::new(),parties:HashMap::new(),membership:HashMap::new(),next_party:1}
    }
    fn refresh(&mut self, now: u64, peers: &Peers) {
        let round=now/ROUND_MS;
        if round!=self.round {self.round=round;self.total=0;self.marks.clear();}
        self.pending.retain(|(a,b),expiry| *expiry>now&&peers.contains_key(a)&&peers.contains_key(b));
        self.cooldown.retain(|id,until| *until>now&&peers.contains_key(id));
    }
    fn send(to:u64, json:String) -> Delivery { Delivery{to,json} }
    fn state_json(&self,id:u64, ack:Option<(&str,bool,&str)>)->String {
        let mask=self.marks.get(&id).copied().unwrap_or(0);
        let mine=POINTS.iter().enumerate().filter(|(i,_)|mask&(1<<i)!=0)
            .map(|(_,p)|format!("\"{}\"",p.0)).collect::<Vec<_>>().join(",");
        let (kind,extra)=if let Some((point,ok,reason))=ack {
            ("cleanup_ack",format!(",\"point\":\"{}\",\"ok\":{},\"reason\":\"{}\"",crate::json_escape(point),ok,reason))
        } else {("cleanup_state",String::new())};
        format!("{{\"type\":\"community_event\",\"kind\":\"{}\",\"eventId\":\"river-cleanup-v1:{}\",\"total\":{},\"goal\":{},\"mine\":[{}]{}}}",
                kind,self.round,self.total,GOAL,mine,extra)
    }
    fn party_state(&self,id:u64,peers:&Peers)->Delivery {
        let members=self.membership.get(&id).and_then(|party|self.parties.get(party))
            .map(|list|list.iter().filter_map(|who|peers.get(who).map(|p|
                format!("{{\"id\":{},\"name\":\"{}\"}}",who,crate::json_escape(&p.name))))
                .collect::<Vec<_>>().join(",")).unwrap_or_default();
        Self::send(id,format!("{{\"type\":\"community_event\",\"kind\":\"party_state\",\"members\":[{}]}}",members))
    }
    fn invite_result(id:u64,target:u64,ok:bool,reason:&str)->Delivery {
        Self::send(id,format!("{{\"type\":\"community_event\",\"kind\":\"invite_result\",\"target\":{},\"ok\":{},\"reason\":\"{}\"}}",target,ok,reason))
    }
    fn nearby(peers:&Peers,a:u64,b:u64,range:f64)->bool {
        match (peers.get(&a),peers.get(&b)) {
            (Some(p),Some(q)) => (p.x-q.x).hypot(p.z-q.z)<=range,
            _=>false
        }
    }
    fn leave(&mut self,id:u64,peers:&Peers)->Vec<Delivery>{
        let mut out=Vec::new();
        if let Some(party)=self.membership.remove(&id) {
            let list=self.parties.get_mut(&party).map(|members|{
                members.retain(|who|*who!=id&&peers.contains_key(who));members.clone()
            }).unwrap_or_default();
            if list.len()<2 {
                self.parties.remove(&party);
                for who in &list {self.membership.remove(who);}
            }
            for who in list {out.push(self.party_state(who,peers));}
        }
        if peers.contains_key(&id){out.push(self.party_state(id,peers));}
        out
    }
    pub fn disconnect(&mut self,id:u64,peers:&Peers)->Vec<Delivery>{
        self.pending.retain(|(a,b),_|*a!=id&&*b!=id);
        self.cooldown.remove(&id);
        // Completed contributions are retained until next round. This is
        // intentionally session-scoped, not a permanent or valuable reward.
        self.leave(id,peers)
    }
    pub fn apply(&mut self,id:u64, action:Action, now:u64, peers:&Peers)->Vec<Delivery>{
        if !peers.contains_key(&id){return vec![];}
        self.refresh(now,peers);
        match action {
            Action::Status=>vec![Self::send(id,self.state_json(id,None)),self.party_state(id,peers)],
            Action::Cleanup(point)=>{
                let Some((i,&(_,x,z)))=POINTS.iter().enumerate().find(|(_,p)|p.0==point) else {
                    return vec![Self::send(id,self.state_json(id,Some(("invalid",false,"invalid"))))];
                };
                let p=&peers[&id];
                let bit=1u8<<i;
                let reason=if self.total>=GOAL {"complete"}
                else if (p.x-x).hypot(p.z-z)>2.0 || !p.x.is_finite() || !p.z.is_finite() {"far"}
                else if self.marks.get(&id).copied().unwrap_or(0)&bit!=0 {"duplicate"}
                else {""};
                if !reason.is_empty(){return vec![Self::send(id,self.state_json(id,Some((&point,false,reason))))];}
                *self.marks.entry(id).or_default()|=bit;
                self.total+=1;
                let mut out=vec![Self::send(id,self.state_json(id,Some((&point,true,""))))];
                for other in peers.keys().copied().filter(|other|*other!=id) {
                    out.push(Self::send(other,self.state_json(other,None)));
                }
                out
            }
            Action::Invite(target)=>{
                if id==target || !Self::nearby(peers,id,target,40.0) {return vec![Self::invite_result(id,target,false,"far")];}
                if self.membership.contains_key(&target) {return vec![Self::invite_result(id,target,false,"already_grouped")];}
                if self.membership.get(&id).and_then(|p|self.parties.get(p)).map_or(false,|p|p.len()>=PARTY_LIMIT) {return vec![Self::invite_result(id,target,false,"full")];}
                if self.cooldown.contains_key(&id) || self.pending.keys().any(|(a,b)|*a==id||*b==target){
                    return vec![Self::invite_result(id,target,false,"wait")];
                }
                self.cooldown.insert(id,now.saturating_add(INVITE_COOLDOWN_MS));
                self.pending.insert((id,target), now.saturating_add(INVITE_TTL_MS));
                vec![Self::invite_result(id,target,true,"sent"),
                     Self::send(target,format!("{{\"type\":\"community_event\",\"kind\":\"invite\",\"from\":{},\"name\":\"{}\"}}",id,crate::json_escape(&peers[&id].name)))]
            }
            Action::InviteDecline(from)=>{
                if self.pending.remove(&(from,id)).is_none(){return vec![Self::invite_result(id,from,false,"expired")];}
                vec![Self::invite_result(id,from,true,"declined"), Self::invite_result(from,id,false,"declined")]
            }
            Action::InviteAccept(from)=>{
                if self.pending.remove(&(from,id)).is_none(){return vec![Self::invite_result(id,from,false,"expired")];}
                if !Self::nearby(peers,id,from,60.0)||self.membership.contains_key(&id) {
                    return vec![Self::invite_result(id,from,false,"unavailable"),Self::invite_result(from,id,false,"unavailable")];
                }
                let party=if let Some(&party)=self.membership.get(&from){party}else{
                    let party=self.next_party;
                    self.next_party=self.next_party.saturating_add(1);
                    self.parties.insert(party,vec![from]);self.membership.insert(from,party);party
                };
                let members=self.parties.get_mut(&party).expect("party membership");
                if members.len()>=PARTY_LIMIT{return vec![Self::invite_result(id,from,false,"full"),Self::invite_result(from,id,false,"full")];}
                members.push(id);let ids=members.clone();
                self.membership.insert(id,party);
                self.pending.retain(|(_,b),_|*b!=id);
                let mut out=vec![Self::invite_result(id,from,true,"accepted"),Self::invite_result(from,id,true,"accepted")];
                for who in ids {out.push(self.party_state(who,peers));}
                out
            }
            Action::PartyLeave=>self.leave(id,peers),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn peers()->Peers {
        HashMap::from([(1,Peer{name:"A".into(),x:-15.,z:15.}),
                       (2,Peer{name:"B".into(),x:-15.,z:15.}),
                       (3,Peer{name:"Far".into(),x:700.,z:-500.})])
    }
    #[test]
    fn cleanup_is_shared_and_deduplicated_per_session() {
        let mut p=peers();let mut c=CommunityState::new();let now=3*ROUND_MS;
        let o=c.apply(3,Action::Cleanup("pavilion".into()),now,&p);
        assert!(o[0].json.contains("\"reason\":\"far\""));
        let o=c.apply(1,Action::Cleanup("pavilion".into()),now,&p);
        assert_eq!(o.len(),3);assert!(o[0].json.contains("\"total\":1"));
        assert!(o[0].json.contains("\"mine\":[\"pavilion\"]"));
        assert!(c.apply(1,Action::Cleanup("pavilion".into()),now,&p)[0].json.contains("duplicate"));
        for who in [1,2] {for (point,x,z) in POINTS {if who==1&&point=="pavilion"{continue;}
            p.get_mut(&who).unwrap().x=x;p.get_mut(&who).unwrap().z=z;
            c.apply(who,Action::Cleanup(point.into()),now,&p);
        }}
        assert_eq!(c.total,10);
        assert!(c.apply(2,Action::Cleanup("pier-bank".into()),now,&p)[0].json.contains("complete"));
        assert!(c.apply(2,Action::Status,now+ROUND_MS,&p)[0].json.contains("\"total\":0"));
    }
    #[test]
    fn invitations_require_consent_nearby_and_expire() {
        let mut c=CommunityState::new();let p=peers();let now=ROUND_MS;
        assert!(c.apply(1,Action::Invite(3),now,&p)[0].json.contains("far"));
        assert!(c.apply(2,Action::InviteAccept(1),now,&p)[0].json.contains("expired"));
        let outgoing=c.apply(1,Action::Invite(2),now,&p);
        assert_eq!(outgoing.len(),2);assert!(outgoing[1].json.contains("\"from\":1"));
        assert!(c.membership.is_empty()); // consent is necessary
        assert!(c.apply(2,Action::InviteAccept(1),now+INVITE_TTL_MS+1,&p)[0].json.contains("expired"));
        c.apply(1,Action::Invite(2),now+INVITE_TTL_MS+2,&p);
        let accepted=c.apply(2,Action::InviteAccept(1),now+INVITE_TTL_MS+3,&p);
        assert!(accepted.iter().any(|d|d.to==1&&d.json.contains("party_state")&&d.json.contains("\"id\":2")));
        c.apply(2,Action::PartyLeave,now+INVITE_TTL_MS+4,&p);
        assert!(c.membership.is_empty());
    }
    #[test]
    fn disconnect_clears_pending_and_party() {
        let mut c=CommunityState::new();let mut p=peers();
        c.apply(1,Action::Invite(2),42,&p);c.apply(2,Action::InviteAccept(1),43,&p);
        p.remove(&2);let out=c.disconnect(2,&p);
        assert!(c.membership.is_empty());assert_eq!(out.len(),1);assert_eq!(out[0].to,1);
    }
}
