use rand::{seq::SliceRandom, thread_rng, Rng};
use serde::Serialize;
use serde_json::{json, Value};
use std::time::{Duration, Instant};

pub type Result<T = ()> = std::result::Result<T, &'static str>;
pub const LIMIT: Duration = Duration::from_secs(30);
type Kind = &'static str;
const SETS: [&[(Kind, usize)]; 4] = [
    &[
        ("bomb", 4),
        ("defuse", 6),
        ("attack", 4),
        ("skip", 4),
        ("favor", 4),
        ("shuffle", 4),
        ("see", 5),
        ("nope", 5),
        ("taco", 4),
        ("potato", 4),
        ("melon", 4),
        ("beard", 4),
        ("rainbow", 4),
    ],
    &[
        ("implode", 1),
        ("target", 3),
        ("feral", 4),
        ("alter", 4),
        ("reverse", 4),
        ("bottom", 4),
    ],
    &[
        ("streak", 1),
        ("bomb", 1),
        ("catomic", 1),
        ("see5", 1),
        ("alter5", 1),
        ("super", 1),
        ("garbage", 1),
        ("curse", 2),
        ("mark", 3),
        ("swap", 3),
    ],
    &[
        ("bark", 2),
        ("tower", 1),
        ("super", 1),
        ("now", 2),
        ("share", 2),
        ("bury", 2),
        ("potluck", 2),
        ("personal", 4),
        ("take", 4),
    ],
];
#[derive(Clone, Copy, Debug, Serialize)]
struct Card {
    k: Kind,
    set: usize,
    art: usize,
    up: bool,
    marked: bool,
}
fn pack(set: usize) -> Vec<Card> {
    let mut out = vec![];
    for &(k, n) in SETS[set] {
        for _ in 0..n {
            out.push(Card {
                k,
                set,
                art: out.len(),
                up: false,
                marked: false,
            })
        }
    }
    out
}
#[derive(Clone, Default)]
struct Seat {
    hand: Vec<Card>,
    dead: bool,
    blind: bool,
    tower: bool,
    take: Option<usize>,
    bark: Option<Card>,
    last: Option<Card>,
}
impl Seat {
    fn index(&self, k: &str) -> Option<usize> {
        self.hand.iter().position(|c| c.k == k)
    }
    fn has(&self, k: Kind) -> bool {
        self.index(k).is_some()
    }
    fn pop(&mut self, i: usize) -> Card {
        let mut c = self.hand.remove(i);
        c.marked = false;
        c
    }
}
#[derive(Clone, Debug)]
enum Phase {
    Play,
    Counter {
        a: usize,
        k: Kind,
        no: bool,
        wait: Vec<usize>,
    },
    Target(usize, Kind),
    Ask(usize, usize),
    Recover(usize, usize),
    Give(usize, usize),
    View(usize, Kind, usize),
    Insert(usize, Card, bool),
    Collect(Kind, Vec<usize>),
    Defuse(usize, Option<Card>, bool),
    Done,
}
use Phase::*;
#[derive(Clone)]
pub struct Game {
    seats: Vec<Seat>,
    pile: Vec<Card>,
    discard: Vec<Card>,
    recover_limit: usize,
    stash: Vec<Card>,
    turn: usize,
    due: usize,
    attacked: bool,
    reverse: bool,
    phase: Phase,
    pub deadline: Instant,
    pub rev: u64,
    events: Vec<Value>,
    kinds: Vec<Kind>,
    resume: Option<Box<Phase>>,
}
pub fn num(v: &Value) -> Result<usize> {
    v.as_u64()
        .and_then(|x| usize::try_from(x).ok())
        .ok_or("Cần chọn một mục hợp lệ.")
}
fn indices(v: &Value, n: usize) -> Result<Vec<usize>> {
    let mut out = vec![];
    for val in v.as_array().ok_or("Hãy chọn bài.")? {
        let i = num(val)?;
        if i >= n || out.contains(&i) {
            return Err("Vị trí bài không hợp lệ.");
        }
        out.push(i)
    }
    Ok(out)
}
fn combo(cs: &[Card]) -> Result<Kind> {
    let k = cs[0].k;
    if cs.len() == 1
        && !matches!(
            k,
            "defuse"
                | "bomb"
                | "streak"
                | "nope"
                | "taco"
                | "potato"
                | "melon"
                | "beard"
                | "rainbow"
                | "feral"
        )
    {
        return Ok(k);
    }
    if [2, 3].contains(&cs.len()) {
        let base = cs.iter().find(|c| c.k != "feral").map_or("feral", |c| c.k);
        if !matches!(base, "bomb" | "streak")
            && cs.iter().all(|c| {
                c.k == base
                    || c.k == "feral"
                        && matches!(base, "taco" | "potato" | "melon" | "beard" | "rainbow")
            })
        {
            return Ok(if cs.len() == 2 { "pair" } else { "trio" });
        }
    }
    if cs.len() == 5
        && cs
            .iter()
            .enumerate()
            .all(|(i, c)| !matches!(c.k, "bomb" | "streak") && !cs[..i].iter().any(|p| p.k == c.k))
    {
        return Ok("five");
    }
    Err("Chọn một lá hành động, bộ đôi, bộ ba hoặc năm lá khác tên.")
}
impl Game {
    pub fn new(n: usize, sets: [bool; 3]) -> Self {
        let mut deck = pack(0);
        // Reuse one illustration per ordinary kind without shifting the pack's art indices.
        let mut extra = deck.clone();
        extra.dedup_by_key(|c| c.k);
        deck.extend(
            extra
                .into_iter()
                .filter(|c| !matches!(c.k, "bomb" | "defuse")),
        );
        if n > 5 {
            deck.extend_from_within(..)
        }
        for (i, on) in sets.iter().enumerate() {
            if *on {
                deck.extend(pack(i + 1))
            }
        }
        let mut kinds = vec![];
        for c in &deck {
            if !kinds.contains(&c.k) {
                kinds.push(c.k)
            }
        }
        let pick = |k: Kind| *deck.iter().find(|c| c.k == k).unwrap();
        let mut bombs: Vec<_> = deck.iter().copied().filter(|c| c.k == "bomb").collect();
        let total = n - 1 + usize::from(sets[1]) - usize::from(sets[0] && n > 2);
        bombs = (0..total).map(|i| bombs[i % bombs.len()]).collect();
        if sets[0] {
            bombs.push(pick("implode"))
        }
        let mut defs: Vec<_> = deck.iter().copied().filter(|c| c.k == "defuse").collect();
        deck.retain(|c| !matches!(c.k, "bomb" | "implode" | "defuse"));
        let mut rng = thread_rng();
        let mut stash = vec![];
        if sets[2] {
            let extra: Vec<_> = deck
                .iter()
                .copied()
                .filter(|c| matches!(c.k, "tower" | "bark" | "streak"))
                .collect();
            deck.retain(|c| !matches!(c.k, "tower" | "bark" | "streak"));
            deck.shuffle(&mut rng);
            stash = deck.split_off(deck.len() - 6);
            deck.extend(extra);
        }
        deck.shuffle(&mut rng);
        defs.shuffle(&mut rng);
        let mut seats = vec![Seat::default(); n];
        for p in &mut seats {
            p.hand.push(defs.pop().unwrap());
            p.hand.extend(deck.drain(..7));
            p.hand.shuffle(&mut rng)
        }
        if n <= 3 {
            defs.truncate(2)
        }
        deck.extend(defs);
        deck.extend(bombs);
        deck.shuffle(&mut rng);
        Self {
            seats,
            pile: deck,
            discard: vec![],
            recover_limit: 0,
            stash,
            turn: rng.gen_range(0..n),
            due: 1,
            attacked: false,
            reverse: false,
            phase: Play,
            deadline: Instant::now() + LIMIT,
            rev: 1,
            events: vec![],
            kinds,
            resume: None,
        }
    }
    pub fn done(&self) -> bool {
        matches!(self.phase, Done)
    }
    fn event(&mut self, i: usize, k: Kind) {
        self.events.push(json!([i, k]))
    }
    fn next(&self, i: usize) -> usize {
        let n = self.seats.len();
        (1..=n)
            .map(|d| (i + if self.reverse { n - d } else { d }) % n)
            .find(|&j| !self.seats[j].dead)
            .unwrap_or(i)
    }
    fn pass(&mut self, all: bool) {
        if all || self.due <= 1 || self.seats[self.turn].dead {
            self.turn = self.next(self.turn);
            self.due = 1;
            self.attacked = false
        } else {
            self.due -= 1
        }
    }
    fn attack(&mut self, target: usize, n: usize) {
        self.due = if self.attacked { self.due + n } else { n };
        self.attacked = true;
        self.turn = target;
    }
    fn kill(&mut self, i: usize) {
        if self.seats[i].dead {
            return;
        }
        self.seats[i] = Seat {
            dead: true,
            ..Default::default()
        };
        for p in &mut self.seats {
            if p.take == Some(i) {
                p.take = None
            }
        }
        self.event(i, "dead");
        if self.turn == i {
            self.pass(true)
        }
        if self.seats.iter().filter(|p| !p.dead).count() <= 1 {
            self.phase = Done
        }
    }
    fn explode(&mut self, i: usize, end: bool) {
        let borrowed_draw = end && i != self.turn;
        self.kill(i);
        if !self.done() {
            if borrowed_draw {
                self.pass(false)
            }
            if let Some(prior) = self.resume.take() {
                self.phase = *prior
            }
        }
    }
    fn danger(&mut self, i: usize, b: Option<Card>, end: bool) {
        if self.seats[i].has("defuse") || self.seats[i].blind && !self.seats[i].hand.is_empty() {
            self.phase = Defuse(i, b, end);
            self.event(i, "danger")
        } else {
            self.explode(i, end)
        }
    }
    fn check_hands(&mut self) {
        if self.done() || matches!(self.phase, Defuse(..) | Insert(..)) {
            return;
        }
        for i in 0..self.seats.len() {
            let p = &self.seats[i];
            if p.hand.iter().filter(|c| c.k == "bomb").count() > usize::from(p.has("streak")) {
                let idx = p.index("bomb").unwrap();
                let b = self.seats[i].pop(idx);
                let prior = self.phase.clone();
                self.danger(i, Some(b), false);
                if matches!(self.phase, Defuse(..)) {
                    self.resume = Some(Box::new(prior));
                    return;
                }
                if self.done() {
                    return;
                }
            }
        }
    }
    fn draw(&mut self, bot: bool, bury: bool) {
        let a = self.turn;
        if self.pile.is_empty() {
            self.pass(false);
            return;
        }
        let c = if bot {
            self.pile.pop().unwrap()
        } else {
            self.pile.remove(0)
        };
        self.event(a, if bot { "bottomDraw" } else { "draw" });
        let i = if bury {
            a
        } else {
            self.seats[a].take.take().unwrap_or(a)
        };
        if i != a {
            self.seats[a].last = Some(c);
            self.event(i, "intercept")
        }
        if c.k == "implode" {
            if c.up {
                self.explode(i, true)
            } else {
                self.phase = Insert(i, Card { up: !bury, ..c }, true)
            }
        } else if bury {
            self.phase = Insert(a, c, true)
        } else if c.k == "bomb" && (!self.seats[i].has("streak") || self.seats[i].has("bomb")) {
            self.danger(i, Some(c), true);
        } else {
            self.seats[i].hand.push(c);
            self.seats[a].blind = false;
            self.pass(false)
        }
        // Private reveal even when the draw immediately eliminated its recipient.
        self.seats[i].last = matches!(c.k, "bomb" | "implode").then_some(c);
    }
    fn steal(&mut self, a: usize, t: usize, ix: usize) {
        let c = if self.seats[t].tower && !self.stash.is_empty() {
            self.stash.pop().unwrap()
        } else {
            self.seats[t].pop(ix)
        };
        self.seats[a].hand.push(c);
        self.event(a, "steal")
    }
    fn targets(&self, a: usize, k: Kind) -> Vec<usize> {
        (0..self.seats.len())
            .filter(|&i| {
                let p = &self.seats[i];
                i != a
                    && !p.dead
                    && match k {
                        "pair" | "trio" | "favor" => {
                            !p.hand.is_empty() || p.tower && !self.stash.is_empty()
                        }
                        "mark" => p.hand.iter().any(|c| !c.marked),
                        "take" => p.take.is_none(),
                        _ => true,
                    }
            })
            .collect()
    }
    fn target(&mut self, a: usize, k: Kind, t: usize) -> Result {
        if !self.targets(a, k).contains(&t) {
            return Err("Không thể chọn người này.");
        }
        self.event(t, "targeted");
        match k {
            "target" => self.attack(t, 2),
            "bark" => self.danger(t, None, false),
            "pair" | "trio" | "favor" if self.seats[t].tower && !self.stash.is_empty() => {
                self.steal(a, t, 0)
            }
            "pair" => self.steal(a, t, thread_rng().gen_range(0..self.seats[t].hand.len())),
            "trio" => self.phase = Ask(a, t),
            "favor" => self.phase = Give(t, a),
            "mark" => {
                self.seats[t]
                    .hand
                    .iter_mut()
                    .filter(|c| !c.marked)
                    .collect::<Vec<_>>()
                    .choose_mut(&mut thread_rng())
                    .unwrap()
                    .marked = true
            }
            "curse" => {
                self.seats[t].blind = true;
                self.seats[t].hand.shuffle(&mut thread_rng())
            }
            "take" => self.seats[t].take = Some(a),
            _ => (),
        }
        Ok(())
    }
    fn resolve(&mut self, a: usize, k: Kind) {
        let mut rng = thread_rng();
        match k {
            "attack" => self.attack(self.next(a), 2),
            "personal" => self.attack(a, 3),
            "target" | "pair" | "trio" | "favor" | "mark" | "curse" | "take" => {
                if !self.targets(a, k).is_empty() {
                    self.phase = Target(a, k)
                }
            }
            "five" => {
                let n = self.recover_limit;
                if n > 0 {
                    self.phase = Recover(a, n)
                }
            }
            "skip" | "super" => self.pass(k == "super"),
            "reverse" => {
                self.reverse = !self.reverse;
                self.turn = self.next(a);
                self.attacked = self.due > 1;
                self.due = self.due.saturating_sub(1).max(1)
            }
            "shuffle" => self.pile.shuffle(&mut rng),
            "bottom" | "bury" => self.draw(k == "bottom", k == "bury"),
            "swap" => {
                let l = self.pile.len();
                if l > 1 {
                    self.pile.swap(0, l - 1)
                }
            }
            "see" | "see5" | "alter" | "alter5" | "now" | "share" => {
                self.phase = View(
                    a,
                    k,
                    self.pile.len().min(if k.ends_with('5') { 5 } else { 3 }),
                )
            }
            "garbage" | "potluck" => {
                let mut ids = vec![];
                let mut i = a;
                loop {
                    if !self.seats[i].hand.is_empty() {
                        ids.push(i)
                    }
                    i = self.next(i);
                    if i == a {
                        break;
                    }
                }
                if !ids.is_empty() {
                    self.phase = Collect(k, ids)
                }
            }
            "catomic" => {
                self.pile.shuffle(&mut rng);
                self.pile.sort_by_key(|c| c.k != "bomb");
                self.events.push(json!([
                    a,
                    "bombs",
                    self.pile.iter().filter(|c| c.k == "bomb").count()
                ]));
                self.pass(false)
            }
            "tower" => self.seats[a].tower = true,
            "bark" => {
                let other = self
                    .seats
                    .iter()
                    .position(|p| p.bark.is_some())
                    .or_else(|| self.seats.iter().position(|p| p.has("bark")));
                if let Some(t) = other {
                    let p = &mut self.seats[t];
                    let c = if let Some(c) = p.bark.take() {
                        c
                    } else {
                        p.pop(p.index("bark").unwrap())
                    };
                    self.discard.push(c);
                    if t == a {
                        self.phase = Target(a, "bark")
                    } else {
                        self.danger(t, None, false);
                    }
                } else if let Some(pos) = self.discard.iter().rposition(|c| c.k == "bark") {
                    self.seats[a].bark = Some(self.discard.remove(pos))
                }
            }
            _ => (),
        }
    }
    fn counter(&mut self, a: usize, k: Kind, no: bool, source: usize) {
        let wait: Vec<_> = (0..self.seats.len())
            .filter(|&i| {
                i != source
                    && !self.seats[i].dead
                    && self.seats[i].has("nope")
                    && !self.seats[i].blind
            })
            .collect();
        if wait.is_empty() {
            if !no {
                self.resolve(a, k)
            }
        } else {
            self.phase = Counter { a, k, no, wait }
        }
    }

