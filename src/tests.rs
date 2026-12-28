use super::*;
fn card(k: Kind) -> Card {
    (0..4).flat_map(pack).find(|c| c.k == k).unwrap()
}
fn fixture(hands: &[&[Kind]], pile: &[Kind]) -> Game {
    let mut g = Game::new(hands.len(), [true; 3]);
    g.turn = 0;
    for (seat, h) in g.seats.iter_mut().zip(hands) {
        seat.hand = h.iter().copied().map(card).collect()
    }
    g.pile = pile.iter().copied().map(card).collect();
    g
}
fn step(g: &mut Game, i: usize, mut v: Value) {
    v["rev"] = json!(g.rev);
    g.act(i, &v).unwrap();
    assert!(g.deadline.duration_since(Instant::now()) > Duration::from_secs(29))
}
fn play(g: &mut Game, i: usize) {
    step(g, i, json!({"op":"play","cards":[0]}))
}
fn choose(g: &mut Game, i: usize, n: usize) {
    step(g, i, json!({"op":"choose","value":n}))
}
fn draw(g: &mut Game, i: usize) {
    step(g, i, json!({"op":"draw"}))
}
#[test]
fn distribution_all_rooms() {
    assert_eq!(
        (0..4).map(|i| pack(i).len()).collect::<Vec<_>>(),
        [56, 20, 15, 20]
    );
    for n in 2..=10 {
        for mask in 0..8 {
            let g = Game::new(n, [mask & 1 > 0, mask & 2 > 0, mask & 4 > 0]);
            assert!(g.seats.iter().all(|p| p.hand.len() == 8
                && p.has("defuse")
                && !p.has("bomb")
                && !p.has("implode")));
            let copies = if n > 5 { 2 } else { 1 };
            let cards: Vec<_> = g
                .pile
                .iter()
                .chain(&g.stash)
                .chain(g.seats.iter().flat_map(|p| &p.hand))
                .collect();
            for &(kind, count) in SETS[0] {
                if !matches!(kind, "bomb" | "defuse") {
                    assert_eq!(
                        cards.iter().filter(|c| c.k == kind).count(),
                        (count + 1) * copies,
                        "{kind} in room of {n}, mask {mask}"
                    );
                }
            }
            assert_eq!(
                g.pile.iter().filter(|c| c.k == "defuse").count(),
                if n <= 3 { 2 } else { 6 * copies - n }
            );
            assert_eq!(
                g.pile
                    .iter()
                    .filter(|c| matches!(c.k, "bomb" | "implode"))
                    .count(),
                n - 1 + usize::from(mask & 2 > 0) + usize::from(n == 2 && mask & 1 > 0)
            );
            assert_eq!(g.stash.len(), if mask & 4 > 0 { 6 } else { 0 })
        }
    }
}
#[test]
fn attacks() {
    let mut g = fixture(&[&["attack"], &["attack"], &["skip", "reverse"]], &[]);
    play(&mut g, 0);
    play(&mut g, 1);
    assert_eq!((g.turn, g.due), (2, 4));
    play(&mut g, 2);
    assert_eq!(g.due, 3);
    play(&mut g, 2);
    assert_eq!((g.turn, g.due, g.reverse), (1, 2, true))
}
#[test]
fn counter_chain() {
    let mut g = fixture(&[&["attack", "nope"], &["nope"]], &[]);
    play(&mut g, 0);
    step(&mut g, 1, json!({"op":"nope"}));
    step(&mut g, 0, json!({"op":"nope"}));
    assert_eq!((g.turn, g.due), (1, 2));
}
#[test]
fn secrecy_and_stale_messages() {
    let mut g = fixture(&[&["share"], &["taco"]], &["bomb", "skip", "defuse"]);
    assert!(g.act(1, &json!({"rev":1,"op":"draw"})).is_err());
    assert!(g
        .act(0, &json!({"rev":1,"op":"play","cards":[0,0]}))
        .is_err());
    play(&mut g, 0);
    assert_eq!(g.view(1)["phase"]["cards"], Value::Null);
    assert!(g.act(0, &json!({"rev":1,"cards":[1,2,0]})).is_err());
    step(&mut g, 0, json!({"cards":[1,2,0]}));
    assert_eq!(g.view(1)["phase"]["cards"][2]["k"], "bomb");
    assert_eq!(g.view(0)["phase"]["cards"], Value::Null);
    choose(&mut g, 1, 0);
    assert_eq!(g.turn, 0)
}
#[test]
fn bombs_and_insertion() {
    let mut g = fixture(&[&["defuse"], &["defuse"]], &["bomb", "implode"]);
    draw(&mut g, 0);
    assert_eq!(g.view(0)["phase"]["card"]["k"], "bomb");
    assert!(g.view(1)["phase"]["card"].is_null());
    choose(&mut g, 0, 0);
    assert!(g.seats[0].hand.is_empty());
    assert_eq!(g.view(1)["discard"][0]["k"], "defuse");
    assert_eq!(g.view(0)["phase"]["card"]["k"], "bomb");
    assert_eq!(g.view(1)["phase"]["card"], Value::Null);
    choose(&mut g, 0, 1);
    assert_eq!(g.discard.len(), 1);
    assert_eq!(g.discard[0].k, "defuse");
    assert_eq!(
        g.pile.iter().map(|c| c.k).collect::<Vec<_>>(),
        ["implode", "bomb"]
    );
    draw(&mut g, 1);
    choose(&mut g, 1, 0);
    assert_eq!(g.view(0)["imploding"], 0);
    draw(&mut g, 0);
    assert_eq!(g.view(0)["last"]["k"], "implode");
    assert!(g.done() && g.seats[0].dead)
}
#[test]
fn decline_defuse_eliminates_only_the_recipient() {
    let mut g = fixture(&[&["defuse"], &[], &[]], &["bomb"]);
    g.pile[0] = pack(2)[1];
    draw(&mut g, 0);
    assert_eq!(g.view(0)["phase"]["card"]["set"], 2);
    let decline = json!({"op":"choose","value":"decline","rev":g.rev});
    assert!(g.act(1, &decline).is_err());
    g.act(0, &decline).unwrap();
    assert!(g.seats[0].dead && !g.done() && g.discard.is_empty());
    assert_eq!(g.turn, 1);
    assert!(g.pile.is_empty());
    assert!(g.act(0, &decline).is_err());

    let mut g = fixture(&[&[], &["defuse"], &[]], &["bomb"]);
    g.seats[0].take = Some(1);
    draw(&mut g, 0);
    step(&mut g, 1, json!({"op":"choose","value":"decline"}));
    assert!(g.seats[1].dead && !g.seats[0].dead);
    assert_eq!(g.turn, 2);
}
#[test]
fn bomb_draw_without_prompt_and_timeout() {
    for hand in [&["streak"][..], &[]] {
        let mut g = fixture(&[hand, &[]], &["bomb"]);
        draw(&mut g, 0);
        assert_eq!(g.view(0)["last"]["k"], "bomb");
        assert!(g.view(1)["last"].is_null());
        assert_eq!(g.done(), hand.is_empty());
        assert!(!matches!(g.phase, Defuse(..)));
    }
    let mut g = fixture(&[&["defuse"], &[]], &["bomb"]);
    draw(&mut g, 0);
    g.deadline = Instant::now();
    assert!(g.tick(&[false, false]));
    assert!(matches!(g.phase, Insert(0, _, true)));
    assert_eq!(g.discard[0].k, "defuse");
    assert!(g.pile.is_empty());
}
#[test]
fn streak_loss() {
    let mut g = fixture(&[&["favor"], &["streak", "bomb", "defuse"]], &[]);
    play(&mut g, 0);
    choose(&mut g, 0, 1);
    choose(&mut g, 1, 0);
    assert!(matches!(g.phase, Defuse(1, Some(_), false)));
    choose(&mut g, 1, 0);
    choose(&mut g, 1, 0);
    assert_eq!((g.turn, g.pile[0].k), (0, "bomb"))
}
#[test]
fn tower_and_bark() {
    let mut g = fixture(
        &[&["tower", "bark"], &["favor", "bark", "defuse"]],
        &["skip"],
    );
    play(&mut g, 0);
    play(&mut g, 0);
    choose(&mut g, 1, 0);
    draw(&mut g, 0);
    play(&mut g, 1);
    choose(&mut g, 1, 0);
    assert_eq!(g.stash.len(), 5);
    assert!(g.seats[0].has("skip"))
}
#[test]
fn cats() {
    assert_eq!(combo(&[card("taco"), card("feral")]).unwrap(), "pair");
    assert!(combo(&[card("skip"), card("feral")]).is_err());
    let mut g = fixture(&[&["beard", "beard", "feral"], &["defuse"]], &[]);
    step(&mut g, 0, json!({"op":"play","cards":[0,1,2]}));
    choose(&mut g, 0, 1);
    step(&mut g, 0, json!({"value":"defuse"}));
    assert!(g.seats[0].has("defuse"))
}
#[test]
fn bot_games_finish() {
    for n in 2..=10 {
        for mask in 0..8 {
            let mut g = Game::new(n, [mask & 1 > 0, mask & 2 > 0, mask & 4 > 0]);
            for _ in 0..800 {
                if g.done() {
                    break;
                }
                g.deadline = Instant::now();
                assert!(g.tick(&vec![true; n]), "{:?}", g.phase)
            }
            assert!(
                g.done(),
                "n={n} mask={mask} left={} {:?}",
                g.pile.len(),
                g.phase
            );
        }
    }
}

