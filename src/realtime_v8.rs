//! Bounded, proximity-scoped WebSocket transport for the existing client-authoritative
//! movement protocol. This does not make movement, economy or identity authoritative.
use super::{json_escape, send_ws_frame, unix_ms, ClientConn, PlayerState, WorldState, MAX_PLAYERS};
use std::{
    collections::{HashMap, HashSet, VecDeque},
    env, io::{self, Read}, net::{Shutdown, TcpStream},
    sync::{Arc, Condvar, Mutex, atomic::{AtomicU64, Ordering}},
    thread, time::{Duration, Instant},
};

const TICK:Duration=Duration::from_millis(100);
const ENTER_RADIUS:f64=125.0;
const LEAVE_RADIUS:f64=155.0;
const MAX_FRAME:usize=4096;
const RELIABLE_CAP:usize=64;

#[derive(Default)]
struct Queue {
    reliable:VecDeque<(u8,Vec<u8>)>,
    snapshot:Option<Vec<String>>,
    closed:bool,
}
pub(crate) struct Outbox { queue:Mutex<Queue>, wake:Condvar }
impl Outbox {
    fn new()->Self {Self{queue:Mutex::new(Queue::default()),wake:Condvar::new()}}
    fn close(&self) {
        if let Ok(mut q)=self.queue.lock() {q.closed=true;self.wake.notify_all();}
    }
    fn reliable(&self, opcode:u8,payload:Vec<u8>)->bool {
        let Ok(mut q)=self.queue.lock() else {return false;};
        if q.closed{return false;}
        if q.reliable.len()>=RELIABLE_CAP {
            STATS.queue_overflows.fetch_add(1,Ordering::Relaxed);
            q.closed=true;self.wake.notify_all();return false;
        }
        q.reliable.push_back((opcode,payload));
        STATS.queue_high.fetch_max(q.reliable.len() as u64,Ordering::Relaxed);
        self.wake.notify_one();true
    }
    pub(crate) fn reliable_text(&self,text:String)->bool {self.reliable(1,text.into_bytes())}
    // Membership notices and the latest full snapshot are published atomically in
    // the queue. A blocked writer may skip older snapshots, never membership notices.
    fn update(&self, events:Vec<String>,snapshot:Option<Vec<String>>) {
        let Ok(mut q)=self.queue.lock() else {return;};
        if q.closed{return;}
        if q.reliable.len()+events.len()>RELIABLE_CAP {
            STATS.queue_overflows.fetch_add(1,Ordering::Relaxed);
            q.closed=true; self.wake.notify_all(); return;
        }
        for text in events {q.reliable.push_back((1,text.into_bytes()));}
        STATS.queue_high.fetch_max(q.reliable.len() as u64,Ordering::Relaxed);
        if let Some(snapshot)=snapshot {
            if q.snapshot.replace(snapshot).is_some() {STATS.coalesced.fetch_add(1,Ordering::Relaxed);}
        }
        self.wake.notify_one();
    }
    fn next(&self)->Option<Outbound> {
        let mut q=self.queue.lock().ok()?;
        loop {
            if q.closed{return None;}
            if let Some((opcode,payload))=q.reliable.pop_front(){return Some(Outbound::Reliable(opcode,payload));}
            if let Some(snapshot)=q.snapshot.take(){return Some(Outbound::Snapshot(snapshot));}
            q=self.wake.wait(q).ok()?;
        }
    }
}
enum Outbound {Reliable(u8,Vec<u8>),Snapshot(Vec<String>)}
fn write_counted(stream:&mut TcpStream,opcode:u8,payload:&[u8])->io::Result<()> {
    send_ws_frame(stream,opcode,payload)?;
    let header=if payload.len()<=125 {2} else if payload.len()<=65535 {4} else {10};
    STATS.bytes_out.fetch_add((header+payload.len()) as u64,Ordering::Relaxed);
    STATS.frames_out.fetch_add(1,Ordering::Relaxed);
    Ok(())
}
fn writer(mut stream:TcpStream,outbox:Arc<Outbox>) {
    let _=stream.set_write_timeout(Some(Duration::from_secs(2)));
    while let Some(msg)=outbox.next() {
        let result=match msg {
            Outbound::Reliable(op,payload)=>write_counted(&mut stream,op,&payload),
            Outbound::Snapshot(frames)=>{
                let mut result=Ok(());
                for f in frames {if let Err(e)=write_counted(&mut stream,1,f.as_bytes()){result=Err(e);break;}}
                result
            }
        };
        if result.is_err(){STATS.write_errors.fetch_add(1,Ordering::Relaxed);break;}
    }
    outbox.close();
    let _=stream.shutdown(Shutdown::Both);
}
pub(crate) struct Stats {
    bytes_in:AtomicU64,bytes_out:AtomicU64,frames_out:AtomicU64,ticks:AtomicU64,
    tick_us:AtomicU64,tick_max_us:AtomicU64,tick_overruns:AtomicU64,
    queue_high:AtomicU64,queue_overflows:AtomicU64,coalesced:AtomicU64,
    write_errors:AtomicU64,rejected:AtomicU64,snapshots:AtomicU64,
}
pub(crate) static STATS:Stats=Stats{
    bytes_in:AtomicU64::new(0),bytes_out:AtomicU64::new(0),frames_out:AtomicU64::new(0),ticks:AtomicU64::new(0),
    tick_us:AtomicU64::new(0),tick_max_us:AtomicU64::new(0),tick_overruns:AtomicU64::new(0),
    queue_high:AtomicU64::new(0),queue_overflows:AtomicU64::new(0),coalesced:AtomicU64::new(0),
    write_errors:AtomicU64::new(0),rejected:AtomicU64::new(0),snapshots:AtomicU64::new(0),
};
impl Stats {
    pub(crate) fn json(&self)->String {
        let n=|v:&AtomicU64|v.load(Ordering::Relaxed);
        format!(r#"{{"tickMs":100,"ticks":{},"lastTickUs":{},"maxTickUs":{},"tickOverruns":{},"framesOut":{},"bytesInPayload":{},"bytesOutWs":{},"queuePeak":{},"queueOverflows":{},"coalescedSnapshots":{},"snapshotsQueued":{},"writeErrors":{},"rejectedFrames":{}}}"#,
            n(&self.ticks),n(&self.tick_us),n(&self.tick_max_us),n(&self.tick_overruns),n(&self.frames_out),n(&self.bytes_in),n(&self.bytes_out),n(&self.queue_high),n(&self.queue_overflows),n(&self.coalesced),n(&self.snapshots),n(&self.write_errors),n(&self.rejected))
    }
}
fn in_range(a:&PlayerState,b:&PlayerState,already:bool)->bool {
    if a.riding_on==b.id || b.riding_on==a.id{return true;}
    let radius=if already {LEAVE_RADIUS} else {ENTER_RADIUS};
    (a.x-b.x).powi(2)+(a.z-b.z).powi(2)<=radius*radius
}
pub(crate) fn start_tick(world:Arc<Mutex<WorldState>>) {
    thread::spawn(move || loop {
        let start=Instant::now();
        if let Ok(mut w)=world.lock(){tick(&mut w);}
        let elapsed=start.elapsed();
        let us=elapsed.as_micros().min(u64::MAX as u128) as u64;
        STATS.ticks.fetch_add(1,Ordering::Relaxed);
        STATS.tick_us.store(us,Ordering::Relaxed);
        STATS.tick_max_us.fetch_max(us,Ordering::Relaxed);
        if elapsed>TICK {STATS.tick_overruns.fetch_add(1,Ordering::Relaxed);}
        thread::sleep(TICK.saturating_sub(elapsed));
    });
}
fn tick(w:&mut WorldState) {
    if w.clients.is_empty(){return;}
    let states:HashMap<u64,(PlayerState,u64,String)>=w.clients.iter().map(|(&id,c)|(id,(c.player.clone(),c.revision,c.player.to_json()))).collect();
    let online=states.len();
    let stamp=unix_ms();
    for (&id,c) in &mut w.clients {
        let visible:HashSet<u64>=states.iter().filter_map(|(&other,(p,_,_))|
            (other!=id && in_range(&c.player,p,c.visible.contains(&other))).then_some(other)).collect();
        let membership=visible!=c.visible;
        let changed=membership||visible.iter().any(|other|c.seen_revisions.get(other)!=Some(&states[other].1));
        let mut events=Vec::new();
        if c.seen_online!=online {
            events.push(format!(r#"{{"type":"online_count","online":{online}}}"#));
            c.seen_online=online;
        }
        for &other in c.visible.difference(&visible) {
            let reason=if states.contains_key(&other){"range"}else{"disconnect"};
            events.push(format!(r#"{{"type":"player_leave","id":{other},"reason":"{reason}"}}"#));
        }
        for &other in visible.difference(&c.visible) {
            events.push(format!(r#"{{"type":"player_join","player":{}}}"#,states[&other].2));
        }
        let snapshot=if changed {
            STATS.snapshots.fetch_add(1,Ordering::Relaxed);
            if c.protocol>=2 {
                let players=visible.iter().map(|other|states[other].2.as_str()).collect::<Vec<_>>().join(",");
                Some(vec![format!(r#"{{"type":"snapshot","serverTime":{stamp},"players":[{players}]}}"#)])
            } else {
                // Compatibility with V7 callers who only understand player_state.
                Some(visible.iter().map(|other|format!(r#"{{"type":"player_state","player":{}}}"#,states[other].2)).collect())
            }
        }else{None};
        if changed||!events.is_empty(){c.outbox.update(events,snapshot);}
        c.seen_revisions=visible.iter().map(|id|(*id,states[id].1)).collect();
        c.visible=visible;
    }
}
pub(crate) fn valid_upgrade(headers:&HashMap<String,String>)->bool {
    let eq=|k:&str,v:&str|headers.get(k).is_some_and(|x|x.eq_ignore_ascii_case(v));
    eq("upgrade","websocket") && eq("sec-websocket-version","13") &&
        headers.get("connection").is_some_and(|x|x.split(',').any(|v|v.trim().eq_ignore_ascii_case("upgrade"))) &&
        headers.get("sec-websocket-key").is_some_and(|v|v.len()==24&&v.ends_with("==")&&v.as_bytes()[..22].iter().all(|b|b.is_ascii_alphanumeric()||*b==b'+'||*b==b'/'))
}
pub(crate) fn valid_origin(headers:&HashMap<String,String>)->bool {
    let Some(origin)=headers.get("origin") else {return true;}; // Non-browser clients are not authenticated by Origin.
    let Some(host)=headers.get("host") else {return false;};
    if origin==&format!("https://{host}")||origin==&format!("http://{host}")||origin=="https://kawinthorn11-collab.github.io"{return true;}
    env::var("WS_ALLOWED_ORIGINS").ok().is_some_and(|v|v.split(',').any(|o|o.trim()==origin))
}
pub(crate) fn handle_websocket(mut input:TcpStream,world:Arc<Mutex<WorldState>>) {
    let Ok(output)=input.try_clone() else {return;};
    let outbox=Arc::new(Outbox::new());
    let player_id={
        let mut w=world.lock().unwrap();
        if w.clients.len()>=MAX_PLAYERS {
            // Do not perform the direct rejection IO while holding the mutex.
            drop(w);let mut output=output;let _=send_ws_frame(&mut output,8,&[0x03,0xf5]);return;
        }
        let id=w.next_id.fetch_add(1,Ordering::Relaxed);
        let a=(id as f64)*1.4;
        let player=PlayerState{
            id,name:format!("เด็กเมืองโอ่ง #{}", id),shirt:"#f4f0e6".into(),gender:"male".into(),
            x:a.cos()*3.2,y:0.,z:6.5+a.sin()*2.4,rot:0.,moving:false,bike:false,riding_on:0,
            held:String::new(),seated:false,emote:String::new(),chat:String::new(),collected:0
        };
        let visible:HashSet<u64>=w.clients.iter().filter_map(|(&other,c)|in_range(&player,&c.player,false).then_some(other)).collect();
        let existing=visible.iter().map(|id|w.clients[id].player.to_json()).collect::<Vec<_>>().join(",");
        let seen_revisions=visible.iter().map(|id|(*id,w.clients[id].revision)).collect();
        let online=w.clients.len()+1;
        let welcome=format!(r#"{{"type":"welcome","protocol":2,"online":{online},"id":{id},"self":{},"players":[{existing}],"serverTime":{}}}"#,player.to_json(),unix_ms());
        outbox.reliable_text(welcome);
        w.clients.insert(id,ClientConn{
            outbox:Arc::clone(&outbox),player,revision:0,protocol:1,visible,seen_revisions,seen_online:online,
            last_legacy_chat:String::new(),last_legacy_emote:String::new()
        });
        println!("[ws] player #{} connected (online: {})",id,online); id
    };
    let sender=Arc::clone(&outbox);
    let writer=thread::spawn(move||writer(output,sender));
    let mut window=Instant::now();let mut all=0;let mut state=0;let mut reliable=0;
    let mut legacy_chat=String::new();let mut legacy_emote=String::new();
    loop {
        let (opcode,payload)=match read_ws_frame(&mut input) {
            Ok(frame)=>frame,
            Err(e)=>{if e.kind()==io::ErrorKind::InvalidData{STATS.rejected.fetch_add(1,Ordering::Relaxed);}break;}
        };
        STATS.bytes_in.fetch_add(payload.len() as u64,Ordering::Relaxed);
        if window.elapsed()>=Duration::from_secs(1){window=Instant::now();all=0;state=0;reliable=0;}
        all+=1;
        if all>100{STATS.rejected.fetch_add(1,Ordering::Relaxed);break;}
        match opcode {
            8=>break,
            9=>{if !outbox.reliable(10,payload){break;}},
            10=>{},
            1=>{
                let Ok(text)=std::str::from_utf8(&payload) else{STATS.rejected.fetch_add(1,Ordering::Relaxed);break;};
                let Some(msg)=FlatMessage::parse(text) else{STATS.rejected.fetch_add(1,Ordering::Relaxed);continue;};
                let kind=msg.string("type").unwrap_or("");
                let mut event_like=false;
                if kind=="state"||kind=="join" {
                    state+=1;
                    if state>40 {STATS.rejected.fetch_add(1,Ordering::Relaxed);continue;}
                    if let Some(s)=msg.string("chat").map(|s|clean(s,48)) {
                        event_like|=!s.is_empty()&&s!=legacy_chat; legacy_chat=s;
                    }
                    if let Some(s)=msg.string("emote").map(|s|clean(s,16)) {
                        event_like|=!s.is_empty()&&s!=legacy_emote;legacy_emote=s;
                    }
                } else if matches!(kind,"chat"|"emote"|"community_action"){event_like=true;} else {continue;}
                if event_like {reliable+=1;}
                let allow_event=!event_like||reliable<=12;
                if !allow_event {
                    STATS.rejected.fetch_add(1,Ordering::Relaxed);
                    if !outbox.reliable_text(r#"{"type":"event_rejected","reason":"rate_limit"}"#.into()){break;}
                    if !matches!(kind,"state"|"join"){continue;}
                }
                if kind=="community_action"{crate::process_community_message(player_id,&msg,&world);}
                else {process_message(player_id,&msg,&world,allow_event);}
            }
            _=>break,
        }
    }
    outbox.close();
    let _=input.shutdown(Shutdown::Both);
    if let Ok(mut w)=world.lock() {
        w.clients.remove(&player_id);
        w.community_disconnect(player_id);
        for c in w.clients.values_mut() {
            if c.player.riding_on==player_id {c.player.riding_on=0;c.revision+=1;}
        }
        println!("[ws] player #{} disconnected (online: {})",player_id,w.clients.len());
    }
    let _=writer.join();
}
fn clean(s:&str,n:usize)->String {s.trim().chars().filter(|c|!c.is_control()).take(n).collect()}
fn process_message(id:u64,msg:&FlatMessage,world:&Arc<Mutex<WorldState>>,allow_event:bool) {
    let kind=msg.string("type").unwrap_or("");
    let Ok(mut w)=world.lock() else{return;};
    let Some(old)=w.clients.get(&id) else{return;};
    let candidate=msg.number("riding_on").filter(|n|*n>=0.&&n.fract()==0.&&*n<=(u64::MAX as f64)).map(|n|n as u64);
    let ride=candidate.filter(|target|*target==0||*target==old.player.riding_on||
        *target!=id&&w.clients.get(target).is_some_and(|other|other.player.bike &&
            (other.player.x-old.player.x).powi(2)+(other.player.z-old.player.z).powi(2)<36.));
    let c=w.clients.get_mut(&id).unwrap();
    let mut event=None;
    if matches!(kind,"state"|"join"){
        let prev=c.player.clone();
        let p=&mut c.player;
        if let Some(name)=msg.string("name").map(|s|clean(s,18)).filter(|s|!s.is_empty()){p.name=name;}
        if let Some(shirt)=msg.string("shirt").filter(|s|s.len()==7&&s.starts_with('#')&&s.as_bytes()[1..].iter().all(|b|b.is_ascii_hexdigit())){p.shirt=shirt.into();}
        if let Some(g)=msg.string("gender").filter(|g|matches!(*g,"male"|"female")){p.gender=g.into();}
        if let Some(v)=msg.number("x"){p.x=v.clamp(-1500.,1500.);}
        if let Some(v)=msg.number("y"){p.y=v.clamp(-2.,15.);}
        if let Some(v)=msg.number("z"){p.z=v.clamp(-1500.,1500.);}
        if let Some(v)=msg.number("rot"){p.rot=v.rem_euclid(std::f64::consts::TAU);}
        if let Some(v)=msg.boolean("moving"){p.moving=v;}
        if let Some(v)=msg.boolean("bike"){p.bike=v;}
        if let Some(v)=ride{p.riding_on=v;}
        if let Some(v)=msg.string("held"){p.held=clean(v,16);}
        if let Some(v)=msg.boolean("seated"){p.seated=v;}
        if let Some(v)=msg.number("collected"){p.collected=v.clamp(0.,99.) as u32;}
        if msg.number("protocol")==Some(2.) {c.protocol=2;}
        if *p!=prev {c.revision=c.revision.wrapping_add(1);}
        if c.protocol<2 {
            let chat=msg.string("chat").map(|s|clean(s,48));
            let emote=msg.string("emote").map(|s|clean(s,16));
            if let Some(value)=chat{
                if !value.is_empty()&&value!=c.last_legacy_chat{event=Some(("chat",value.clone()));}
                c.last_legacy_chat=value;
            }
            if let Some(value)=emote {
                if event.is_none() && !value.is_empty()&&value!=c.last_legacy_emote{event=Some(("emote",value.clone()));}
                c.last_legacy_emote=value;
            }
        }
    }else if matches!(kind,"chat"|"emote"){
        let text=msg.string("text").or_else(||msg.string(kind)).map(|s|clean(s,if kind=="chat"{48}else{16}));
        if let Some(text)=text.filter(|s|!s.is_empty()){event=Some((kind,text));}
    }
    let player=c.player.clone();
    if let Some((kind,text))=event.filter(|_|allow_event) {
        let event_id=w.next_event;w.next_event=w.next_event.wrapping_add(1);
        let body=format!(r#"{{"type":"player_event","id":{id},"kind":"{kind}","text":"{}","eventId":{event_id}}}"#,json_escape(&text));
        for (&other,c) in &mut w.clients {
            // Reliable proximity events won't create an out-of-range avatar. If two
            // freshly connected neighbours have not exchanged joins yet, queue a join first.
            if other==id {continue;}
            if c.visible.contains(&id) || in_range(&c.player,&player,false) {
                if !c.visible.contains(&id) {
                    if !c.outbox.reliable_text(format!(r#"{{"type":"player_join","player":{}}}"#,player.to_json())) {continue;}
                    c.visible.insert(id);
                }
                if c.protocol>=2 {c.outbox.reliable_text(body.clone());}
                else {
                    let mut p=player.clone();
                    if kind=="chat"{p.chat=text.clone();}else{p.emote=text.clone();}
                    c.outbox.reliable_text(format!(r#"{{"type":"player_state","player":{}}}"#,p.to_json()));
                }
            }
        }
    }
}
fn read_ws_frame(input:&mut TcpStream)->io::Result<(u8,Vec<u8>)>{
    let bad=||io::Error::new(io::ErrorKind::InvalidData,"Unsupported or invalid WebSocket frame");
    let mut h=[0u8;2];input.read_exact(&mut h)?;
    let op=h[0]&15;
    // Current game's browser sends single-frame text messages; reject fragmentation,
    // binary, reserved bits/opcodes, unmasked frames and oversized control frames.
    if h[0]&0xf0!=0x80||h[1]&0x80==0||!matches!(op,1|8|9|10){return Err(bad());}
    let mut len=(h[1]&127) as u64;
    if len==126 {let mut b=[0;2];input.read_exact(&mut b)?;len=u16::from_be_bytes(b) as u64;if len<126{return Err(bad());}}
    else if len==127 {let mut b=[0;8];input.read_exact(&mut b)?;len=u64::from_be_bytes(b);if len<65536{return Err(bad());}}
    if len>MAX_FRAME as u64||op>=8&&len>125||op==8&&len==1{return Err(bad());}
    let mut mask=[0u8;4];input.read_exact(&mut mask)?;
    let mut data=vec![0;len as usize];input.read_exact(&mut data)?;
    for (i,b) in data.iter_mut().enumerate(){*b^=mask[i%4];}
    Ok((op,data))
}

#[derive(Debug)]
enum Atom {Text(String),Number(f64),Bool(bool),Null}
/// Bounded top-level scalar object parser, unlike substring searches that can
/// confuse a field name inside a chat string with actual state. Duplicate
/// keys, nonfinite numbers, invalid escapes and nested values are rejected.
pub(crate) struct FlatMessage(HashMap<String,Atom>);
impl FlatMessage {
    pub(crate) fn parse(text:&str)->Option<Self>{
        let mut p=ScalarParser{text,index:0};
        p.space();p.take(b'{')?;p.space();
        let mut fields=HashMap::new();
        if p.peek()==Some(b'}'){p.index+=1;}else{
            loop {
                let key=p.string()?;
                if key.len()>32||fields.len()>=40{return None;}
                p.space();p.take(b':')?;p.space();
                let value=p.value()?;
                if fields.insert(key,value).is_some(){return None;}
                p.space();
                if p.peek()==Some(b'}'){p.index+=1;break;}
                p.take(b',')?;p.space();
            }
        }
        p.space();(p.index==text.len()).then_some(Self(fields))
    }
    pub(crate) fn string(&self,key:&str)->Option<&str>{
        match self.0.get(key)?{Atom::Text(s)=>Some(s),_=>None}
    }
    pub(crate) fn number(&self,key:&str)->Option<f64>{
        match self.0.get(key)?{Atom::Number(n)=>Some(*n),_=>None}
    }
    pub(crate) fn boolean(&self,key:&str)->Option<bool>{
        match self.0.get(key)?{Atom::Bool(b)=>Some(*b),_=>None}
    }
}
struct ScalarParser<'a>{text:&'a str,index:usize}
impl<'a> ScalarParser<'a>{
    fn peek(&self)->Option<u8>{self.text.as_bytes().get(self.index).copied()}
    fn take(&mut self,b:u8)->Option<()>{if self.peek()==Some(b){self.index+=1;Some(())}else{None}}
    fn space(&mut self){while matches!(self.peek(),Some(b' '|b'\r'|b'\n'|b'\t')){self.index+=1;}}
    fn literal(&mut self,s:&str)->Option<()>{if self.text[self.index..].starts_with(s){self.index+=s.len();Some(())}else{None}}
    fn hex(&mut self)->Option<u16>{
        let bytes=self.text.as_bytes().get(self.index..self.index+4)?;
        if !bytes.iter().all(|b|b.is_ascii_hexdigit()){return None;}
        let v=u16::from_str_radix(std::str::from_utf8(bytes).ok()?,16).ok()?;
        self.index+=4;Some(v)
    }
    fn string(&mut self)->Option<String>{
        self.take(b'"')?;
        let mut out=String::new();
        loop{
            match self.peek()?{
                b'"'=>{self.index+=1;return Some(out);},
                b'\\'=>{
                    self.index+=1;
                    let escape=self.peek()?;self.index+=1;
                    match escape {
                        b'"'=>out.push('"'),b'\\'=>out.push('\\'),b'/'=>out.push('/'),
                        b'b'=>out.push('\u{0008}'),b'f'=>out.push('\u{000C}'),
                        b'n'=>out.push('\n'),b'r'=>out.push('\r'),b't'=>out.push('\t'),
                        b'u'=>{
                            let high=self.hex()?;
                            let code=if (0xd800..=0xdbff).contains(&high){
                                self.take(b'\\')?;self.take(b'u')?;
                                let low=self.hex()?;
                                if !(0xdc00..=0xdfff).contains(&low){return None;}
                                0x10000+(((high as u32)-0xd800)<<10)+((low as u32)-0xdc00)
                            }else if(0xdc00..=0xdfff).contains(&high){return None;}else{high as u32};
                            out.push(char::from_u32(code)?);
                        }
                        _=>return None,
                    }
                }
                0..=31=>return None,
                _=>{let c=self.text.get(self.index..)?.chars().next()?;out.push(c);self.index+=c.len_utf8();}
            }
        }
    }
    fn digits(&mut self)->Option<()>{
        let start=self.index;
        while matches!(self.peek(),Some(b'0'..=b'9')){self.index+=1;}
        (self.index!=start).then_some(())
    }
    fn value(&mut self)->Option<Atom>{
        match self.peek()?{
            b'"'=>self.string().map(Atom::Text),
            b't'=>{self.literal("true")?;Some(Atom::Bool(true))},
            b'f'=>{self.literal("false")?;Some(Atom::Bool(false))},
            b'n'=>{self.literal("null")?;Some(Atom::Null)},
            b'-'|b'0'..=b'9'=>{
                let start=self.index;
                if self.peek()==Some(b'-'){self.index+=1;}
                if self.peek()==Some(b'0'){self.index+=1;}else{self.digits()?;}
                if self.peek()==Some(b'.'){self.index+=1;self.digits()?;}
                if matches!(self.peek(),Some(b'e'|b'E')){
                    self.index+=1;
                    if matches!(self.peek(),Some(b'+'|b'-')){self.index+=1;}
                    self.digits()?;
                }
                let value=self.text[start..self.index].parse::<f64>().ok()?;
                value.is_finite().then_some(Atom::Number(value))
            },
            _=>None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn client(id:u64,x:f64)->ClientConn{
        ClientConn {
            outbox:Arc::new(Outbox::new()),
            player:PlayerState {id,x,y:0.,z:0.,rot:0.,moving:false,bike:false,riding_on:0,
                name:format!("P{id}"),shirt:"#112233".into(),gender:"male".into(),held:String::new(),
                seated:false,chat:String::new(),emote:String::new(),collected:0},
            revision:0,protocol:2,visible:HashSet::new(),seen_revisions:HashMap::new(),seen_online:0,
            last_legacy_chat:String::new(),last_legacy_emote:String::new()
        }
    }
    #[test]
    fn bounded_queue_preserves_events_and_replaces_snapshot() {
        let q=Outbox::new();
        q.update(vec!["join".into()],Some(vec!["old".into()]));
        q.reliable_text("chat".into());
        q.update(vec!["leave".into()],Some(vec!["latest".into()]));
        for expected in ["join","chat","leave"] {
            match q.next().unwrap(){Outbound::Reliable(1,v)=>assert_eq!(v,expected.as_bytes()),_=>panic!("Lost reliable frame")}
        }
        match q.next().unwrap(){Outbound::Snapshot(v)=>assert_eq!(v,["latest"]),_=>panic!("No latest snapshot")}
        for _ in 0..RELIABLE_CAP {assert!(q.reliable_text("x".into()));}
        assert!(!q.reliable_text("overflow".into()));
        assert!(q.next().is_none()); // Disconnect rather than silently drop an event.
    }
    #[test]
    fn proximity_hysteresis_and_online_count_are_independent(){
        let mut world=WorldState::new();
        world.clients.insert(1,client(1,0.));
        world.clients.insert(2,client(2,124.));
        world.clients.insert(3,client(3,500.));
        tick(&mut world);
        assert_eq!(world.clients[&1].visible,HashSet::from([2]));
        assert_eq!(world.clients[&1].seen_online,3);
        world.clients.get_mut(&2).unwrap().player.x=145.;
        tick(&mut world);assert!(world.clients[&1].visible.contains(&2));
        world.clients.get_mut(&2).unwrap().player.x=156.;
        tick(&mut world);assert!(!world.clients[&1].visible.contains(&2));
        world.clients.get_mut(&2).unwrap().player.x=145.;
        tick(&mut world);assert!(!world.clients[&1].visible.contains(&2));
        world.clients.get_mut(&2).unwrap().player.x=124.;
        tick(&mut world);assert!(world.clients[&1].visible.contains(&2));
        world.clients.get_mut(&3).unwrap().player.riding_on=1;
        tick(&mut world);assert!(world.clients[&1].visible.contains(&3));
    }
    #[test]
    fn state_validation_and_social_not_in_snapshot(){
        let mut world=WorldState::new();
        world.clients.insert(1,client(1,0.));world.clients.insert(2,client(2,5.));
        tick(&mut world);
        let world=Arc::new(Mutex::new(world));
        let msg=FlatMessage::parse(r##"{"type":"state","protocol":2,"x":9999,"gender":"female","shirt":"#ff9900","held":"fishbucket","chat":"ignored","bike":true}"##).unwrap();
        process_message(1,&msg,&world,true);
        let chat=FlatMessage::parse(r#"{"type":"chat","text":"สวัสดี"}"#).unwrap();
        process_message(2,&chat,&world,true);
        process_message(2,&chat,&world,true);
        let w=world.lock().unwrap();
        let p=&w.clients[&1].player;
        assert_eq!(p.x,1500.);assert_eq!(p.gender,"female");assert_eq!(p.shirt,"#ff9900");
        assert!(p.chat.is_empty());assert!(p.bike);assert_eq!(p.held,"fishbucket");
        let queue=w.clients[&1].outbox.queue.lock().unwrap();
        let events:Vec<_>=queue.reliable.iter().filter_map(|(_,bytes)| {
            let s=std::str::from_utf8(bytes).ok()?;
            s.contains("player_event").then_some(s)
        }).collect();
        assert_eq!(events.len(),2);assert_ne!(events[0],events[1]);
    }
    #[test]
    fn parser_rejects_duplicate_nested_nonfinite_and_invalid_strings(){
        for txt in [r#"{"type":"state","x":1,"x":2}"#,r#"{"type":"state","x":{"x":1}}"#,
            r#"{"type":"state","x":1e999}"#,r#"{"type":"state","x":01}"#,r#"{"type":"state","x":12.}"#,
            r#"{"type":"state","x":1}trailing"#,r#"{"type":"\uD800"}"#,r#"{"type":"state","chat":"\q"}"#]{
            assert!(FlatMessage::parse(txt).is_none(),"{txt}");
        }
        let p=FlatMessage::parse(r#"{"type":"chat","text":"\"x\":444 \uD83D\uDE00","moving":false}"#).unwrap();
        assert_eq!(p.string("text"),Some("\"x\":444 😀"));
        assert_eq!(p.number("x"),None);assert_eq!(p.boolean("moving"),Some(false));
    }
}