    fn owner(&self) -> usize {
        match &self.phase {
            Play | Done => self.turn,
            Counter { wait, .. } | Collect(_, wait) => wait[0],
            Target(i, _)
            | Ask(i, _)
            | Recover(i, _)
            | Give(i, _)
            | View(i, ..)
            | Insert(i, ..)
            | Defuse(i, ..) => *i,
        }
    }
    fn finish_step(&mut self) {
        self.check_hands();
        self.rev += 1;
        self.deadline = Instant::now() + LIMIT;
    }
    pub fn act(&mut self, i: usize, v: &Value) -> Result {
        if self.done() || self.seats[i].dead {
            return Err("Bạn đang xem ván đấu.");
        }
        if v["rev"] != self.rev {
            return Err("Bàn đấu đã thay đổi. Vui lòng chọn lại.");
        }
        let mut copy = self.clone();
        copy.events.clear();
        copy.step(i, v)?;
        copy.finish_step();
        // Passing on the same Nope window does not prolong it for everyone else.
        if v["op"] == "pass" && matches!(copy.phase, Counter { .. }) {
            copy.deadline = self.deadline;
        }
        *self = copy;
        Ok(())
    }
    fn step(&mut self, i: usize, v: &Value) -> Result {
        let op = v["op"].as_str().unwrap_or("");
        let val = || num(&v["value"]);
        let owner = self.owner();
        if !matches!(self.phase, Play | Counter { .. }) && owner != i {
            return Err("Đang chờ người chơi khác.");
        }
        let phase = std::mem::replace(&mut self.phase, Play);
        let mut rng = thread_rng();
        match phase {
            Play if op == "draw" && i == self.turn => self.draw(false, false),
            Play if op == "play" => {
                let p = &mut self.seats[i];
                let mut ids = indices(&v["cards"], p.hand.len())?;
                if ids.is_empty() || ids.len() > 5 {
                    return Err("Hãy chọn từ 1 đến 5 lá.");
                }
                let blind = p.blind;
                if blind {
                    if ids.len() != 1 || i != self.turn {
                        return Err("Đang bị nguyền, chỉ được đánh ngẫu nhiên một lá.");
                    }
                    ids[0] = rng.gen_range(0..p.hand.len())
                }
                let cards: Vec<_> = ids.iter().map(|&ix| p.hand[ix]).collect();
                let k = if blind {
                    combo(&cards).unwrap_or("miss")
                } else {
                    combo(&cards)?
                };
                if i != self.turn && k != "now" {
                    return Err("Chưa đến lượt bạn.");
                }
                if k == "five" && self.discard.is_empty() {
                    return Err("Chồng bài bỏ đang trống.");
                }
                self.recover_limit = self.discard.len();
                if k == "bury" && self.seats[i].take.is_some() && !blind {
                    return Err("Đang bị I’ll Take That, bạn không thể dùng Bury.");
                }
                if matches!(k, "favor" | "pair" | "trio" | "mark" | "take")
                    && self.targets(i, k).is_empty()
                    && !blind
                {
                    return Err("Không có mục tiêu phù hợp.");
                }
                ids.sort_unstable();
                for &id in ids.iter().rev() {
                    let c = self.seats[i].pop(id);
                    self.discard.push(c)
                }
                self.event(i, k);
                if k == "miss" && cards[0].k == "bomb" {
                    let b = self.discard.pop();
                    self.danger(i, b, false)
                } else if k != "miss" {
                    self.counter(i, k, false, i)
                }
            }
            Counter {
                a,
                k,
                mut no,
                mut wait,
            } if wait.contains(&i) => {
                if op == "nope" {
                    let p = &mut self.seats[i];
                    let c = p.pop(p.index("nope").ok_or("Bạn không có Nope.")?);
                    self.discard.push(c);
                    no = !no;
                    self.event(i, if no { "nope" } else { "yup" });
                    self.counter(a, k, no, i)
                } else if op == "pass" {
                    wait.retain(|&j| j != i);
                    if !wait.is_empty() {
                        self.phase = Counter { a, k, no, wait }
                    } else if !no {
                        self.resolve(a, k)
                    }
                } else {
                    return Err("Chọn Nope hoặc bỏ qua.");
                }
            }
            Target(a, k) => self.target(a, k, val()?)?,
            Ask(a, t) => {
                let k = v["value"].as_str().ok_or("Hãy gọi tên một lá.")?;
                if !self.kinds.contains(&k) {
                    return Err("Tên lá không hợp lệ.");
                }
                if let Some(ix) = self.seats[t].index(k) {
                    self.steal(a, t, ix)
                } else {
                    self.event(a, "miss")
                }
            }
            Recover(a, n) => {
                let ix = val()?;
                if ix >= n {
                    return Err("Lá này không thể lấy lại.");
                }
                self.seats[a].hand.push(self.discard.remove(ix))
            }
            Give(t, a) => {
                let ix = val()?;
                if ix >= self.seats[t].hand.len() {
                    return Err("Hãy chọn lá để đưa.");
                }
                self.steal(a, t, ix)
            }
            View(a, k, n) => {
                if !matches!(k, "see" | "see5" | "shared") {
                    let ids = indices(&v["cards"], n)?;
                    if ids.len() != n {
                        return Err("Thiếu lá trong thứ tự mới.");
                    }
                    let top = self.pile[..n].to_vec();
                    for (j, id) in ids.into_iter().enumerate() {
                        self.pile[j] = top[id]
                    }
                    if k == "share" {
                        self.phase = View(self.next(a), "shared", n)
                    }
                }
            }
            Insert(_, c, end) => {
                let pos = val()?;
                if pos > self.pile.len() {
                    return Err("Vị trí nằm ngoài chồng bài.");
                }
                self.pile.insert(pos, c);
                if end {
                    self.pass(false)
                }
                if let Some(prior) = self.resume.take() {
                    self.phase = *prior
                }
            }
            Collect(k, mut wait) => {
                let ix = val()?;
                if ix >= self.seats[i].hand.len() {
                    return Err("Hãy chọn lá để góp.");
                }
                let c = self.seats[i].pop(ix);
                self.pile.insert(0, c);
                wait.remove(0);
                if !wait.is_empty() {
                    self.phase = Collect(k, wait)
                } else if k == "garbage" {
                    self.pile.shuffle(&mut rng)
                }
            }
            Defuse(a, _, end) if op == "choose" && v["value"] == "decline" => self.explode(a, end),
            Defuse(a, bomb, end) if op == "choose" => {
                let p = &mut self.seats[a];
                let idx = if p.blind {
                    rng.gen_range(0..p.hand.len())
                } else {
                    p.index("defuse").ok_or("Không có Defuse.")?
                };
                let revealed = p.pop(idx);
                if revealed.k == "bomb" {
                    self.pile.insert(0, revealed)
                } else {
                    self.discard.push(revealed)
                }
                if revealed.k == "defuse" {
                    p.blind = false;
                    self.event(a, "defuse");
                    if let Some(bomb) = bomb {
                        self.phase = Insert(a, bomb, end)
                    } else if let Some(prior) = self.resume.take() {
                        self.phase = *prior
                    }
                } else if !p.hand.is_empty() {
                    self.phase = Defuse(a, bomb, end)
                } else {
                    self.explode(a, end)
                }
            }
            _ => return Err("Chưa thể thực hiện thao tác này."),
        }
        Ok(())
    }
    pub fn tick(&mut self, bots: &[bool]) -> bool {
        if self.done() {
            return false;
        }
        let now = Instant::now();
        let expired = now >= self.deadline;
        let mut i = self.owner();
        if let Counter { wait, .. } = &self.phase {
            if let Some(b) = wait.iter().find(|&&j| bots[j]) {
                i = *b
            }
        }
        if !expired
            && (!bots[i]
                || self.deadline.saturating_duration_since(now)
                    > LIMIT - Duration::from_millis(1350))
        {
            return false;
        }
        let mut v = json!({"rev":self.rev,"op":"choose","value":0});
        match &self.phase {
            Play => {
                v["op"] = json!("draw");
                if bots[i] && !self.seats[i].blind {
                    if let Some(id) = self.seats[i].hand.iter().position(|c| {
                        matches!(
                            c.k,
                            "attack"
                                | "skip"
                                | "reverse"
                                | "target"
                                | "super"
                                | "favor"
                                | "shuffle"
                                | "swap"
                                | "bark"
                                | "tower"
                                | "mark"
                                | "bottom"
                                | "take"
                                | "bury"
                        ) && !(c.k == "bury" && self.seats[i].take.is_some())
                            && (!matches!(c.k, "mark" | "take" | "favor")
                                || !self.targets(i, c.k).is_empty())
                    }) {
                        v["op"] = json!("play");
                        v["cards"] = json!([id]);
                    }
                }
            }
            Counter { a, k, no, .. } if expired => {
                let (a, k, no) = (*a, *k, *no);
                self.events.clear();
                self.phase = Play;
                if !no {
                    self.resolve(a, k)
                }
                self.finish_step();
                return true;
            }
            Counter { .. } => v["op"] = json!("pass"),
            Target(a, k) => v["value"] = json!(self.targets(*a, k)[0]),
            Ask(..) => v["value"] = json!("defuse"),
            View(_, _, n) => v["cards"] = json!((0..*n).collect::<Vec<_>>()),
            Insert(..) => v["value"] = json!(thread_rng().gen_range(0..=self.pile.len())),
            Give(..) | Collect(..) => {
                v["value"] = json!(thread_rng().gen_range(0..self.seats[i].hand.len()))
            }
            _ => (),
        }
        self.act(i, &v).is_ok()
    }
    pub fn view(&self, i: usize) -> Value {
        let who = if matches!(self.phase, Counter { .. }) {
            self.turn
        } else {
            self.owner()
        };
        let mine = who == i;
        let phase = match &self.phase {
            Play => json!({"type":"play"}),
            Done => json!({"type":"done"}),
            Counter { a, k, no, wait } => {
                json!({"type":"counter","by":a,"k":k,"no":no,"can":wait.contains(&i)})
            }
            Target(a, k) => json!({"type":"target","k":k,"ids":self.targets(*a,k)}),
            Ask(_, t) => json!({"type":"ask","to":t,"kinds":self.kinds}),
            Give(_, to) => json!({"type":"give","to":to}),
            Recover(_, n) => json!({"type":"recover","cards":&self.discard[..*n]}),
            View(_, k, n) => {
                json!({"type":"view","k":k,"cards":if mine{Some(&self.pile[..*n])}else{None}})
            }
            Insert(_, c, _) => json!({"type":"insert","card":mine.then_some(c)}),
            Collect(k, _) => json!({"type":"collect","k":k}),
            Defuse(_, b, _) => json!({"type":"defuse","bark":b.is_none(),
                "card":if mine { *b } else { None }}),
        };
        let seats:Vec<_>=self.seats.iter().map(|p|json!({"count":p.hand.len(),"dead":p.dead,"blind":p.blind,"tower":if p.tower{self.stash.len()}else{0},"take":p.take,"bark":p.bark.is_some(),"marked":p.hand.iter().filter(|c|c.marked).collect::<Vec<_>>()})).collect();
        let me = &self.seats[i];
        json!({"rev":self.rev,"turn":self.turn,"due":self.due,"reverse":self.reverse,"who":who,"phase":phase,"events":self.events,
 "ms":self.deadline.saturating_duration_since(Instant::now()).as_millis(),"seats":seats,
 "hand":me.hand.iter().map(|c|(!me.blind).then_some(c)).collect::<Vec<_>>(),"last":me.last,
 "left":self.pile.len(),"imploding":self.pile.iter().position(|c|c.up),"discard":self.discard})
    }
}
#[cfg(test)]
#[path = "tests.rs"]
mod tests;