#[test]
fn intercepted_bomb_is_private_and_passes_the_draw() {
    let mut g = fixture(
        &[&["take", "defuse"], &["skip"], &["favor"]],
        &["taco", "bomb", "skip"],
    );
    play(&mut g, 0);
    choose(&mut g, 0, 1);
    draw(&mut g, 0);
    draw(&mut g, 1);
    assert!(matches!(g.phase, Defuse(0, Some(_), true)));
    assert_eq!(g.view(1)["last"]["k"], "bomb");
    assert!(g.view(2)["last"].is_null());
    choose(&mut g, 0, 0);
    choose(&mut g, 0, 1);
    assert_eq!(g.turn, 2);
}
#[test]
fn group_cards_and_catomic() {
    let mut g = fixture(
        &[&["potluck", "skip", "catomic"], &["taco"], &["beard"]],
        &["bomb", "implode", "bomb"],
    );
    play(&mut g, 0);
    for i in 0..3 {
        choose(&mut g, i, 0)
    }
    assert_eq!(
        g.pile[..3].iter().map(|c| c.k).collect::<Vec<_>>(),
        ["beard", "taco", "skip"]
    );
    play(&mut g, 0);
    assert_eq!(g.turn, 1);
    assert!(g.pile[..2].iter().all(|c| c.k == "bomb"))
}
#[test]
fn steal_guard_and_curse() {
    let mut g = fixture(&[&["curse", "mark", "skip"], &["beard"]], &["taco"]);
    play(&mut g, 0);
    choose(&mut g, 0, 1);
    assert!(g.view(1)["hand"][0].is_null());
    play(&mut g, 0);
    choose(&mut g, 0, 1);
    assert_eq!(g.view(0)["seats"][1]["marked"][0]["k"], "beard");
    play(&mut g, 0);
    draw(&mut g, 1);
    assert!(!g.seats[1].blind);
}
#[test]
fn now_and_bury() {
    let mut g = fixture(&[&["bury"], &["now"]], &["skip", "bomb"]);
    play(&mut g, 1);
    step(&mut g, 1, json!({"cards":[1,0]}));
    assert_eq!(g.turn, 0);
    play(&mut g, 0);
    assert!(matches!(g.phase, Insert(0, _, true)));
    choose(&mut g, 0, 1);
    assert_eq!(g.turn, 1);
    assert_eq!(g.pile[1].k, "bomb")
}
#[test]
fn reverse_stack_and_super() {
    let mut g = fixture(&[&["personal", "attack"], &["target"], &["super"]], &[]);
    play(&mut g, 0);
    play(&mut g, 0);
    assert_eq!(g.due, 5);
    play(&mut g, 1);
    choose(&mut g, 1, 2);
    assert_eq!(g.due, 7);
    play(&mut g, 2);
    assert_eq!((g.turn, g.due), (0, 1))
}
#[test]
fn five_after_yup_only_recovers_prior_discard() {
    let mut g = fixture(
        &[
            &["defuse", "beard", "melon", "taco", "skip", "nope"],
            &["nope"],
        ],
        &[],
    );
    g.discard.push(card("favor"));
    step(&mut g, 0, json!({"op":"play","cards":[0,1,2,3,4]}));
    step(&mut g, 1, json!({"op":"nope"}));
    step(&mut g, 0, json!({"op":"nope"}));
    assert!(matches!(g.phase, Recover(0, 1)));
    choose(&mut g, 0, 0);
    assert!(g.seats[0].has("favor"))
}
